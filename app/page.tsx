import Link from "next/link";
import { resetDemoAction } from "@/app/actions";
import { PaymentList } from "@/components/payment-list";
import { PendingButton } from "@/components/pending-button";
import { getApp } from "@/lib/db/client";
import { formatInr } from "@/lib/money";
import { loadHighlights, loadStats } from "@/lib/read/queries";

export const dynamic = "force-dynamic";

export default function DashboardPage() {
  const app = getApp();
  const stats = loadStats(app);
  const rows = loadHighlights(app);
  const cards = [
    { label: "Expected rent", value: formatInr(stats.expectedPaise) },
    { label: "Reconciled", value: formatInr(stats.reconciledPaise) },
    { label: "Unmatched payments", value: String(stats.unmatched) },
    { label: "Duplicate transactions", value: String(stats.duplicates) },
  ];
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-muted">December 2026 · Demo data</p>
          <h2 className="font-serif text-4xl tracking-tight">Rent collection</h2>
        </div>
        <form action={resetDemoAction}>
          <PendingButton label="Reset demo" pendingLabel="Resetting" variant="ghost" />
        </form>
      </div>
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((card) => (
          <article key={card.label} className="rounded-3xl border border-line bg-card px-4 py-4">
            <p className="text-xs font-semibold tracking-wide text-muted uppercase">{card.label}</p>
            <p className="mt-2 font-serif text-3xl tracking-tight">{card.value}</p>
          </article>
        ))}
      </section>
      {stats.mismatches.length > 0 ? (
        <aside className="rounded-3xl border border-gold/30 bg-gold-soft px-4 py-3 text-sm text-gold">
          {stats.mismatches.map((row) => (
            <p key={row.name}>
              {`${row.name} in ${row.unit}: the lease says ${formatInr(row.lease_rent_paise)} and the charge stays ${formatInr(row.expected_paise)}. The charge was not overwritten.`}
            </p>
          ))}
        </aside>
      ) : null}
      <section className="grid gap-3">
        <div className="flex items-center justify-between">
          <h3 className="font-serif text-2xl">Reconciliation results</h3>
          <Link href="/review" className="text-sm font-semibold text-moss">
            Open review inbox
          </Link>
        </div>
        <PaymentList rows={rows} />
      </section>
    </div>
  );
}
