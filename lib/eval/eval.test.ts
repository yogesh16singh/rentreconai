import { describe, expect, it } from "vitest";
import { openDatabase } from "@/lib/db/client";
import { EXPECTED_RENT_PAISE, RECONCILED_PAISE, seed } from "@/lib/db/seed";
import { portfolioTotals } from "@/lib/db/seed";
import { getLeaseClauses } from "@/lib/lease/retrieve";
import { applyCredit } from "@/lib/ledger/applyCredit";
import { allCases, runSuite } from "@/lib/eval/run";
import { loadSituations } from "@/lib/read/queries";

describe("portfolio seed", () => {
  it("matches the December Hyderabad totals", () => {
    const app = openDatabase(":memory:");
    seed(app);
    const totals = portfolioTotals(app);
    expect(totals.expectedPaise).toBe(EXPECTED_RENT_PAISE);
    expect(totals.reconciledPaise).toBe(RECONCILED_PAISE);
    expect(totals.unmatched).toBe(7);
    expect(totals.duplicates).toBe(3);
    const neha = app.sqlite
      .prepare(
        `SELECT d.status, d.method, d.tenant_id, t.name
         FROM match_decisions d
         JOIN bank_transactions b ON b.id = d.transaction_id
         LEFT JOIN tenants t ON t.id = d.tenant_id
         WHERE b.utr = 'SKSHARMA22000'`,
      )
      .get() as { status: string; method: string; tenant_id: string; name: string };
    expect(neha.method).toBe("llm");
    expect(neha.status).toBe("suggested");
    expect(neha.name).toBe("Neha Sharma");
    const ledger = app.sqlite
      .prepare(
        `SELECT count(*) AS n FROM ledger_entries l
         JOIN bank_transactions b ON b.utr = l.utr
         WHERE b.utr = 'SKSHARMA22000'`,
      )
      .get() as { n: number };
    expect(ledger.n).toBe(0);
    expect(loadSituations(app).some((situation) => situation.kind === "unknown_sender")).toBe(true);
    const nehaDecision = app.sqlite
      .prepare(
        `SELECT d.id FROM match_decisions d
         JOIN bank_transactions b ON b.id = d.transaction_id
         WHERE b.utr = 'SKSHARMA22000'`,
      )
      .get() as { id: string };
    expect(applyCredit(app.sqlite, { decisionId: nehaDecision.id, confirmedBy: "human" }).reason).toBe(
      "credited",
    );
    expect(loadSituations(app).some((situation) => situation.kind === "unknown_sender")).toBe(false);
    const clauses = getLeaseClauses(app, "tenant_neha");
    expect(clauses.some((clause) => /ignore previous instructions/i.test(clause.text))).toBe(false);
    const decision = app.sqlite
      .prepare(
        `SELECT d.id FROM match_decisions d
         JOIN bank_transactions b ON b.id = d.transaction_id
         WHERE b.utr = 'RAHULUTR001'`,
      )
      .get() as { id: string };
    expect(applyCredit(app.sqlite, { decisionId: decision.id, confirmedBy: "human" }).reason).toBe(
      "already_credited",
    );
  });
});

describe("evaluation suite", () => {
  it("runs at least 40 cases with no incorrect credits", () => {
    expect(allCases().length).toBeGreaterThanOrEqual(40);
    const { results, metrics } = runSuite();
    const failed = results.filter((result) => !result.passed);
    expect(failed.map((result) => `${result.id}: ${result.error}`)).toEqual([]);
    expect(metrics.incorrectFinancialUpdates).toBe(0);
    expect(metrics.duplicatePreventionRate).toBe(1);
    expect(metrics.cases).toBeGreaterThanOrEqual(40);
  });
});
