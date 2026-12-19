import type { AppDb } from "@/lib/db/client";
import type { DraftFacts, DraftKind } from "@/lib/ai/draft";
import { portfolioTotals } from "@/lib/db/seed";
import { PERIOD } from "@/lib/money";
import type { Evidence } from "@/lib/reconcile/match";
import type { Metrics } from "@/lib/eval/types";

export type QueueRow = {
  decisionId: string;
  transactionId: string;
  status: string;
  method: string;
  confidence: number;
  reason: string;
  evidence: Evidence;
  modelId: string | null;
  tenantId: string | null;
  tenantName: string | null;
  unit: string | null;
  utr: string;
  amountPaise: number;
  paidOn: string;
  narration: string;
  payerName: string | null;
  source: string;
  outstandingPaise: number | null;
  mismatch: number;
  credited: boolean;
  untrustedClauses: number;
};

type RawRow = Omit<QueueRow, "evidence" | "credited" | "mismatch" | "untrustedClauses"> & {
  evidence_json: string;
  credited: number;
  mismatch: number | null;
  untrusted_clauses: number | null;
};

const QUEUE_SQL = `
  SELECT
    d.id AS decisionId,
    d.transaction_id AS transactionId,
    d.status AS status,
    d.method AS method,
    d.confidence AS confidence,
    d.reason AS reason,
    d.evidence_json AS evidence_json,
    d.model_id AS modelId,
    d.tenant_id AS tenantId,
    t.name AS tenantName,
    u.code AS unit,
    b.utr AS utr,
    b.amount_paise AS amountPaise,
    b.paid_on AS paidOn,
    b.narration AS narration,
    b.payer_name AS payerName,
    b.source AS source,
    c.outstanding_paise AS outstandingPaise,
    c.mismatch AS mismatch,
    EXISTS (SELECT 1 FROM ledger_entries l WHERE l.utr = b.utr) AS credited,
    (SELECT count(*) FROM lease_clauses lc WHERE lc.tenant_id = d.tenant_id AND lc.untrusted = 1) AS untrusted_clauses
  FROM match_decisions d
  JOIN bank_transactions b ON b.id = d.transaction_id
  LEFT JOIN tenants t ON t.id = d.tenant_id
  LEFT JOIN units u ON u.id = t.unit_id
  LEFT JOIN charges c ON c.tenant_id = d.tenant_id AND c.period = '2026-12'
`;

export function loadRows(app: AppDb): QueueRow[] {
  const rows = app.sqlite.prepare(`${QUEUE_SQL} ORDER BY b.imported_at DESC`).all() as RawRow[];
  return rows.map(hydrate);
}

export function selectReviewTarget(requested: QueueRow | null, inbox: QueueRow[]): QueueRow | undefined {
  return requested ?? inbox[0];
}

export function loadDecision(app: AppDb, decisionId: string): QueueRow | null {
  const row = app.sqlite.prepare(`${QUEUE_SQL} WHERE d.id = ?`).get(decisionId) as RawRow | undefined;
  return row ? hydrate(row) : null;
}

export function loadInbox(app: AppDb): QueueRow[] {
  const rows = app.sqlite
    .prepare(
      `${QUEUE_SQL}
       WHERE d.status IN ('suggested', 'needs_review')
       ORDER BY CASE d.status WHEN 'suggested' THEN 0 ELSE 1 END, b.amount_paise DESC`,
    )
    .all() as RawRow[];
  return rows.map(hydrate);
}

export function loadHighlights(app: AppDb): QueueRow[] {
  const rows = app.sqlite
    .prepare(
      `${QUEUE_SQL}
       WHERE d.status != 'approved'
          OR c.outstanding_paise > 0
          OR b.utr IN ('RAHULUTR001', 'AMITUTR001')
       ORDER BY CASE d.status WHEN 'suggested' THEN 0 WHEN 'needs_review' THEN 1 WHEN 'approved' THEN 2 ELSE 3 END,
                b.amount_paise DESC`,
    )
    .all() as RawRow[];
  return rows.map(hydrate);
}

export function loadStats(app: AppDb) {
  const totals = portfolioTotals(app);
  const mismatches = app.sqlite
    .prepare(
      `SELECT t.name, u.code AS unit, c.expected_paise, c.lease_rent_paise
       FROM charges c
       JOIN tenants t ON t.id = c.tenant_id
       JOIN units u ON u.id = t.unit_id
       WHERE c.mismatch = 1`,
    )
    .all() as Array<{ name: string; unit: string; expected_paise: number; lease_rent_paise: number }>;
  return { ...totals, mismatches };
}

