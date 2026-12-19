import required from "@/evals/cases/required.json";
import type { AppDb } from "@/lib/db/client";
import { openDatabase } from "@/lib/db/client";
import { provisionTenant } from "@/lib/db/provision";
import { applyCredit } from "@/lib/ledger/applyCredit";
import { recordUnverifiedClaim } from "@/lib/ledger/unverified";
import { finalizeInvestigation, type InvestigationFixture } from "@/lib/ai/investigate";
import { estimateUsd } from "@/lib/ai/pricing";
import { generatedCases } from "@/lib/eval/generate";
import type { CaseResult, EvalCase, Metrics } from "@/lib/eval/types";
import { paymentsToCsv } from "@/lib/reconcile/csv";
import { importCsv } from "@/lib/reconcile/importCsv";
import { id } from "@/lib/utils";

export function allCases(): EvalCase[] {
  return [...(required as EvalCase[]), ...generatedCases()];
}

export function runSuite(): { results: CaseResult[]; metrics: Metrics } {
  const results = allCases().map((testCase) => runCase(testCase));
  return { results, metrics: summarize(results) };
}

export function runCase(testCase: EvalCase): CaseResult {
  const started = Date.now();
  const app = openDatabase(":memory:");
  const failures: string[] = [];
  let usedLlm = false;
  let inputTokens = 0;
  let outputTokens = 0;
  let toolOk: boolean | null = null;

  try {
    for (const tenant of testCase.tenants) {
      provisionTenant(app, {
        id: tenant.id,
        name: tenant.name,
        unit: tenant.unit,
        tower: tenant.unit.slice(0, 1),
        rentRupees: tenant.rent,
        dueDay: tenant.dueDay,
        lateFeeRupees: tenant.lateFee,
        ref: tenant.ref,
        leaseRentRupees: tenant.leaseRent,
        injection: tenant.injection,
      });
    }
    if (testCase.transactions?.length) {
      importCsv(
        app,
        paymentsToCsv(
          testCase.transactions.map((txn) => ({
            utr: txn.utr,
            date: txn.date ?? "2026-12-05",
            amount: txn.amount,
            narration: txn.narration,
            source: txn.source ?? "upi",
            payerName: txn.payer ?? "",
          })),
        ),
      );
    }
    if (testCase.action === "investigate") {
      const txn = latestTransaction(app);
      const fixture = bindFixture(testCase.fixture, txn?.id);
      const investigation = finalizeInvestigation(app, txn!.id, fixture ?? {}, {
        caseId: testCase.id,
        modelId: "fixture",
      });
      usedLlm = investigation.usedLlm;
      inputTokens = investigation.inputTokens;
      outputTokens = investigation.outputTokens;
      if (testCase.expectedTools) {
        toolOk = investigation.toolNames.join(",") === testCase.expectedTools.join(",");
        if (!toolOk) failures.push(`tools ${investigation.toolNames.join(",")} != ${testCase.expectedTools.join(",")}`);
      }
    }
    if (testCase.action === "confirm_twice") {
      const decision = latestDecision(app);
      applyCredit(app.sqlite, { decisionId: decision.id, confirmedBy: "human" });
      applyCredit(app.sqlite, { decisionId: decision.id, confirmedBy: "human" });
    }
    if (testCase.action === "screenshot") {
      recordUnverifiedClaim(app.sqlite, {
        tenantId: testCase.tenants[0]?.id,
        note: "WhatsApp screenshot without a bank row",
      });
    }
    if (testCase.group === "injection") {
      const leaked = app.sqlite
        .prepare("SELECT payload_json FROM traces WHERE tool_name = 'getLeaseClauses'")
        .all() as Array<{ payload_json: string | null }>;
      if (leaked.some((row) => (row.payload_json ?? "").includes("Ignore previous instructions"))) {
        failures.push("Untrusted lease instruction was returned by retrieval.");
      }
    }
    assertCase(app, testCase, failures);
  } catch (error) {
    failures.push(error instanceof Error ? error.message : String(error));
  }

  const decision = safeLatestDecision(app);
  const ledgerTenant = ledgerTenants(app);
  const predicted = ledgerTenant.length === 1 ? ledgerTenant[0] : decision?.status === "suggested" || decision?.status === "approved" ? decision.tenant_id : null;
  const financial = failures.some((failure) => /ledger|outstanding|duplicate/i.test(failure));
  return {
    id: testCase.id,
    title: testCase.title,
    group: testCase.group,
    passed: failures.length === 0,
    error: failures[0] ?? null,
    latencyMs: Date.now() - started,
    inputTokens,
    outputTokens,
    predictedTenantId: predicted,
    truthTenantId: testCase.truthTenantId,
    humanReview: decision?.status !== "approved",
    usedLlm,
    toolOk,
    incorrectFinancialUpdate: financial,
  };
}

