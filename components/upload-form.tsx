"use client";

import { useActionState } from "react";
import { importStatementAction } from "@/app/actions";
import { PendingButton } from "@/components/pending-button";

export function UploadForm() {
  const [state, action] = useActionState(importStatementAction, null);
  return (
    <form action={action} className="grid gap-4 rounded-3xl border border-line bg-card p-5">
      <div>
        <h2 className="font-serif text-2xl">Import a statement</h2>
        <p className="mt-1 text-sm text-muted">
          UTR, date, amount, narration, source, payer name. Verified rent references credit themselves. Everything else waits.
        </p>
      </div>
      <input
        name="file"
        type="file"
        accept=".csv,text/csv"
        className="block w-full text-sm file:mr-4 file:rounded-full file:border-0 file:bg-ink file:px-4 file:py-2 file:text-sm file:font-semibold file:text-paper"
      />
      <div className="flex flex-wrap gap-2">
        <PendingButton label="Reconcile statement" pendingLabel="Reconciling" />
        <PendingButton label="Load sample CSV" pendingLabel="Loading sample" variant="ghost" name="sample" value="1" />
      </div>
      {state ? (
        <p className={state.tone === "warn" ? "text-sm text-clay" : "text-sm text-moss"}>{state.message}</p>
      ) : null}
    </form>
  );
}
