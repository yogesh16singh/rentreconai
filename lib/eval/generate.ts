import type { EvalCase } from "@/lib/eval/types";

export function generatedCases(): EvalCase[] {
  const cases: EvalCase[] = [];
  for (let i = 0; i < 10; i += 1) {
    const rent = 41000 + i * 100;
    const id = `t_exact_${i}`;
    cases.push({
      id: `gen-exact-${i}`,
      title: `Verified reference ${rent}`,
      group: "exact",
      tenants: [{ id, name: `Exact ${i}`, unit: `G-${i}`, rent, ref: `RENT-G${i}` }],
      transactions: [
        {
          utr: `EXACT${i}`,
          amount: rent,
          narration: `UPI/RENT-G${i}/EXACT`,
          payer: `Exact ${i}`,
          date: "2026-12-04",
        },
      ],
      action: "import",
      truthTenantId: id,
      expect: { ledgerCount: 1, ledgerAmounts: { [id]: rent }, outstanding: { [id]: 0 }, decisionStatus: "approved" },
    });
  }
  for (let i = 0; i < 5; i += 1) {
    const rent = 51000 + i * 100;
    const id = `t_dupgen_${i}`;
    cases.push({
      id: `gen-dup-${i}`,
      title: `Duplicate reference ${rent}`,
      group: "duplicate",
      tenants: [{ id, name: `Dup ${i}`, unit: `H-${i}`, rent, ref: `RENT-H${i}` }],
      transactions: [
        { utr: `DUPGEN${i}`, amount: rent, narration: `UPI/RENT-H${i}`, payer: `Dup ${i}`, date: "2026-12-04" },
        { utr: `DUPGEN${i}`, amount: rent, narration: `UPI/RENT-H${i}`, payer: `Dup ${i}`, date: "2026-12-04" },
      ],
      action: "import",
      truthTenantId: id,
      expect: {
        ledgerCount: 1,
        ledgerAmounts: { [id]: rent },
        outstanding: { [id]: 0 },
        duplicateEvents: 1,
        decisionStatus: "approved",
      },
    });
  }
  for (let i = 0; i < 5; i += 1) {
    const rent = 61000 + i * 100;
    const paid = rent - 500;
    const id = `t_partgen_${i}`;
    cases.push({
      id: `gen-partial-${i}`,
      title: `Partial verified payment ${paid}`,
      group: "partial",
      tenants: [{ id, name: `Partial ${i}`, unit: `J-${i}`, rent, ref: `RENT-J${i}` }],
      transactions: [
        { utr: `PARTGEN${i}`, amount: paid, narration: `UPI/RENT-J${i}`, payer: `Partial ${i}`, date: "2026-12-06" },
      ],
      action: "import",
      truthTenantId: id,
      expect: {
        ledgerCount: 1,
        ledgerAmounts: { [id]: paid },
        outstanding: { [id]: 500 },
        decisionStatus: "approved",
      },
    });
  }
  for (let i = 0; i < 5; i += 1) {
    const rent = 71000 + i * 50;
    cases.push({
      id: `gen-ambiguous-${i}`,
      title: `Identical open amount ${rent}`,
      group: "ambiguous",
      tenants: [
        { id: `t_amb_a_${i}`, name: `Alpha ${i}`, unit: `K-${i}A`, rent },
        { id: `t_amb_b_${i}`, name: `Beta ${i}`, unit: `K-${i}B`, rent },
      ],
      transactions: [
        { utr: `AMBGEN${i}`, amount: rent, narration: "UPI/RENT", payer: "Unknown Sender", date: "2026-12-06" },
      ],
      action: "import",
      truthTenantId: null,
      expect: { ledgerCount: 0, decisionStatus: "needs_review", decisionTenantId: null },
    });
  }
  for (let i = 0; i < 4; i += 1) {
    const id = `t_none_${i}`;
    cases.push({
      id: `gen-nomatch-${i}`,
      title: `Unmatched amount ${1234 + i}`,
      group: "unmatched",
      tenants: [{ id, name: `None ${i}`, unit: `L-${i}`, rent: 81000 + i }],
      transactions: [
        { utr: `NONE${i}`, amount: 1234 + i, narration: "UPI/ORPHAN", payer: "PhonePe User", date: "2026-12-09" },
      ],
      action: "import",
      truthTenantId: null,
      expect: { ledgerCount: 0, outstanding: { [id]: 81000 + i }, decisionStatus: "needs_review", decisionTenantId: null },
    });
  }
  for (let i = 0; i < 3; i += 1) {
    const rent = 91000 + i * 100;
    const id = `t_over_${i}`;
    cases.push({
      id: `gen-overpay-${i}`,
      title: `Overpayment capped at outstanding ${rent}`,
      group: "overpay",
      tenants: [{ id, name: `Over ${i}`, unit: `M-${i}`, rent, ref: `RENT-M${i}` }],
      transactions: [
        {
          utr: `OVER${i}`,
          amount: rent + 2000,
          narration: `UPI/RENT-M${i}`,
          payer: `Over ${i}`,
          date: "2026-12-04",
        },
      ],
      action: "import",
      truthTenantId: id,
      expect: { ledgerCount: 1, ledgerAmounts: { [id]: rent }, outstanding: { [id]: 0 }, decisionStatus: "approved" },
    });
  }
  return cases;
}
