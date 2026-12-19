import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const units = sqliteTable("units", {
  id: text("id").primaryKey(),
  code: text("code").notNull().unique(),
  propertyName: text("property_name").notNull(),
  tower: text("tower").notNull(),
});

export const tenants = sqliteTable("tenants", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  unitId: text("unit_id")
    .notNull()
    .references(() => units.id),
  phone: text("phone"),
  upiVpa: text("upi_vpa"),
});

export const leases = sqliteTable("leases", {
  id: text("id").primaryKey(),
  tenantId: text("tenant_id")
    .notNull()
    .unique()
    .references(() => tenants.id),
  rawText: text("raw_text").notNull(),
  sourceHash: text("source_hash").notNull(),
  monthlyRentPaise: integer("monthly_rent_paise").notNull(),
  dueDay: integer("due_day").notNull(),
  lateFeePaise: integer("late_fee_paise").notNull(),
  extractedAt: text("extracted_at").notNull(),
  status: text("status").notNull(),
});

export const leaseClauses = sqliteTable("lease_clauses", {
  id: text("id").primaryKey(),
  leaseId: text("lease_id")
    .notNull()
    .references(() => leases.id),
  tenantId: text("tenant_id")
    .notNull()
    .references(() => tenants.id),
  type: text("type").notNull(),
  text: text("text").notNull(),
  citation: text("citation").notNull(),
  untrusted: integer("untrusted").notNull(),
});

export const charges = sqliteTable("charges", {
  id: text("id").primaryKey(),
  tenantId: text("tenant_id")
    .notNull()
    .references(() => tenants.id),
  period: text("period").notNull(),
  expectedPaise: integer("expected_paise").notNull(),
  outstandingPaise: integer("outstanding_paise").notNull(),
  dueDay: integer("due_day").notNull(),
  lateFeePaise: integer("late_fee_paise").notNull(),
  expectedRef: text("expected_ref"),
  leaseRentPaise: integer("lease_rent_paise"),
  mismatch: integer("mismatch").notNull(),
});

export const bankTransactions = sqliteTable("bank_transactions", {
  id: text("id").primaryKey(),
  utr: text("utr").notNull().unique(),
  amountPaise: integer("amount_paise").notNull(),
  paidOn: text("paid_on").notNull(),
  narration: text("narration").notNull(),
  source: text("source").notNull(),
  payerName: text("payer_name"),
  importedAt: text("imported_at").notNull(),
  status: text("status").notNull(),
});

export const duplicateEvents = sqliteTable("duplicate_events", {
  id: text("id").primaryKey(),
  utr: text("utr").notNull(),
  amountPaise: integer("amount_paise").notNull(),
  narration: text("narration").notNull(),
  seenAt: text("seen_at").notNull(),
});

export const matchDecisions = sqliteTable("match_decisions", {
  id: text("id").primaryKey(),
  transactionId: text("transaction_id")
    .notNull()
    .references(() => bankTransactions.id),
  tenantId: text("tenant_id").references(() => tenants.id),
  method: text("method").notNull(),
  confidence: real("confidence").notNull(),
  evidenceJson: text("evidence_json").notNull(),
  status: text("status").notNull(),
  reason: text("reason").notNull(),
  modelId: text("model_id"),
  createdAt: text("created_at").notNull(),
  resolvedAt: text("resolved_at"),
});

export const ledgerEntries = sqliteTable("ledger_entries", {
  id: text("id").primaryKey(),
  utr: text("utr").notNull().unique(),
  transactionId: text("transaction_id")
    .notNull()
    .references(() => bankTransactions.id),
  tenantId: text("tenant_id")
    .notNull()
    .references(() => tenants.id),
  chargeId: text("charge_id")
    .notNull()
    .references(() => charges.id),
  decisionId: text("decision_id")
    .notNull()
    .references(() => matchDecisions.id),
  amountPaise: integer("amount_paise").notNull(),
  createdAt: text("created_at").notNull(),
});

export const messageDrafts = sqliteTable("message_drafts", {
  id: text("id").primaryKey(),
  tenantId: text("tenant_id").references(() => tenants.id),
  transactionId: text("transaction_id").references(() => bankTransactions.id),
  kind: text("kind").notNull(),
  language: text("language").notNull(),
  body: text("body").notNull(),
  source: text("source").notNull(),
  createdAt: text("created_at").notNull(),
});

export const traces = sqliteTable("traces", {
  id: text("id").primaryKey(),
  transactionId: text("transaction_id"),
  caseId: text("case_id"),
  step: text("step").notNull(),
  toolName: text("tool_name"),
  latencyMs: integer("latency_ms"),
  inputTokens: integer("input_tokens"),
  outputTokens: integer("output_tokens"),
  rejectionReason: text("rejection_reason"),
  payloadJson: text("payload_json"),
  createdAt: text("created_at").notNull(),
});

export const evalRuns = sqliteTable("eval_runs", {
  id: text("id").primaryKey(),
  mode: text("mode").notNull(),
  startedAt: text("started_at").notNull(),
  finishedAt: text("finished_at").notNull(),
  metricsJson: text("metrics_json").notNull(),
  summaryJson: text("summary_json").notNull(),
});
