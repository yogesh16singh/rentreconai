import Link from "next/link";
import { formatInr } from "@/lib/money";
import { methodLabel, type QueueRow } from "@/lib/read/queries";
import { StatusPill } from "@/components/status-pill";

export function PaymentList({ rows, activeId }: { rows: QueueRow[]; activeId?: string }) {
  return (
    <ul className="divide-y divide-line rounded-3xl border border-line bg-card">
      {rows.map((row) => {
        const active = row.decisionId === activeId;
        return (
          <li key={row.decisionId}>
            <Link
              href={`/review?id=${row.decisionId}`}
              className={`grid gap-2 px-4 py-4 sm:grid-cols-[1fr_auto] sm:items-center ${active ? "bg-moss-soft/60" : "hover:bg-paper/60"}`}
            >
              <div>
                <div className="flex flex-wrap items-baseline gap-x-3">
                  <p className="font-semibold">{row.tenantName ?? row.payerName ?? "Unknown sender"}</p>
                  <p className="text-sm text-muted">{row.unit ?? "Unassigned"}</p>
                </div>
                <p className="mt-1 text-sm text-muted">
                  {row.utr} · {row.source.toUpperCase()} · {methodLabel(row)}
                </p>
              </div>
              <div className="flex items-center justify-between gap-3 sm:justify-end">
                <p className="font-serif text-xl">{formatInr(row.amountPaise)}</p>
                <StatusPill row={row} />
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
