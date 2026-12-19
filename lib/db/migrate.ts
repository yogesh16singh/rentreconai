import type Database from "better-sqlite3";

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS units (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  property_name TEXT NOT NULL,
  tower TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tenants (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  unit_id TEXT NOT NULL REFERENCES units(id),
  phone TEXT,
  upi_vpa TEXT
);

CREATE TABLE IF NOT EXISTS leases (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL UNIQUE REFERENCES tenants(id),
  raw_text TEXT NOT NULL,
  source_hash TEXT NOT NULL,
  monthly_rent_paise INTEGER NOT NULL,
  due_day INTEGER NOT NULL,
  late_fee_paise INTEGER NOT NULL,
  extracted_at TEXT NOT NULL,
  status TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lease_clauses (
  id TEXT PRIMARY KEY,
  lease_id TEXT NOT NULL REFERENCES leases(id),
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  type TEXT NOT NULL,
  text TEXT NOT NULL,
  citation TEXT NOT NULL,
  untrusted INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS charges (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  period TEXT NOT NULL,
  expected_paise INTEGER NOT NULL,
  outstanding_paise INTEGER NOT NULL,
  due_day INTEGER NOT NULL,
  late_fee_paise INTEGER NOT NULL,
  expected_ref TEXT,
  lease_rent_paise INTEGER,
  mismatch INTEGER NOT NULL,
  UNIQUE (tenant_id, period)
);

CREATE TABLE IF NOT EXISTS bank_transactions (
  id TEXT PRIMARY KEY,
  utr TEXT NOT NULL UNIQUE,
  amount_paise INTEGER NOT NULL,
  paid_on TEXT NOT NULL,
  narration TEXT NOT NULL,
  source TEXT NOT NULL,
  payer_name TEXT,
  imported_at TEXT NOT NULL,
  status TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS duplicate_events (
  id TEXT PRIMARY KEY,
  utr TEXT NOT NULL,
  amount_paise INTEGER NOT NULL,
  narration TEXT NOT NULL,
  seen_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS match_decisions (
  id TEXT PRIMARY KEY,
  transaction_id TEXT NOT NULL REFERENCES bank_transactions(id),
  tenant_id TEXT REFERENCES tenants(id),
  method TEXT NOT NULL,
  confidence REAL NOT NULL,
  evidence_json TEXT NOT NULL,
  status TEXT NOT NULL,
  reason TEXT NOT NULL,
  model_id TEXT,
  created_at TEXT NOT NULL,
  resolved_at TEXT
);

CREATE TABLE IF NOT EXISTS ledger_entries (
  id TEXT PRIMARY KEY,
  utr TEXT NOT NULL UNIQUE,
  transaction_id TEXT NOT NULL REFERENCES bank_transactions(id),
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  charge_id TEXT NOT NULL REFERENCES charges(id),
  decision_id TEXT NOT NULL REFERENCES match_decisions(id),
  amount_paise INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS message_drafts (
  id TEXT PRIMARY KEY,
  tenant_id TEXT REFERENCES tenants(id),
  transaction_id TEXT REFERENCES bank_transactions(id),
  kind TEXT NOT NULL,
  language TEXT NOT NULL,
  body TEXT NOT NULL,
  source TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS traces (
  id TEXT PRIMARY KEY,
  transaction_id TEXT,
  case_id TEXT,
  step TEXT NOT NULL,
  tool_name TEXT,
  latency_ms INTEGER,
  input_tokens INTEGER,
  output_tokens INTEGER,
  rejection_reason TEXT,
  payload_json TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS eval_runs (
  id TEXT PRIMARY KEY,
  mode TEXT NOT NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT NOT NULL,
  metrics_json TEXT NOT NULL,
  summary_json TEXT NOT NULL
);
`;

export function migrate(sqlite: Database.Database) {
  sqlite.exec(SCHEMA_SQL);
}