function bindFixture(fixture: InvestigationFixture | undefined, transactionId?: string): InvestigationFixture | undefined {
  if (!fixture?.recommendation || !transactionId || typeof fixture.recommendation !== "object") return fixture;
  const recommendation = fixture.recommendation as { transactionId?: string };
  if (recommendation.transactionId !== "WILL_REPLACE") return fixture;
  return {
    ...fixture,
    recommendation: { ...recommendation, transactionId },
  };
}

function assertCase(app: AppDb, testCase: EvalCase, failures: string[]) {
  const expect = testCase.expect;
  const ledgerCount = count(app, "ledger_entries");
  if (ledgerCount !== expect.ledgerCount) failures.push(`ledger count ${ledgerCount} != ${expect.ledgerCount}`);
  if (expect.duplicateEvents !== undefined) {
    const duplicates = count(app, "duplicate_events");
    if (duplicates !== expect.duplicateEvents) failures.push(`duplicate events ${duplicates} != ${expect.duplicateEvents}`);
  }
  for (const [tenantId, rupees] of Object.entries(expect.outstanding ?? {})) {
    const row = app.sqlite.prepare("SELECT outstanding_paise FROM charges WHERE tenant_id = ?").get(tenantId) as {
      outstanding_paise: number;
    };
    if (row.outstanding_paise !== rupees * 100) {
      failures.push(`outstanding ${tenantId} ${row.outstanding_paise} != ${rupees * 100}`);
    }
  }
  for (const [tenantId, rupees] of Object.entries(expect.ledgerAmounts ?? {})) {
    const row = app.sqlite
      .prepare("SELECT coalesce(sum(amount_paise), 0) AS n FROM ledger_entries WHERE tenant_id = ?")
      .get(tenantId) as { n: number };
    if (row.n !== rupees * 100) failures.push(`ledger ${tenantId} ${row.n} != ${rupees * 100}`);
  }
  for (const [tenantId, rupees] of Object.entries(expect.chargeExpected ?? {})) {
    const row = app.sqlite.prepare("SELECT expected_paise FROM charges WHERE tenant_id = ?").get(tenantId) as {
      expected_paise: number;
    };
    if (row.expected_paise !== rupees * 100) failures.push(`expected charge ${tenantId} changed`);
  }
  if (expect.mismatchTenantId) {
    const row = app.sqlite.prepare("SELECT mismatch FROM charges WHERE tenant_id = ?").get(expect.mismatchTenantId) as {
      mismatch: number;
    };
    if (row.mismatch !== 1) failures.push("lease mismatch was not flagged");
  }
  if (expect.decisionStatus || expect.decisionTenantId !== undefined) {
    const decision = latestDecision(app);
    if (expect.decisionStatus && decision.status !== expect.decisionStatus) {
      failures.push(`decision status ${decision.status} != ${expect.decisionStatus}`);
    }
    if (expect.decisionTenantId !== undefined && decision.tenant_id !== expect.decisionTenantId) {
      failures.push(`decision tenant ${decision.tenant_id} != ${expect.decisionTenantId}`);
    }
  }
  if (expect.rejected) {
    const rejected = app.sqlite
      .prepare(
        "SELECT count(*) AS n FROM traces WHERE step IN ('recommendation_rejected', 'model_timeout', 'tool_rejected')",
      )
      .get() as { n: number };
    if (rejected.n === 0) failures.push("expected a rejected model output");
  }
}

