import { describe, expect, it } from "vitest";
import { openDatabase } from "@/lib/db/client";
import { provisionTenant } from "@/lib/db/provision";
import { applyCredit } from "@/lib/ledger/applyCredit";
import { paymentsToCsv } from "@/lib/reconcile/csv";
import { importCsv } from "@/lib/reconcile/importCsv";

function setup() {
  const app = openDatabase(":memory:");
  provisionTenant(app, {
    id: "t1",
    name: "Test Tenant",
    unit: "A-1",
    tower: "A",
    rentRupees: 20000,
    ref: "RENT-A1",
    lateFeeRupees: 500,
  });
  return app;
}

describe("applyCredit", () => {
  it("credits a partial verified payment once", () => {
    const app = setup();
    importCsv(
      app,
      paymentsToCsv([
        {
          utr: "U1",
          date: "2026-12-18",
          amount: 8000,
          narration: "UPI/RENT-A1",
          source: "upi",
          payerName: "Test Tenant",
        },
      ]),
    );
    const charge = app.sqlite.prepare("SELECT outstanding_paise FROM charges WHERE tenant_id = 't1'").get() as {
      outstanding_paise: number;
    };
    expect(charge.outstanding_paise).toBe(1_200_000);
    const decision = app.sqlite.prepare("SELECT id, method FROM match_decisions").get() as {
      id: string;
      method: string;
    };
    expect(decision.method).toBe("exact");
    expect(applyCredit(app.sqlite, { decisionId: decision.id, confirmedBy: "human" }).reason).toBe(
      "already_credited",
    );
    const evidence = app.sqlite.prepare("SELECT evidence_json FROM match_decisions").get() as {
      evidence_json: string;
    };
    expect(evidence.evidence_json).toContain("Late fee");
  });

  it("refuses a model decision presented as a verified reference", () => {
    const app = setup();
    importCsv(
      app,
      paymentsToCsv([
        {
          utr: "U2",
          date: "2026-12-05",
          amount: 20000,
          narration: "UPI from somewhere",
          source: "upi",
          payerName: "Other Person",
        },
      ]),
    );
    const decision = app.sqlite.prepare("SELECT id, method, status FROM match_decisions").get() as {
      id: string;
      method: string;
      status: string;
    };
    expect(decision.method).toBe("rule");
    expect(decision.status).toBe("suggested");
    expect(applyCredit(app.sqlite, { decisionId: decision.id, confirmedBy: "verified_reference" }).reason).toBe(
      "not_authorized",
    );
    const ledger = app.sqlite.prepare("SELECT count(*) AS n FROM ledger_entries").get() as { n: number };
    expect(ledger.n).toBe(0);
    const credited = applyCredit(app.sqlite, { decisionId: decision.id, confirmedBy: "human" });
    expect(credited.applied).toBe(true);
    expect(applyCredit(app.sqlite, { decisionId: decision.id, confirmedBy: "human" }).reason).toBe(
      "already_credited",
    );
  });
});