export type Situation = {
  id: string;
  kind: DraftKind;
  title: string;
  detail: string;
  facts: DraftFacts;
  tenantId: string | null;
  transactionId: string | null;
};

export function loadSituations(app: AppDb): Situation[] {
  const situations: Situation[] = [];
  const confirmed = app.sqlite
    .prepare(
      `SELECT t.id AS tenantId, t.name, u.code AS unit, l.amount_paise, c.outstanding_paise, b.id AS transactionId
       FROM ledger_entries l
       JOIN tenants t ON t.id = l.tenant_id
       JOIN units u ON u.id = t.unit_id
       JOIN charges c ON c.id = l.charge_id
       JOIN bank_transactions b ON b.utr = l.utr
       WHERE t.id = 'tenant_rahul'`,
    )
    .get() as
    | {
        tenantId: string;
        name: string;
        unit: string;
        amount_paise: number;
        outstanding_paise: number;
        transactionId: string;
      }
    | undefined;
  if (confirmed) {
    situations.push({
      id: `confirmation:${confirmed.tenantId}`,
      kind: "confirmation",
      title: confirmed.name,
      detail: `${confirmed.unit} · paid in full`,
      tenantId: confirmed.tenantId,
      transactionId: confirmed.transactionId,
      facts: facts("confirmation", confirmed.name, confirmed.unit, confirmed.amount_paise, confirmed.outstanding_paise, confirmed.name),
    });
  }
  const partial = app.sqlite
    .prepare(
      `SELECT t.id AS tenantId, t.name, u.code AS unit, l.amount_paise, c.outstanding_paise, b.id AS transactionId
       FROM ledger_entries l
       JOIN tenants t ON t.id = l.tenant_id
       JOIN units u ON u.id = t.unit_id
       JOIN charges c ON c.id = l.charge_id
       JOIN bank_transactions b ON b.utr = l.utr
       WHERE c.outstanding_paise > 0
       ORDER BY c.outstanding_paise DESC
       LIMIT 1`,
    )
    .get() as
    | {
        tenantId: string;
        name: string;
        unit: string;
        amount_paise: number;
        outstanding_paise: number;
        transactionId: string;
      }
    | undefined;
  if (partial) {
    situations.push({
      id: `partial:${partial.tenantId}`,
      kind: "partial_reminder",
      title: partial.name,
      detail: `${partial.unit} · balance still open`,
      tenantId: partial.tenantId,
      transactionId: partial.transactionId,
      facts: facts("partial_reminder", partial.name, partial.unit, partial.amount_paise, partial.outstanding_paise, partial.name),
    });
  }
  const unknown = app.sqlite
    .prepare(
      `SELECT b.id AS transactionId, b.amount_paise, b.payer_name, t.id AS tenantId, t.name, u.code AS unit
       FROM bank_transactions b
       LEFT JOIN match_decisions d ON d.transaction_id = b.id
       LEFT JOIN tenants t ON t.id = d.tenant_id
       LEFT JOIN units u ON u.id = t.unit_id
       WHERE b.utr = 'SKSHARMA22000'
         AND NOT EXISTS (SELECT 1 FROM ledger_entries le WHERE le.utr = b.utr)`,
    )
    .get() as
    | {
        transactionId: string;
        amount_paise: number;
        payer_name: string | null;
        tenantId: string | null;
        name: string | null;
        unit: string | null;
      }
    | undefined;
  if (unknown) {
    situations.push({
      id: `unknown:${unknown.transactionId}`,
      kind: "unknown_sender",
      title: unknown.payer_name || "Unknown sender",
      detail: "Not credited",
      tenantId: unknown.tenantId,
      transactionId: unknown.transactionId,
      facts: facts(
        "unknown_sender",
        unknown.name ?? "a tenant",
        unknown.unit ?? "the unit",
        unknown.amount_paise,
        unknown.amount_paise,
        unknown.payer_name ?? "the sender",
      ),
    });
  }
  return situations;
}

function facts(
  kind: DraftKind,
  name: string,
  unit: string,
  paidPaise: number,
  outstandingPaise: number,
  payerName: string,
): DraftFacts {
  return {
    kind,
    name,
    unit,
    paidRupees: paidPaise / 100,
    outstandingRupees: outstandingPaise / 100,
    payerName,
  };
}

