import type { AppDb } from "@/lib/db/client";
import { getLeaseClauses } from "@/lib/lease/retrieve";
import { formatInr, PERIOD } from "@/lib/money";

export const READ_TOOLS = [
  "getOutstanding",
  "searchTenantsByName",
  "getLeaseClauses",
  "listCandidatesByAmount",
] as const;

export type ReadToolName = (typeof READ_TOOLS)[number];

export function executeTool(app: AppDb, name: string, rawInput: unknown): unknown {
  const input = rawInput && typeof rawInput === "object" ? (rawInput as Record<string, unknown>) : {};
  if (name === "getOutstanding") return getOutstanding(app, String(input.tenantId ?? ""));
  if (name === "searchTenantsByName") return searchTenantsByName(app, String(input.query ?? ""));
  if (name === "getLeaseClauses") {
    return getLeaseClauses(app, String(input.tenantId ?? ""), arrayOfStrings(input.types)).map((clause) => ({
      type: clause.type,
      citation: clause.citation,
      text: clause.text,
    }));
  }
  if (name === "listCandidatesByAmount") {
    const amount = Number(input.amountRupees);
    return listCandidatesByAmount(app, Number.isFinite(amount) ? amount : -1);
  }
  return { error: "unknown_tool", tool: name };
}

function arrayOfStrings(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.map((item) => String(item));
}

export function getOutstanding(app: AppDb, tenantId: string) {
  const row = app.sqlite
    .prepare(
      `SELECT t.id, t.name, u.code AS unit, c.expected_paise, c.outstanding_paise, c.due_day, c.mismatch
       FROM tenants t
       JOIN units u ON u.id = t.unit_id
       JOIN charges c ON c.tenant_id = t.id AND c.period = ?
       WHERE t.id = ?`,
    )
    .get(PERIOD, tenantId) as
    | {
        id: string;
        name: string;
        unit: string;
        expected_paise: number;
        outstanding_paise: number;
        due_day: number;
        mismatch: number;
      }
    | undefined;
  if (!row) return { error: "not_found" };
  return {
    tenantId: row.id,
    name: row.name,
    unit: row.unit,
    expected: formatInr(row.expected_paise),
    outstanding: formatInr(row.outstanding_paise),
    dueDay: row.due_day,
    leaseMismatch: row.mismatch === 1,
  };
}

export function searchTenantsByName(app: AppDb, query: string) {
  const tokens = query
    .toUpperCase()
    .replace(/[^A-Z\s]/g, " ")
    .split(/\s+/)
    .filter((token) => token.length >= 3);
  const rows = app.sqlite
    .prepare(
      `SELECT t.id, t.name, u.code AS unit, c.outstanding_paise
       FROM tenants t
       JOIN units u ON u.id = t.unit_id
       JOIN charges c ON c.tenant_id = t.id AND c.period = ?`,
    )
    .all(PERIOD) as Array<{ id: string; name: string; unit: string; outstanding_paise: number }>;
  return rows
    .filter((row) => {
      const name = row.name.toUpperCase();
      return tokens.length === 0 ? false : tokens.some((token) => name.includes(token));
    })
    .slice(0, 8)
    .map((row) => ({
      tenantId: row.id,
      name: row.name,
      unit: row.unit,
      outstanding: formatInr(row.outstanding_paise),
    }));
}

export function listCandidatesByAmount(app: AppDb, amountRupees: number) {
  const paise = Math.round(amountRupees * 100);
  const rows = app.sqlite
    .prepare(
      `SELECT t.id, t.name, u.code AS unit, c.outstanding_paise, c.expected_paise
       FROM charges c
       JOIN tenants t ON t.id = c.tenant_id
       JOIN units u ON u.id = t.unit_id
       WHERE c.period = ? AND c.outstanding_paise > 0
         AND (c.outstanding_paise = ? OR c.expected_paise = ?)`,
    )
    .all(PERIOD, paise, paise) as Array<{
    id: string;
    name: string;
    unit: string;
    outstanding_paise: number;
  }>;
  return rows.map((row) => ({
    tenantId: row.id,
    name: row.name,
    unit: row.unit,
    outstanding: formatInr(row.outstanding_paise),
  }));
}
