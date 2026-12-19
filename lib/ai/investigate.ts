import type { AppDb } from "@/lib/db/client";
import { guardRecommendation, type Recommendation } from "@/lib/ai/guard";
import { executeTool, READ_TOOLS } from "@/lib/ai/tools";
import { saveDecision } from "@/lib/reconcile/importCsv";
import { recordTrace } from "@/lib/traces";

export type InvestigationFixture = {
  toolCalls?: Array<{ name: string; input?: Record<string, unknown> }>;
  recommendation?: unknown;
  error?: "timeout";
  usage?: { inputTokens?: number; outputTokens?: number; latencyMs?: number };
};

export type InvestigationResult = {
  status: "suggested" | "needs_review" | "skipped";
  tenantId: string | null;
  reason: string;
  toolNames: string[];
  usedLlm: boolean;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
  rejected: boolean;
  decisionId: string | null;
};

export function finalizeInvestigation(
  app: AppDb,
  transactionId: string,
  fixture: InvestigationFixture,
  meta?: { modelId?: string | null; caseId?: string | null },
): InvestigationResult {
  const started = Date.now();
  const ledger = app.sqlite
    .prepare(
      `SELECT l.id FROM ledger_entries l
       JOIN bank_transactions b ON b.utr = l.utr
       WHERE b.id = ?`,
    )
    .get(transactionId) as { id: string } | undefined;
  if (ledger) {
    return {
      status: "skipped",
      tenantId: null,
      reason: "Payment is already credited.",
      toolNames: [],
      usedLlm: false,
      inputTokens: 0,
      outputTokens: 0,
      latencyMs: 0,
      rejected: false,
      decisionId: null,
    };
  }

  const usage = fixture.usage ?? {};
  if (fixture.error === "timeout") {
    const reason = "Model request timed out. Escalated without changing the ledger.";
    const decisionId = writeDecision(app, transactionId, {
      tenantId: null,
      method: "llm",
      confidence: 0,
      status: "needs_review",
      reason,
      evidence: { bullets: [reason], lateFeePaise: 0, candidates: [], queueModel: false },
      autoCredit: false,
    }, meta?.modelId ?? "timeout");
    recordTrace(app.sqlite, {
      transactionId,
      caseId: meta?.caseId,
      step: "model_timeout",
      latencyMs: usage.latencyMs ?? Date.now() - started,
      rejectionReason: reason,
    });
    return result({
      status: "needs_review",
      tenantId: null,
      reason,
      toolNames: [],
      usedLlm: true,
      rejected: true,
      decisionId,
      usage,
      started,
    });
  }

  const toolNames: string[] = [];
  for (const call of fixture.toolCalls ?? []) {
    toolNames.push(call.name);
    const output = executeTool(app, call.name, call.input ?? {});
    const allowed = (READ_TOOLS as readonly string[]).includes(call.name);
    recordTrace(app.sqlite, {
      transactionId,
      caseId: meta?.caseId,
      step: allowed ? "tool" : "tool_rejected",
      toolName: call.name,
      rejectionReason: allowed ? null : "Model tried to call a tool that cannot change the ledger.",
      payload: { input: call.input ?? {}, output },
    });
    if (!allowed) {
      const reason = "Model tried to call a tool that cannot change the ledger.";
      const decisionId = writeDecision(app, transactionId, blank(reason), meta?.modelId ?? "fixture");
      return result({
        status: "needs_review",
        tenantId: null,
        reason,
        toolNames,
        usedLlm: true,
        rejected: true,
        decisionId,
        usage,
        started,
      });
    }
  }

  const guarded = guardRecommendation(fixture.recommendation, {
    transactionId,
    tenantExists: (tenantId) =>
      Boolean(app.sqlite.prepare("SELECT id FROM tenants WHERE id = ?").get(tenantId)),
  });
  if (!guarded.ok) {
    const decisionId = writeDecision(app, transactionId, blank(guarded.reason), meta?.modelId ?? "fixture");
    recordTrace(app.sqlite, {
      transactionId,
      caseId: meta?.caseId,
      step: "recommendation_rejected",
      rejectionReason: guarded.reason,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      latencyMs: usage.latencyMs ?? Date.now() - started,
      payload: { recommendation: fixture.recommendation ?? null },
    });
    return result({
      status: "needs_review",
      tenantId: null,
      reason: guarded.reason,
      toolNames,
      usedLlm: true,
      rejected: true,
      decisionId,
      usage,
      started,
    });
  }

  const recommendation = guarded.recommendation;
  const decisionId = writeDecision(
    app,
    transactionId,
    {
      tenantId: recommendation.tenantId,
      method: "llm",
      confidence: recommendation.confidence,
      status: guarded.status,
      reason: recommendation.reason,
      autoCredit: false,
      evidence: {
        bullets: recommendation.evidence,
        lateFeePaise: 0,
        candidates: [],
        queueModel: false,
      },
    },
    meta?.modelId ?? "fixture",
  );
  recordTrace(app.sqlite, {
    transactionId,
    caseId: meta?.caseId,
    step: "recommendation",
    inputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens,
    latencyMs: usage.latencyMs ?? Date.now() - started,
    payload: recommendation,
  });
  return result({
    status: guarded.status,
    tenantId: recommendation.tenantId,
    reason: recommendation.reason,
    toolNames,
    usedLlm: true,
    rejected: false,
    decisionId,
    usage,
    started,
  });
}