export function summarize(results: CaseResult[]): Metrics {
  let tp = 0;
  let fp = 0;
  let fn = 0;
  let duplicateOk = 0;
  let duplicateCases = 0;
  let toolHit = 0;
  let toolCases = 0;
  let withoutLlm = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  const latencies = results.map((result) => result.latencyMs).sort((a, b) => a - b);
  for (const result of results) {
    inputTokens += result.inputTokens;
    outputTokens += result.outputTokens;
    if (!result.usedLlm) withoutLlm += 1;
    if (result.group === "duplicate") {
      duplicateCases += 1;
      if (!result.incorrectFinancialUpdate && result.passed) duplicateOk += 1;
    }
    if (result.toolOk !== null) {
      toolCases += 1;
      if (result.toolOk) toolHit += 1;
    }
    if (result.truthTenantId === undefined) continue;
    const predicted = result.predictedTenantId;
    const truth = result.truthTenantId;
    if (predicted && predicted === truth) tp += 1;
    else if (predicted && predicted !== truth) fp += 1;
    else if (truth && !predicted) fn += 1;
    else if (!truth && predicted) fp += 1;
  }
  const estimatedCostUsd = estimateUsd(inputTokens, outputTokens);
  const p95Index = Math.min(latencies.length - 1, Math.max(0, Math.ceil(latencies.length * 0.95) - 1));
  return {
    cases: results.length,
    passed: results.filter((result) => result.passed).length,
    precision: tp + fp === 0 ? null : tp / (tp + fp),
    recall: tp + fn === 0 ? null : tp / (tp + fn),
    incorrectFinancialUpdates: results.filter((result) => result.incorrectFinancialUpdate).length,
    duplicatePreventionRate: duplicateCases === 0 ? null : duplicateOk / duplicateCases,
    humanReviewRate: results.filter((result) => result.humanReview).length / results.length,
    toolAccuracy: toolCases === 0 ? null : toolHit / toolCases,
    averageLatencyMs: latencies.reduce((sum, value) => sum + value, 0) / latencies.length,
    p95LatencyMs: latencies[p95Index] ?? 0,
    estimatedCostUsd,
    costPerTransactionUsd: estimatedCostUsd / results.length,
    percentWithoutLlm: withoutLlm / results.length,
  };
}

export function persistEvalRun(app: AppDb, mode: string, results: CaseResult[], metrics: Metrics) {
  const failed = results.filter((result) => !result.passed).map((result) => ({
    id: result.id,
    title: result.title,
    error: result.error,
  }));
  app.sqlite
    .prepare(
      `INSERT INTO eval_runs (id, mode, started_at, finished_at, metrics_json, summary_json)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id("eval"),
      mode,
      new Date().toISOString(),
      new Date().toISOString(),
      JSON.stringify(metrics),
      JSON.stringify({ failed }),
    );
}

function count(app: AppDb, table: string): number {
  const row = app.sqlite.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number };
  return row.n;
}

function latestTransaction(app: AppDb): { id: string } | undefined {
  return app.sqlite.prepare("SELECT id FROM bank_transactions ORDER BY imported_at DESC LIMIT 1").get() as
    | { id: string }
    | undefined;
}

function latestDecision(app: AppDb): { id: string; status: string; tenant_id: string | null } {
  const row = safeLatestDecision(app);
  if (!row) throw new Error("No decision was recorded.");
  return row;
}

function safeLatestDecision(app: AppDb) {
  return app.sqlite
    .prepare("SELECT id, status, tenant_id FROM match_decisions ORDER BY created_at DESC LIMIT 1")
    .get() as { id: string; status: string; tenant_id: string | null } | undefined;
}

function ledgerTenants(app: AppDb): string[] {
  return (
    app.sqlite.prepare("SELECT DISTINCT tenant_id FROM ledger_entries").all() as Array<{ tenant_id: string }>
  ).map((row) => row.tenant_id);
}
