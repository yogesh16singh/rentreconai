import { cn } from "@/lib/utils";
import { statusLabel, type QueueRow } from "@/lib/read/queries";

export function StatusPill({ row }: { row: Pick<QueueRow, "status" | "credited" | "outstandingPaise"> }) {
  const label = statusLabel(row);
  const tone =
    label === "Matched"
      ? "bg-moss-soft text-moss"
      : label === "Partial payment"
        ? "bg-gold-soft text-gold"
        : label === "Rejected"
          ? "bg-clay-soft text-clay"
          : "bg-clay-soft text-clay";
  return <span className={cn("rounded-full px-2.5 py-1 text-xs font-semibold", tone)}>{label}</span>;
}