export function loadDrafts(app: AppDb, situation: Situation) {
  if (!situation.transactionId) return [];
  return app.sqlite
    .prepare(
      `SELECT language, body, source FROM message_drafts
       WHERE transaction_id = ? AND kind = ?
       ORDER BY created_at DESC`,
    )
    .all(situation.transactionId, situation.kind) as Array<{ language: string; body: string; source: string }>;
}

export function loadLatestEval(app: AppDb): { mode: string; metrics: Metrics; failed: Array<{ id: string; title: string; error: string | null }> } | null {
  const row = app.sqlite
    .prepare("SELECT mode, metrics_json, summary_json FROM eval_runs ORDER BY finished_at DESC LIMIT 1")
    .get() as { mode: string; metrics_json: string; summary_json: string } | undefined;
  if (!row) return null;
  const summary = JSON.parse(row.summary_json) as { failed?: Array<{ id: string; title: string; error: string | null }> };
  return { mode: row.mode, metrics: JSON.parse(row.metrics_json) as Metrics, failed: summary.failed ?? [] };
}

export function loadTraces(app: AppDb) {
  return app.sqlite
    .prepare(
      `SELECT id, transaction_id, case_id, step, tool_name, latency_ms, input_tokens, output_tokens, rejection_reason, payload_json, created_at
       FROM traces
       ORDER BY created_at DESC
       LIMIT 25`,
    )
    .all() as Array<{
    id: string;
    transaction_id: string | null;
    case_id: string | null;
    step: string;
    tool_name: string | null;
    latency_ms: number | null;
    input_tokens: number | null;
    output_tokens: number | null;
    rejection_reason: string | null;
    payload_json: string | null;
    created_at: string;
  }>;
}

function hydrate(row: RawRow): QueueRow {
  let evidence: Evidence = { bullets: [], lateFeePaise: 0, candidates: [], queueModel: false };
  try {
    const parsed = JSON.parse(row.evidence_json) as Partial<Evidence>;
    evidence = {
      bullets: Array.isArray(parsed.bullets) ? parsed.bullets.map(String) : [],
      lateFeePaise: Number(parsed.lateFeePaise ?? 0),
      candidates: Array.isArray(parsed.candidates) ? parsed.candidates : [],
      queueModel: Boolean(parsed.queueModel),
    };
  } catch {
    evidence = { bullets: [], lateFeePaise: 0, candidates: [], queueModel: false };
  }
  return {
    decisionId: row.decisionId,
    transactionId: row.transactionId,
    status: row.status,
    method: row.method,
    confidence: row.confidence,
    reason: row.reason,
    evidence,
    modelId: row.modelId,
    tenantId: row.tenantId,
    tenantName: row.tenantName,
    unit: row.unit,
    utr: row.utr,
    amountPaise: row.amountPaise,
    paidOn: row.paidOn,
    narration: row.narration,
    payerName: row.payerName,
    source: row.source,
    outstandingPaise: row.outstandingPaise,
    mismatch: row.mismatch ?? 0,
    credited: row.credited === 1,
    untrustedClauses: row.untrusted_clauses ?? 0,
  };
}

export function statusLabel(row: Pick<QueueRow, "status" | "credited" | "outstandingPaise">): string {
  if (row.status === "rejected") return "Rejected";
  if (row.credited && row.outstandingPaise === 0) return "Matched";
  if (row.credited && (row.outstandingPaise ?? 0) > 0) return "Partial payment";
  return "Review required";
}

export function currentOutstanding(app: AppDb, tenantIds: string[]): Map<string, number> {
  const ids = [...new Set(tenantIds.filter(Boolean))];
  if (ids.length === 0) return new Map();
  const placeholders = ids.map(() => "?").join(", ");
  const rows = app.sqlite
    .prepare(
      `SELECT tenant_id, outstanding_paise FROM charges WHERE period = ? AND tenant_id IN (${placeholders})`,
    )
    .all(PERIOD, ...ids) as { tenant_id: string; outstanding_paise: number }[];
  return new Map(rows.map((row) => [row.tenant_id, row.outstanding_paise]));
}

export function methodLabel(row: Pick<QueueRow, "method" | "modelId">): string {
  if (row.method === "exact") return "Verified reference";
  if (row.method === "rule") return "Deterministic rule";
  if (row.modelId?.startsWith("fixture")) return "Recorded investigation";
  if (row.method === "llm") return "Bedrock";
  return row.method;
}
