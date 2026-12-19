import { describe, expect, it } from "vitest";
import { openDatabase } from "@/lib/db/client";
import { PERIOD } from "@/lib/money";
import { currentOutstanding, selectReviewTarget, type QueueRow } from "@/lib/read/queries";

function row(id: string, status: string): QueueRow {
  return {
    decisionId: id,
    transactionId: id,
    status,
    method: "llm",
    confidence: 0.6,
    reason: "Sender identity could not be verified.",
    evidence: { bullets: [], lateFeePaise: 0, candidates: [], queueModel: false },
    modelId: "fixture",
    tenantId: "tenant_neha",
    tenantName: "Neha Sharma",
    unit: "B-210",
    utr: "SKSHARMA22000",
    amountPaise: 2_200_000,
    paidOn: "2026-12-06",
    narration: "UPI",
    payerName: "S K Sharma",
    source: "upi",
    outstandingPaise: 0,
    mismatch: 0,
    credited: status === "approved",
    untrustedClauses: 0,
  };
}

describe("currentOutstanding", () => {
  it("reads the charge after a later credit, not the amount stored on the decision", () => {
    const app = openDatabase(":memory:");
    app.sqlite.prepare("INSERT INTO units (id, code, property_name, tower) VALUES ('u1', 'D-12', 'Demo', 'D')").run();
    app.sqlite.prepare("INSERT INTO tenants (id, name, unit_id) VALUES ('tenant_kavya', 'Kavya Rao', 'u1')").run();
    app.sqlite
      .prepare(
        `INSERT INTO charges (id, tenant_id, period, expected_paise, outstanding_paise, due_day, late_fee_paise, mismatch)
         VALUES ('c1', 'tenant_kavya', ?, 1500000, 0, 5, 0, 0)`,
      )
      .run(PERIOD);
    expect(currentOutstanding(app, ["tenant_kavya"]).get("tenant_kavya")).toBe(0);
    app.sqlite.close();
  });
});

describe("selectReviewTarget", () => {
  it("keeps a confirmed decision on screen after it leaves the inbox", () => {
    const confirmed = row("decision_neha", "approved");
    const stillOpen = row("decision_other", "needs_review");
    expect(selectReviewTarget(confirmed, [stillOpen])?.decisionId).toBe("decision_neha");
  });
});
