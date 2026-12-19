import { draftAction } from "@/app/actions";
import { PendingButton } from "@/components/pending-button";
import { bedrockConfigured } from "@/lib/ai/bedrock";
import { templateDrafts, type Language } from "@/lib/ai/draft";
import { getApp } from "@/lib/db/client";
import { loadDrafts, loadSituations } from "@/lib/read/queries";

export const dynamic = "force-dynamic";

const LANGUAGE_LABEL: Record<Language, string> = {
  en: "English",
  hi: "Hindi",
  hinglish: "Hinglish",
};

export default async function CommunicationsPage({
  searchParams,
}: {
  searchParams: Promise<{ situation?: string; drafted?: string }>;
}) {
  const params = await searchParams;
  const app = getApp();
  const situations = loadSituations(app);
  const selected = situations.find((item) => item.id === params.situation) ?? situations[0];
  const stored = selected ? loadDrafts(app, selected) : [];
  const templates = selected ? templateDrafts(selected.facts) : [];
  const drafts = (["en", "hi", "hinglish"] as const).map((language) => {
    const saved = stored.find((draft) => draft.language === language);
    const fallback = templates.find((draft) => draft.language === language);
    return {
      language,
      body: saved?.body ?? fallback?.body ?? "",
      source: saved?.source ?? fallback?.source ?? "template",
    };
  });
  return (
    <div className="grid gap-6">
      <div>
        <h2 className="font-serif text-3xl">Tenant messages</h2>
        <p className="mt-1 max-w-2xl text-sm text-muted">
          Amounts are filled from the ledger after the draft returns. If the model writes a number that is not on the charge, the template is kept.
          {!bedrockConfigured() ? " BEDROCK_API_KEY is not set, so the copy below is the code template." : ""}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {situations.map((situation) => (
          <a
            key={situation.id}
            href={`/communications?situation=${situation.id}`}
            className={`rounded-full px-3 py-1.5 text-sm font-semibold ${
              situation.id === selected?.id ? "bg-ink text-paper" : "border border-line bg-card"
            }`}
          >
            {situation.title}
            <span className="ml-2 font-normal opacity-70">{situation.detail}</span>
          </a>
        ))}
      </div>
      {selected ? (
        <form action={draftAction}>
          <input type="hidden" name="situationId" value={selected.id} />
          <PendingButton label="Rewrite with Bedrock" pendingLabel="Drafting" variant="ghost" />
        </form>
      ) : null}
      <div className="grid gap-3 lg:grid-cols-3">
        {drafts.map((draft) => (
          <article key={draft.language} className="rounded-3xl border border-line bg-card p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-semibold">{LANGUAGE_LABEL[draft.language]}</h3>
              <span className="text-xs font-semibold tracking-wide text-muted uppercase">
                {draft.source === "llm" ? "Bedrock" : "Template"}
              </span>
            </div>
            <p className={`mt-3 text-sm leading-6 ${draft.language === "hi" ? "font-devanagari" : ""}`}>{draft.body}</p>
          </article>
        ))}
      </div>
    </div>
  );
}
