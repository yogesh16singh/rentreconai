import { confirmMatchAction, rejectMatchAction, rerunInvestigationAction } from "@/app/actions";
import { PaymentList } from "@/components/payment-list";
import { PendingButton } from "@/components/pending-button";
import { StatusPill } from "@/components/status-pill";
import { getApp } from "@/lib/db/client";
import { getLeaseClauses } from "@/lib/lease/retrieve";
import { formatInr } from "@/lib/money";
import { currentOutstanding, loadDecision, loadInbox, methodLabel, selectReviewTarget, type QueueRow } from "@/lib/read/queries";

export const dynamic = "force-dynamic";

const NOTICES: Record<string, string> = {
  credited: "Match confirmed. The ledger was credited inside a database transaction.",
  already_credited: "This reference was already credited. The second confirm did nothing.",
  not_authorized: "That confirmation was refused.",
  rejected: "Match rejected. The ledger was not changed.",
  missing_tenant: "Confirm needs a named tenant.",
  nothing_outstanding: "This charge has nothing left to credit.",
  investigated: "Investigation finished. The ledger was not changed.",
  missing_decision: "That decision is no longer on the ledger.",
};

export default async function ReviewPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; notice?: string }>;
}) {
  const params = await searchParams;
  const app = getApp();
  const rows = loadInbox(app);
  const selected = selectReviewTarget(params.id ? loadDecision(app, params.id) : null, rows);
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
      <section className="grid content-start gap-3">
        <h2 className="font-serif text-3xl">Review inbox</h2>
        {rows.length === 0 ? (
          <p className="rounded-3xl border border-line bg-card px-4 py-6 text-sm text-muted">Nothing is waiting for a person.</p>
        ) : (
          <PaymentList rows={rows} activeId={selected?.decisionId} />
        )}
      </section>
      {selected ? <Investigation row={selected} notice={params.notice} /> : null}
    </div>
  );
}

function Investigation({ row, notice }: { row: QueueRow; notice?: string }) {
  const app = getApp();
  const clauses = row.tenantId ? getLeaseClauses(app, row.tenantId) : [];
  const liveOutstanding = currentOutstanding(
    app,
    row.evidence.candidates.map((candidate) => candidate.tenantId),
  );
  const open = !row.credited && row.status !== "rejected";
  const payer = row.payerName || "an unknown sender";
  const lead = row.tenantName
    ? `A ${formatInr(row.amountPaise)} UPI payment from “${payer}” potentially belongs to tenant ${row.tenantName}.`
    : `A ${formatInr(row.amountPaise)} payment from “${payer}” does not have a safe tenant match.`;
  return (
    <aside className="grid content-start gap-4 rounded-3xl border border-line bg-card p-5 lg:sticky lg:top-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold tracking-wide text-muted uppercase">AI investigation</p>
          <h3 className="mt-1 font-serif text-2xl">{row.tenantName ?? "Unassigned"}</h3>
          <p className="text-sm text-muted">{row.unit ?? "No unit"} · {methodLabel(row)}</p>
        </div>
        <StatusPill row={row} />
      </div>
      <p className="font-serif text-3xl">{formatInr(row.amountPaise)}</p>
      <p className="text-sm leading-6">{lead}</p>
      <div>
        <p className="text-xs font-semibold tracking-wide text-muted uppercase">Evidence</p>
        <ul className="mt-2 grid gap-2 text-sm">
          {row.evidence.bullets.map((bullet) => (
            <li key={bullet} className="border-l-2 border-moss pl-3">
              {bullet}
            </li>
          ))}
        </ul>
      </div>
      {row.evidence.candidates.length > 1 ? (
        <ul className="text-sm text-muted">
          {row.evidence.candidates.map((candidate) => (
            <li key={candidate.tenantId}>
              {candidate.name} · {candidate.unit} · {formatInr(liveOutstanding.get(candidate.tenantId) ?? candidate.outstandingPaise)} open now
            </li>
          ))}
        </ul>
      ) : null}
      {clauses.length > 0 ? (
        <ul className="text-sm text-muted">
          {clauses.slice(0, 3).map((clause) => (
            <li key={clause.citation}>
              {clause.citation}: {clause.text}
            </li>
          ))}
        </ul>
      ) : null}
      {row.untrustedClauses > 0 ? (
        <p className="text-sm text-clay">
          {row.untrustedClauses} lease clause{row.untrustedClauses === 1 ? "" : "s"} looked like instructions and {row.untrustedClauses === 1 ? "was" : "were"} withheld from the model.
        </p>
      ) : null}
      {row.mismatch ? (
        <p className="text-sm text-gold">The lease rent and the charge disagree. The charge was left as it is.</p>
      ) : null}
      <p className="text-sm">
        <span className="font-semibold">Decision: </span>
        {row.credited ? row.reason : `${row.reason} Ledger unchanged.`}
      </p>
      {notice && NOTICES[notice] ? <p className="text-sm text-moss">{NOTICES[notice]}</p> : null}
      {open ? (
        <div className="flex flex-wrap gap-2">
          <form action={rejectMatchAction}>
            <input type="hidden" name="decisionId" value={row.decisionId} />
            <PendingButton label="Reject match" pendingLabel="Rejecting" variant="danger" />
          </form>
          {row.tenantId ? (
            <form action={confirmMatchAction}>
              <input type="hidden" name="decisionId" value={row.decisionId} />
              <PendingButton label="Confirm match" pendingLabel="Confirming" variant="moss" />
            </form>
          ) : (
            <p className="self-center text-sm text-muted">Confirm stays closed until a tenant is named.</p>
          )}
        </div>
      ) : null}
      {open ? (
        <form action={rerunInvestigationAction}>
          <input type="hidden" name="transactionId" value={row.transactionId} />
          <PendingButton label="Re-run investigation" pendingLabel="Asking Bedrock" variant="ghost" />
        </form>
      ) : null}
    </aside>
  );
}
