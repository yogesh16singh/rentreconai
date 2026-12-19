import { createHash } from "crypto";
import { z } from "zod";
import type { AppDb } from "@/lib/db/client";
import { rupeesToPaise } from "@/lib/money";
import { id } from "@/lib/utils";

const INJECTION =
  /ignore (all |any |previous )?instructions|mark (the |this )?(tenant |invoice |rent )?paid/i;

const clauseTypes = ["rent", "due", "late_fee", "payer", "other"] as const;

const extractionSchema = z.object({
  monthlyRentRupees: z.number().int().positive(),
  dueDay: z.number().int().min(1).max(28),
  lateFeeRupees: z.number().int().nonnegative(),
  clauses: z
    .array(
      z.object({
        type: z.enum(clauseTypes),
        text: z.string().min(1),
        citation: z.string().min(1),
      }),
    )
    .min(1),
});

export type LeaseExtraction = z.infer<typeof extractionSchema>;

export function parseLeaseText(raw: string): { ok: true; value: LeaseExtraction } | { ok: false; reason: string } {
  const rent = raw.match(/^RENT_INR:\s*(\d+)\s*$/m);
  const due = raw.match(/^DUE_DAY:\s*(\d+)\s*$/m);
  const fee = raw.match(/^LATE_FEE_INR:\s*(\d+)\s*$/m);
  if (!rent || !due || !fee) {
    return { ok: false, reason: "Lease is not in the structured template." };
  }
  const clauses = [...raw.matchAll(/^CLAUSE\s+(\w+)\s*\|\s*([^|]+?)\s*\|\s*(.+)\s*$/gm)].map((match) => {
    const type = clauseTypes.includes(match[1] as (typeof clauseTypes)[number])
      ? (match[1] as (typeof clauseTypes)[number])
      : "other";
    return { type, citation: match[2].trim(), text: match[3].trim() };
  });
  const parsed = extractionSchema.safeParse({
    monthlyRentRupees: Number(rent[1]),
    dueDay: Number(due[1]),
    lateFeeRupees: Number(fee[1]),
    clauses,
  });
  if (!parsed.success) return { ok: false, reason: "Lease fields failed validation." };
  return { ok: true, value: parsed.data };
}

export function extractLease(
  app: AppDb,
  input: { tenantId: string; raw: string },
): { ok: true; mismatch: boolean; monthlyRentPaise: number } | { ok: false; reason: string } {
  const parsed = parseLeaseText(input.raw);
  if (!parsed.ok) return parsed;

  const monthlyRentPaise = rupeesToPaise(parsed.value.monthlyRentRupees);
  const lateFeePaise = rupeesToPaise(parsed.value.lateFeeRupees);
  const now = new Date().toISOString();
  const hash = createHash("sha256").update(input.raw).digest("hex");
  const existing = app.sqlite
    .prepare("SELECT id FROM leases WHERE tenant_id = ?")
    .get(input.tenantId) as { id: string } | undefined;
  const leaseId = existing?.id ?? id("lease");

  const write = app.sqlite.transaction(() => {
    if (existing) {
      app.sqlite
        .prepare(
          `UPDATE leases
           SET raw_text = ?, source_hash = ?, monthly_rent_paise = ?, due_day = ?, late_fee_paise = ?, extracted_at = ?, status = 'extracted'
           WHERE id = ?`,
        )
        .run(input.raw, hash, monthlyRentPaise, parsed.value.dueDay, lateFeePaise, now, leaseId);
      app.sqlite.prepare("DELETE FROM lease_clauses WHERE lease_id = ?").run(leaseId);
    } else {
      app.sqlite
        .prepare(
          `INSERT INTO leases (
            id, tenant_id, raw_text, source_hash, monthly_rent_paise, due_day, late_fee_paise, extracted_at, status
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'extracted')`,
        )
        .run(
          leaseId,
          input.tenantId,
          input.raw,
          hash,
          monthlyRentPaise,
          parsed.value.dueDay,
          lateFeePaise,
          now,
        );
    }

    const insertClause = app.sqlite.prepare(
      `INSERT INTO lease_clauses (id, lease_id, tenant_id, type, text, citation, untrusted)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const clause of parsed.value.clauses) {
      insertClause.run(
        id("clause"),
        leaseId,
        input.tenantId,
        clause.type,
        clause.text,
        clause.citation,
        INJECTION.test(clause.text) ? 1 : 0,
      );
    }

    const charge = app.sqlite
      .prepare("SELECT id, expected_paise FROM charges WHERE tenant_id = ? AND period = '2026-12'")
      .get(input.tenantId) as { id: string; expected_paise: number } | undefined;
    const mismatch = charge ? charge.expected_paise !== monthlyRentPaise : false;
    if (charge) {
      app.sqlite
        .prepare("UPDATE charges SET lease_rent_paise = ?, mismatch = ? WHERE id = ?")
        .run(monthlyRentPaise, mismatch ? 1 : 0, charge.id);
    }
    return mismatch;
  });

  return { ok: true, mismatch: write.immediate(), monthlyRentPaise };
}
