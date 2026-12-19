import type { AppDb } from "@/lib/db/client";
import { formatInr, PERIOD } from "@/lib/money";

export type Evidence = {
  bullets: string[];
  lateFeePaise: number;
  candidates: Array<{ tenantId: string; name: string; unit: string; outstandingPaise: number }>;
  queueModel: boolean;
};

export type MatchOutcome = {
  tenantId: string | null;
  method: "exact" | "rule" | "llm";
  confidence: number;
  status: "suggested" | "needs_review";
  reason: string;
  evidence: Evidence;
  autoCredit: boolean;
};

type ChargeCandidate = {
  tenant_id: string;
  name: string;
  unit: string;
  outstanding_paise: number;
  expected_paise: number;
  due_day: number;
  late_fee_paise: number;
  expected_ref: string | null;
};

type TxnRow = {
  id: string;
  amount_paise: number;
  paid_on: string;
  narration: string;
  payer_name: string | null;
};

export function decideMatch(app: AppDb, transactionId: string): MatchOutcome {
  const txn = app.sqlite
    .prepare(
      "SELECT id, amount_paise, paid_on, narration, payer_name FROM bank_transactions WHERE id = ?",
    )
    .get(transactionId) as TxnRow;
  const charges = app.sqlite
    .prepare(
      `SELECT c.tenant_id, t.name, u.code AS unit, c.outstanding_paise, c.expected_paise,
              c.due_day, c.late_fee_paise, c.expected_ref
       FROM charges c
       JOIN tenants t ON t.id = c.tenant_id
       JOIN units u ON u.id = t.unit_id
       WHERE c.period = ?`,
    )
    .all(PERIOD) as ChargeCandidate[];

  const narration = txn.narration.toUpperCase();
  const referenced = charges.filter(
    (charge) => charge.expected_ref && narration.includes(charge.expected_ref.toUpperCase()),
  );
  if (referenced.length === 1) {
    const charge = referenced[0];
    const lateFeePaise = assessedLateFee(txn.paid_on, charge.due_day, charge.late_fee_paise);
    const partial = txn.amount_paise < charge.outstanding_paise;
    const bullets = [
      `Narration contains verified reference ${charge.expected_ref}.`,
      partial
        ? `Amount ${formatInr(txn.amount_paise)} is below the outstanding ${formatInr(charge.outstanding_paise)}.`
        : `Amount covers the outstanding ${formatInr(charge.outstanding_paise)}.`,
    ];
    if (lateFeePaise > 0) {
      bullets.push(
        `Late fee of ${formatInr(lateFeePaise)} is assessed by the lease rule. It is not added to the rent credit.`,
      );
    }
    return {
      tenantId: charge.tenant_id,
      method: "exact",
      confidence: 1,
      status: "suggested",
      reason: partial ? "Verified reference, partial amount." : "Verified reference.",
      autoCredit: true,
      evidence: {
        bullets,
        lateFeePaise,
        candidates: [candidate(charge)],
        queueModel: false,
      },
    };
  }

  const open = charges.filter((charge) => charge.outstanding_paise > 0);
  const amountMatches = open.filter(
    (charge) => charge.outstanding_paise === txn.amount_paise || charge.expected_paise === txn.amount_paise,
  );
  const nameMatch = uniqueNameMatch(txn.payer_name ?? "", open, txn.amount_paise);
  const pool = amountMatches.length > 0 ? amountMatches : nameMatch ? [nameMatch] : [];
  const collision = surnameCollision(txn.payer_name ?? "", charges);
  const windowOk = pool.length === 0 || inWindow(txn.paid_on, pool[0].due_day);
  const lateFeePaise = pool.length === 1 ? assessedLateFee(txn.paid_on, pool[0].due_day, pool[0].late_fee_paise) : 0;
  const candidates = pool.map(candidate);

  if (collision && pool.length >= 1) {
    return {
      tenantId: null,
      method: "rule",
      confidence: 0.4,
      status: "needs_review",
      reason: "Payer name matches more than one tenant. A verified reference is missing.",
      autoCredit: false,
      evidence: {
        bullets: [
          `Sender "${txn.payer_name || "unknown"}" shares a surname with more than one tenant.`,
          pool.length === 1
            ? `Amount matches the open charge for ${pool[0].name}, but the name is not proof.`
            : `${pool.length} open charges match this amount.`,
          "Human approval required. Ledger unchanged.",
        ],
        lateFeePaise,
        candidates,
        queueModel: true,
      },
    };
  }

  if (pool.length === 1 && windowOk) {
    const charge = pool[0];
    const partial = txn.amount_paise < charge.outstanding_paise;
    return {
      tenantId: charge.tenant_id,
      method: "rule",
      confidence: 0.72,
      status: "suggested",
      reason: partial
        ? "Single open charge fits this partial amount. Reference was not verified."
        : "Single open charge matches this amount and payment window. Reference was not verified.",
      autoCredit: false,
      evidence: {
        bullets: [
          "Amount matches one open charge.",
          "Payment date matches the expected payment window.",
          "Sender identity could not be verified from a rent reference.",
          "Human approval required. Ledger unchanged.",
        ],
        lateFeePaise,
        candidates,
        queueModel: false,
      },
    };
  }

  if (pool.length > 1) {
    return {
      tenantId: null,
      method: "rule",
      confidence: 0.3,
      status: "needs_review",
      reason: "More than one open charge matches this amount.",
      autoCredit: false,
      evidence: {
        bullets: [
          `${pool.length} tenants have the same open amount of ${formatInr(txn.amount_paise)}.`,
          "The payment has no verified rent reference.",
          "Human approval required. Ledger unchanged.",
        ],
        lateFeePaise: 0,
        candidates,
        queueModel: true,
      },
    };
  }

  return {
    tenantId: null,
    method: "rule",
    confidence: 0.2,
    status: "needs_review",
    reason: windowOk
      ? "No open charge matches this payment."
      : "Payment is outside the expected window and has no verified reference.",
    autoCredit: false,
    evidence: {
      bullets: ["No verified reference and no single open charge match.", "Ledger unchanged."],
      lateFeePaise: 0,
      candidates: [],
      queueModel: false,
    },
  };
}

