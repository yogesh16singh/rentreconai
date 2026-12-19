import type { AppDb } from "@/lib/db/client";

export type ClauseRow = {
  type: string;
  text: string;
  citation: string;
  untrusted: number;
};

export function getLeaseClauses(
  app: AppDb,
  tenantId: string,
  types?: string[],
  options?: { includeUntrusted?: boolean },
): ClauseRow[] {
  const rows = app.sqlite
    .prepare(
      `SELECT type, text, citation, untrusted
       FROM lease_clauses
       WHERE tenant_id = ?
       ORDER BY citation`,
    )
    .all(tenantId) as ClauseRow[];
  return rows.filter((row) => {
    if (!options?.includeUntrusted && row.untrusted) return false;
    if (types && types.length > 0 && !types.includes(row.type)) return false;
    return true;
  });
}
