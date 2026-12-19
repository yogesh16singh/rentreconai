import type { AppDb } from "@/lib/db/client";
import { applyCredit } from "@/lib/ledger/applyCredit";
import { rupeesToPaise } from "@/lib/money";
import { id } from "@/lib/utils";
import { parseCsv } from "@/lib/reconcile/csv";
import { decideMatch, type MatchOutcome } from "@/lib/reconcile/match";

export type ImportSummary = {
  inserted: number;
  duplicates: number;
  credited: number;
  review: number;
  errors: string[];
  transactionIds: string[];
};

const SOURCES = new Set(["upi", "razorpay", "bank"]);

export function importCsv(app: AppDb, csvText: string): ImportSummary {
  const summary: ImportSummary = {
    inserted: 0,
    duplicates: 0,
    credited: 0,
    review: 0,
    errors: [],
    transactionIds: [],
  };
  const rows = parseCsv(csvText);
  rows.forEach((row, index) => {
    const utr = row.utr.trim();
    const amount = Number(row.amount);
    const date = row.date.trim();
    const source = row.source.trim().toLowerCase() || "upi";
    if (!utr || !Number.isFinite(amount) || amount <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      summary.errors.push(`Row ${index + 2} is missing a UTR, date, or amount.`);
      return;
    }
    if (!SOURCES.has(source)) {
      summary.errors.push(`Row ${index + 2} has an unknown source.`);
      return;
    }
    const existing = app.sqlite.prepare("SELECT id FROM bank_transactions WHERE utr = ?").get(utr) as
      | { id: string }
      | undefined;
    if (existing) {
      app.sqlite
        .prepare(
          "INSERT INTO duplicate_events (id, utr, amount_paise, narration, seen_at) VALUES (?, ?, ?, ?, ?)",
        )
        .run(id("dup"), utr, rupeesToPaise(amount), row.narration, new Date().toISOString());
      summary.duplicates += 1;
      return;
    }
    const transactionId = id("txn");
    const now = new Date().toISOString();
    app.sqlite
      .prepare(
        `INSERT INTO bank_transactions (
          id, utr, amount_paise, paid_on, narration, source, payer_name, imported_at, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open')`,
      )
      .run(
        transactionId,
        utr,
        rupeesToPaise(amount),
        date,
        row.narration || "",
        source,
        row.payer_name || null,
        now,
      );
    const outcome = decideMatch(app, transactionId);
    const decisionId = saveDecision(app, transactionId, outcome, null);
    summary.inserted += 1;
    summary.transactionIds.push(transactionId);
    if (outcome.autoCredit && outcome.tenantId) {
      const credit = applyCredit(app.sqlite, { decisionId, confirmedBy: "verified_reference" });
      if (credit.applied) summary.credited += 1;
      else summary.review += 1;
    } else {
      app.sqlite.prepare("UPDATE bank_transactions SET status = 'needs_review' WHERE id = ?").run(transactionId);
      summary.review += 1;
    }
  });
  return summary;
}

export function saveDecision(
  app: AppDb,
  transactionId: string,
  outcome: MatchOutcome,
  modelId: string | null,
): string {
  const existing = app.sqlite
    .prepare(
      `SELECT id, status FROM match_decisions
       WHERE transaction_id = ?
       ORDER BY created_at DESC
       LIMIT 1`,
    )
    .get(transactionId) as { id: string; status: string } | undefined;
  const now = new Date().toISOString();
  if (existing && existing.status !== "approved") {
    app.sqlite
      .prepare(
        `UPDATE match_decisions
         SET tenant_id = ?, method = ?, confidence = ?, evidence_json = ?, status = ?, reason = ?, model_id = ?, created_at = ?
         WHERE id = ?`,
      )
      .run(
        outcome.tenantId,
        outcome.method,
        outcome.confidence,
        JSON.stringify(outcome.evidence),
        outcome.status,
        outcome.reason,
        modelId,
        now,
        existing.id,
      );
    return existing.id;
  }
  const decisionId = id("decision");
  app.sqlite
    .prepare(
      `INSERT INTO match_decisions (
        id, transaction_id, tenant_id, method, confidence, evidence_json, status, reason, model_id, created_at, resolved_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
    )
    .run(
      decisionId,
      transactionId,
      outcome.tenantId,
      outcome.method,
      outcome.confidence,
      JSON.stringify(outcome.evidence),
      outcome.status,
      outcome.reason,
      modelId,
      now,
    );
  return decisionId;
}
