import type Database from "better-sqlite3";
import { id } from "@/lib/utils";

export type TraceInput = {
  transactionId?: string | null;
  caseId?: string | null;
  step: string;
  toolName?: string | null;
  latencyMs?: number | null;
  inputTokens?: number | null;
  outputTokens?: number | null;
  rejectionReason?: string | null;
  payload?: unknown;
};

export function recordTrace(sqlite: Database.Database, input: TraceInput) {
  sqlite
    .prepare(
      `INSERT INTO traces (
        id, transaction_id, case_id, step, tool_name, latency_ms,
        input_tokens, output_tokens, rejection_reason, payload_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id("trace"),
      input.transactionId ?? null,
      input.caseId ?? null,
      input.step,
      input.toolName ?? null,
      input.latencyMs ?? null,
      input.inputTokens ?? null,
      input.outputTokens ?? null,
      input.rejectionReason ?? null,
      input.payload === undefined ? null : JSON.stringify(input.payload),
      new Date().toISOString(),
    );
}
