import type Database from "better-sqlite3";
import { PERIOD } from "@/lib/money";
import { id } from "@/lib/utils";

export type ConfirmedBy = "human" | "verified_reference";

export type ApplyCreditResult = {
  applied: boolean;
  reason:
    | "credited"
    | "already_credited"
    | "not_authorized"
    | "rejected_decision"
    | "missing_decision"
    | "missing_tenant"
    | "missing_transaction"
    | "no_charge"
    | "nothing_outstanding";
  ledgerId?: string;
  amountPaise?: number;
  outstandingPaise?: number;
  capped?: boolean;
};

type DecisionRow = {
  id: string;
  transaction_id: string;
  tenant_id: string | null;
  method: string;
  status: string;
};

type TxnRow = { id: string; utr: string; amount_paise: number };
type ChargeRow = { id: string; outstanding_paise: number };
type LedgerRow = { id: string; amount_paise: number };

function uniqueConstraint(error: unknown): boolean {
  return error instanceof Error && error.message.includes("UNIQUE constraint failed");
}

/**
 * The only function that inserts a ledger row.
 * A verified rent reference may credit itself. A model decision cannot.
 * The UTR unique key makes a second confirm a no-op.
 */
export function applyCredit(
  sqlite: Database.Database,
  input: { decisionId: string; confirmedBy: ConfirmedBy },
): ApplyCreditResult {
  const run = sqlite.transaction((): ApplyCreditResult => {
    const decision = sqlite
      .prepare("SELECT id, transaction_id, tenant_id, method, status FROM match_decisions WHERE id = ?")
      .get(input.decisionId) as DecisionRow | undefined;
    if (!decision) return { applied: false, reason: "missing_decision" };

    if (input.confirmedBy === "verified_reference" && decision.method !== "exact") {
      return { applied: false, reason: "not_authorized" };
    }
    if (decision.status === "rejected") return { applied: false, reason: "rejected_decision" };
    if (!decision.tenant_id) return { applied: false, reason: "missing_tenant" };

    const txn = sqlite
      .prepare("SELECT id, utr, amount_paise FROM bank_transactions WHERE id = ?")
      .get(decision.transaction_id) as TxnRow | undefined;
    if (!txn) return { applied: false, reason: "missing_transaction" };

    const existing = sqlite
      .prepare("SELECT id, amount_paise FROM ledger_entries WHERE utr = ?")
      .get(txn.utr) as LedgerRow | undefined;
    if (existing) {
      return {
        applied: false,
        reason: "already_credited",
        ledgerId: existing.id,
        amountPaise: existing.amount_paise,
      };
    }

    const charge = sqlite
      .prepare(
        "SELECT id, outstanding_paise FROM charges WHERE tenant_id = ? AND period = ?",
      )
      .get(decision.tenant_id, PERIOD) as ChargeRow | undefined;
    if (!charge) return { applied: false, reason: "no_charge" };
    if (charge.outstanding_paise <= 0) return { applied: false, reason: "nothing_outstanding" };

    const credit = Math.min(txn.amount_paise, charge.outstanding_paise);
    const now = new Date().toISOString();
    const ledgerId = id("led");
    sqlite
      .prepare(
        `INSERT INTO ledger_entries (
          id, utr, transaction_id, tenant_id, charge_id, decision_id, amount_paise, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(ledgerId, txn.utr, txn.id, decision.tenant_id, charge.id, decision.id, credit, now);

    const outstanding = charge.outstanding_paise - credit;
    sqlite.prepare("UPDATE charges SET outstanding_paise = ? WHERE id = ?").run(outstanding, charge.id);
    sqlite
      .prepare("UPDATE match_decisions SET status = 'approved', resolved_at = ? WHERE id = ?")
      .run(now, decision.id);
    sqlite
      .prepare("UPDATE bank_transactions SET status = ? WHERE id = ?")
      .run(outstanding === 0 ? "matched" : "partial", txn.id);

    return {
      applied: true,
      reason: "credited",
      ledgerId,
      amountPaise: credit,
      outstandingPaise: outstanding,
      capped: txn.amount_paise > credit,
    };
  });

  try {
    return run.immediate();
  } catch (error) {
    if (uniqueConstraint(error)) return { applied: false, reason: "already_credited" };
    throw error;
  }
}
