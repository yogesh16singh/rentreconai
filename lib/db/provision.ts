import type { AppDb } from "@/lib/db/client";
import { extractLease } from "@/lib/lease/extract";
import { renderLease } from "@/lib/lease/template";
import { PERIOD, rupeesToPaise } from "@/lib/money";
import { id } from "@/lib/utils";

export type ProvisionInput = {
  id: string;
  name: string;
  unit: string;
  tower: string;
  rentRupees: number;
  dueDay?: number;
  lateFeeRupees?: number;
  ref?: string | null;
  leaseRentRupees?: number;
  injection?: boolean;
};

export function provisionTenant(app: AppDb, input: ProvisionInput) {
  const dueDay = input.dueDay ?? 5;
  const lateFeeRupees = input.lateFeeRupees ?? 0;
  const unitId = `unit_${input.unit.replace(/[^a-zA-Z0-9]/g, "").toLowerCase()}_${input.id}`;
  app.sqlite
    .prepare("INSERT INTO units (id, code, property_name, tower) VALUES (?, ?, ?, ?)")
    .run(unitId, input.unit, "Hyderabad portfolio", input.tower);
  app.sqlite
    .prepare("INSERT INTO tenants (id, name, unit_id, phone, upi_vpa) VALUES (?, ?, ?, ?, ?)")
    .run(input.id, input.name, unitId, null, null);
  app.sqlite
    .prepare(
      `INSERT INTO charges (
        id, tenant_id, period, expected_paise, outstanding_paise, due_day, late_fee_paise, expected_ref, lease_rent_paise, mismatch
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, 0)`,
    )
    .run(
      id("charge"),
      input.id,
      PERIOD,
      rupeesToPaise(input.rentRupees),
      rupeesToPaise(input.rentRupees),
      dueDay,
      rupeesToPaise(lateFeeRupees),
      input.ref ?? null,
    );
  const raw = renderLease({
    name: input.name,
    unit: input.unit,
    rentRupees: input.leaseRentRupees ?? input.rentRupees,
    dueDay,
    lateFeeRupees,
    injection: input.injection,
  });
  const extracted = extractLease(app, { tenantId: input.id, raw });
  if (!extracted.ok) {
    throw new Error(`Lease extract failed for ${input.name}: ${extracted.reason}`);
  }
  return extracted;
}