function candidate(charge: ChargeCandidate) {
  return {
    tenantId: charge.tenant_id,
    name: charge.name,
    unit: charge.unit,
    outstandingPaise: charge.outstanding_paise,
  };
}

function tokens(value: string): string[] {
  return value
    .toUpperCase()
    .replace(/[^A-Z\s]/g, " ")
    .split(/\s+/)
    .filter((token) => token.length >= 3);
}

function surnameCollision(payer: string, charges: ChargeCandidate[]): boolean {
  const payerTokens = new Set(tokens(payer));
  if (payerTokens.size === 0) return false;
  const surnames = new Set<string>();
  for (const charge of charges) {
    const surname = tokens(charge.name).at(-1);
    if (surname && payerTokens.has(surname)) surnames.add(charge.tenant_id);
  }
  return surnames.size >= 2;
}

function uniqueNameMatch(payer: string, open: ChargeCandidate[], amountPaise: number): ChargeCandidate | null {
  const payerTokens = tokens(payer);
  if (payerTokens.length < 2) return null;
  const matches = open.filter((charge) => {
    const nameTokens = tokens(charge.name);
    return payerTokens.every((token) => nameTokens.includes(token)) && amountPaise <= charge.outstanding_paise;
  });
  return matches.length === 1 ? matches[0] : null;
}

export function assessedLateFee(paidOn: string, dueDay: number, feePaise: number): number {
  const [year, month, day] = paidOn.split("-").map(Number);
  if (!year || !month || !day) return 0;
  if (year > 2026 || (year === 2026 && month > 12) || (year === 2026 && month === 12 && day > dueDay)) {
    return feePaise;
  }
  return 0;
}

export function inWindow(paidOn: string, dueDay: number): boolean {
  const [year, month, day] = paidOn.split("-").map(Number);
  if (year === 2026 && month === 12) return true;
  const due = Date.UTC(2026, 11, dueDay);
  const paid = Date.UTC(year, month - 1, day);
  return Math.abs(paid - due) / 86_400_000 <= 10;
}
