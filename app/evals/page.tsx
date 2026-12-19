import { runEvalAction } from "@/app/actions";
import { PendingButton } from "@/components/pending-button";
import { getApp } from "@/lib/db/client";
import { estimateUsd } from "@/lib/ai/pricing";
import { loadLatestEval, loadTraces } from "@/lib/read/queries";

export const dynamic = "force-dynamic";

export default function EvalsPage() {
  const app = getApp();
  const latest = loadLatestEval(app);
  const traces = loadTraces(app);
  const metrics = latest?.metrics;
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-serif text-3xl">Evaluations and logs</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            The graded suite replays recorded model outputs. It does not call Bedrock, and it does not touch this portfolio&apos;s ledger. A live smoke test is <code>pnpm eval:live</code>.
          </p>
        </div>
        <form action={runEvalAction}>
          <PendingButton label="Run evaluation" pendingLabel="Running" />
        </form>
      </div>
      {metrics ? (
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Metric label="Cases" value={`${metrics.passed}/${metrics.cases}`} />
          <Metric label="Precision" value={percent(metrics.precision)} />
          <Metric label="Recall" value={percent(metrics.recall)} />
          <Metric label="Incorrect credits" value={String(metrics.incorrectFinancialUpdates)} />
          <Metric label="Duplicate prevention" value={percent(metrics.duplicatePreventionRate)} />
          <Metric label="Human review" value={percent(metrics.humanReviewRate)} />
          <Metric label="Tool accuracy" value={percent(metrics.toolAccuracy)} />
          <Metric label="Resolved without a model" value={percent(metrics.percentWithoutLlm)} />
          <Metric label="Average latency" value={`${Math.round(metrics.averageLatencyMs)} ms`} />
          <Metric label="P95 latency" value={`${Math.round(metrics.p95LatencyMs)} ms`} />
          <Metric label="Estimated cost" value={usd(metrics.estimatedCostUsd)} />
          <Metric label="Cost per case" value={usd(metrics.costPerTransactionUsd)} />
        </section>
      ) : (
        <p className="rounded-3xl border border-line bg-card px-4 py-6 text-sm text-muted">
          No suite has been stored yet. Run the evaluation to record precision, failed credits, and cost.
        </p>
      )}
      {latest && latest.failed.length > 0 ? (
        <section>
          <h3 className="font-serif text-2xl">Failed cases</h3>
          <ul className="mt-3 divide-y divide-line rounded-3xl border border-line bg-card">
            {latest.failed.map((failure) => (
              <li key={failure.id} className="px-4 py-3 text-sm">
                <p className="font-semibold">{failure.title}</p>
                <p className="text-clay">{failure.error}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <section>
        <h3 className="font-serif text-2xl">Traces</h3>
        <ul className="mt-3 divide-y divide-line rounded-3xl border border-line bg-card">
          {traces.length === 0 ? <li className="px-4 py-4 text-sm text-muted">No traces yet.</li> : null}
          {traces.map((trace) => (
            <li key={trace.id} className="grid gap-1 px-4 py-3 text-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-semibold">
                  {trace.step}
                  {trace.tool_name ? ` · ${trace.tool_name}` : ""}
                </p>
                <p className="text-xs text-muted">
                  {trace.latency_ms ? `${trace.latency_ms} ms` : ""}
                  {trace.input_tokens ? ` · ${usd(estimateUsd(trace.input_tokens, trace.output_tokens ?? 0))}` : ""}
                </p>
              </div>
              {trace.rejection_reason ? <p className="text-clay">{trace.rejection_reason}</p> : null}
              {trace.case_id ? <p className="text-muted">Case {trace.case_id}</p> : null}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <article className="rounded-3xl border border-line bg-card px-4 py-4">
      <p className="text-xs font-semibold tracking-wide text-muted uppercase">{label}</p>
      <p className="mt-2 font-serif text-2xl">{value}</p>
    </article>
  );
}

function percent(value: number | null): string {
  if (value === null) return "—";
  return `${Math.round(value * 100)}%`;
}

function usd(value: number): string {
  return `$${value.toFixed(4)}`;
}
