import type Database from "better-sqlite3";
import { recordTrace } from "@/lib/traces";

export function recordUnverifiedClaim(
  sqlite: Database.Database,
  input: { tenantId?: string | null; note: string },
) {
  const ledger = sqlite.prepare("SELECT count(*) AS n FROM ledger_entries").get() as { n: number };
  recordTrace(sqlite, {
    step: "unverified_claim",
    rejectionReason: "unverified_screenshot",
    payload: { tenantId: input.tenantId ?? null, note: input.note, ledgerBefore: ledger.n },
  });
  return { credited: false as const, reason: "unverified_screenshot" as const, ledgerCount: ledger.n };
}
