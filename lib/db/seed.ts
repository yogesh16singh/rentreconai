import type { AppDb } from "@/lib/db/client";
import { nehaFixture, finalizeInvestigation } from "@/lib/ai/investigate";
import { provisionTenant } from "@/lib/db/provision";
import { historicalPayments, portfolioPeople } from "@/lib/db/portfolio";
import { importCsv } from "@/lib/reconcile/importCsv";
import { paymentsToCsv } from "@/lib/reconcile/csv";

export const EXPECTED_RENT_PAISE = 125_000_000;
export const RECONCILED_PAISE = 118_500_000;

export function seed(app: AppDb) {
  for (const person of portfolioPeople()) {
    provisionTenant(app, {
      id: person.id,
      name: person.name,
      unit: person.unit,
      tower: person.tower,
      rentRupees: person.rent,
      dueDay: person.dueDay,
      lateFeeRupees: person.lateFee,
      ref: person.ref,
      leaseRentRupees: person.leaseRent,
      injection: person.injection,
    });
  }

  const payments = historicalPayments();
  importCsv(app, paymentsToCsv(payments));
  importCsv(
    app,
    paymentsToCsv([
      payments.find((payment) => payment.utr === "RAHULUTR001")!,
      payments.find((payment) => payment.utr === "AMITUTR001")!,
      payments.find((payment) => payment.utr === "UTR-tenant_f_1")!,
    ]),
  );

  const ambiguous = app.sqlite
    .prepare("SELECT id FROM bank_transactions WHERE utr = ?")
    .get("SKSHARMA22000") as { id: string };
  finalizeInvestigation(app, ambiguous.id, nehaFixture(app, ambiguous.id), {
    modelId: "fixture:neha-sk-sharma",
  });

  const totals = portfolioTotals(app);
  if (totals.expectedPaise !== EXPECTED_RENT_PAISE || totals.reconciledPaise !== RECONCILED_PAISE) {
    throw new Error(
      `Portfolio totals drifted: expected ${totals.expectedPaise}, reconciled ${totals.reconciledPaise}.`,
    );
  }
  if (totals.unmatched !== 7 || totals.duplicates !== 3) {
    throw new Error(`Portfolio exceptions drifted: unmatched ${totals.unmatched}, duplicates ${totals.duplicates}.`);
  }
}

export function portfolioTotals(app: AppDb) {
  const expected = app.sqlite.prepare("SELECT coalesce(sum(expected_paise), 0) AS n FROM charges").get() as {
    n: number;
  };
  const reconciled = app.sqlite
    .prepare("SELECT coalesce(sum(amount_paise), 0) AS n FROM ledger_entries")
    .get() as { n: number };
  const unmatched = app.sqlite
    .prepare(
      `SELECT count(*) AS n FROM bank_transactions b
       WHERE NOT EXISTS (SELECT 1 FROM ledger_entries l WHERE l.utr = b.utr)`,
    )
    .get() as { n: number };
  const duplicates = app.sqlite.prepare("SELECT count(*) AS n FROM duplicate_events").get() as { n: number };
  return {
    expectedPaise: expected.n,
    reconciledPaise: reconciled.n,
    unmatched: unmatched.n,
    duplicates: duplicates.n,
  };
}

export function resetAndSeed(app: AppDb) {
  app.sqlite.exec(`
    DELETE FROM traces;
    DELETE FROM eval_runs;
    DELETE FROM message_drafts;
    DELETE FROM ledger_entries;
    DELETE FROM match_decisions;
    DELETE FROM duplicate_events;
    DELETE FROM bank_transactions;
    DELETE FROM lease_clauses;
    DELETE FROM leases;
    DELETE FROM charges;
    DELETE FROM tenants;
    DELETE FROM units;
  `);
  seed(app);
}