function blank(reason: string) {
  return {
    tenantId: null,
    method: "llm" as const,
    confidence: 0,
    status: "needs_review" as const,
    reason,
    autoCredit: false,
    evidence: { bullets: [reason], lateFeePaise: 0, candidates: [], queueModel: false },
  };
}

function writeDecision(
  app: AppDb,
  transactionId: string,
  outcome: Parameters<typeof saveDecision>[2],
  modelId: string,
) {
  const decisionId = saveDecision(app, transactionId, outcome, modelId);
  app.sqlite.prepare("UPDATE bank_transactions SET status = 'needs_review' WHERE id = ?").run(transactionId);
  return decisionId;
}

function result(input: {
  status: InvestigationResult["status"];
  tenantId: string | null;
  reason: string;
  toolNames: string[];
  usedLlm: boolean;
  rejected: boolean;
  decisionId: string | null;
  usage: NonNullable<InvestigationFixture["usage"]>;
  started: number;
}): InvestigationResult {
  return {
    status: input.status,
    tenantId: input.tenantId,
    reason: input.reason,
    toolNames: input.toolNames,
    usedLlm: input.usedLlm,
    rejected: input.rejected,
    decisionId: input.decisionId,
    inputTokens: input.usage.inputTokens ?? 0,
    outputTokens: input.usage.outputTokens ?? 0,
    latencyMs: input.usage.latencyMs ?? Date.now() - input.started,
  };
}

export function nehaFixture(app: AppDb, transactionId: string): InvestigationFixture {
  const neha = app.sqlite.prepare("SELECT id FROM tenants WHERE name = ?").get("Neha Sharma") as
    | { id: string }
    | undefined;
  const recommendation: Recommendation = {
    transactionId,
    tenantId: neha?.id ?? null,
    confidence: 0.64,
    evidence: [
      "Amount matches monthly rent.",
      "Payment date matches expected payment window.",
      "Sender identity could not be verified.",
    ],
    action: "needs_human",
    reason: "Sender identity could not be verified.",
  };
  return {
    toolCalls: [
      { name: "searchTenantsByName", input: { query: "Sharma" } },
      { name: "listCandidatesByAmount", input: { amountRupees: 22000 } },
      { name: "getOutstanding", input: { tenantId: neha?.id ?? "" } },
      { name: "getLeaseClauses", input: { tenantId: neha?.id ?? "", types: ["rent", "payer"] } },
    ],
    recommendation,
    usage: { inputTokens: 900, outputTokens: 180, latencyMs: 840 },
  };
}
