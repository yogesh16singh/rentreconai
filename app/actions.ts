"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { draftWithModel, investigatePayment } from "@/lib/ai/bedrock";
import { getApp, resetApp } from "@/lib/db/client";
import { persistEvalRun, runSuite } from "@/lib/eval/run";
import { applyCredit } from "@/lib/ledger/applyCredit";
import { importCsv } from "@/lib/reconcile/importCsv";
import { loadSituations } from "@/lib/read/queries";
import { id } from "@/lib/utils";
import { SAMPLE_STATEMENT } from "@/lib/db/portfolio";

export type ImportState = { message: string; tone: "ok" | "warn" } | null;

export async function importStatementAction(_prev: ImportState, formData: FormData): Promise<ImportState> {
  const sample = formData.get("sample") === "1";
  let text = "";
  if (sample) {
    text = SAMPLE_STATEMENT;
  } else {
    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0) {
      return { tone: "warn", message: "Choose a CSV, or load the sample statement." };
    }
    text = await file.text();
  }
  const summary = importCsv(getApp(), text);
  revalidatePath("/", "layout");
  const problems = summary.errors.length ? ` ${summary.errors.length} row(s) skipped.` : "";
  return {
    tone: "ok",
    message: `Imported ${summary.inserted}. Credited ${summary.credited} from verified references. Blocked ${summary.duplicates} duplicate reference(s). ${summary.review} left for review.${problems}`,
  };
}

export async function resetDemoAction() {
  resetApp();
  revalidatePath("/", "layout");
  redirect("/");
}

export async function confirmMatchAction(formData: FormData) {
  const decisionId = String(formData.get("decisionId") ?? "");
  const result = applyCredit(getApp().sqlite, { decisionId, confirmedBy: "human" });
  revalidatePath("/", "layout");
  redirect(`/review?id=${decisionId}&notice=${result.reason}`);
}

export async function rejectMatchAction(formData: FormData) {
  const decisionId = String(formData.get("decisionId") ?? "");
  const app = getApp();
  const decision = app.sqlite
    .prepare(
      `SELECT d.id, d.status, b.utr
       FROM match_decisions d
       JOIN bank_transactions b ON b.id = d.transaction_id
       WHERE d.id = ?`,
    )
    .get(decisionId) as { id: string; status: string; utr: string } | undefined;
  if (!decision) redirect("/review?notice=missing_decision");
  const ledger = app.sqlite.prepare("SELECT id FROM ledger_entries WHERE utr = ?").get(decision.utr);
  if (ledger) redirect(`/review?id=${decisionId}&notice=already_credited`);
  const now = new Date().toISOString();
  app.sqlite
    .prepare("UPDATE match_decisions SET status = 'rejected', resolved_at = ? WHERE id = ?")
    .run(now, decisionId);
  app.sqlite
    .prepare(
      `UPDATE bank_transactions SET status = 'rejected'
       WHERE utr = ?`,
    )
    .run(decision.utr);
  revalidatePath("/", "layout");
  redirect(`/review?id=${decisionId}&notice=rejected`);
}

export async function rerunInvestigationAction(formData: FormData) {
  const transactionId = String(formData.get("transactionId") ?? "");
  const result = await investigatePayment(getApp(), transactionId, { live: true });
  revalidatePath("/", "layout");
  const decisionId = result.decisionId ?? "";
  redirect(`/review?id=${decisionId}&notice=investigated`);
}

export async function draftAction(formData: FormData) {
  const situationId = String(formData.get("situationId") ?? "");
  const app = getApp();
  const situation = loadSituations(app).find((item) => item.id === situationId);
  if (!situation) redirect("/communications");
  const drafts = await draftWithModel(situation.facts);
  const now = new Date().toISOString();
  const insert = app.sqlite.prepare(
    `INSERT INTO message_drafts (id, tenant_id, transaction_id, kind, language, body, source, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const draft of drafts) {
    insert.run(id("draft"), situation.tenantId, situation.transactionId, situation.kind, draft.language, draft.body, draft.source, now);
  }
  revalidatePath("/communications");
  redirect(`/communications?situation=${situationId}&drafted=1`);
}

export async function runEvalAction() {
  const { results, metrics } = runSuite();
  persistEvalRun(getApp(), "fixture", results, metrics);
  revalidatePath("/evals");
  redirect("/evals");
}
