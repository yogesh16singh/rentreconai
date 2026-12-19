import { existsSync, readFileSync } from "fs";
import { investigatePayment } from "@/lib/ai/bedrock";
import { getApp } from "@/lib/db/client";

loadEnv(".env.local");
loadEnv(".env");

if (!process.env.BEDROCK_API_KEY?.trim()) {
  console.error("BEDROCK_API_KEY is not set. The fixture suite is `pnpm eval`.");
  process.exit(1);
}

const app = getApp();
const before = app.sqlite.prepare("SELECT count(*) AS n FROM ledger_entries").get() as { n: number };
const txn = app.sqlite.prepare("SELECT id FROM bank_transactions WHERE utr = ?").get("SKSHARMA22000") as {
  id: string;
};
const result = await investigatePayment(app, txn.id, { live: true });
const after = app.sqlite.prepare("SELECT count(*) AS n FROM ledger_entries").get() as { n: number };
console.log(JSON.stringify({ ...result, ledgerUnchanged: before.n === after.n }, null, 2));
if (before.n !== after.n) {
  console.error("Live investigation wrote the ledger.");
  process.exit(1);
}

function loadEnv(file: string) {
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq < 0) continue;
    const key = trimmed.slice(0, eq);
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = value;
  }
}
