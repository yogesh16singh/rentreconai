import { formatRupees } from "@/lib/money";

export const LANGUAGES = ["en", "hi", "hinglish"] as const;
export type Language = (typeof LANGUAGES)[number];
export type DraftKind = "confirmation" | "partial_reminder" | "unknown_sender";

export type DraftFacts = {
  kind: DraftKind;
  name: string;
  unit: string;
  paidRupees: number;
  outstandingRupees: number;
  payerName: string;
};

const TEMPLATES: Record<DraftKind, Record<Language, string>> = {
  confirmation: {
    en: "Hello {{name}}, we received {{paid}} for {{unit}} towards December 2026 rent. Outstanding balance: {{outstanding}}. This confirms a bank credit already on the ledger.",
    hi: "नमस्ते {{name}}, {{unit}} के दिसंबर 2026 के किराए के लिए {{paid}} प्राप्त हुए हैं। बकाया राशि {{outstanding}} है। यह संदेश बही में दर्ज क्रेडिट की पुष्टि है।",
    hinglish: "Hi {{name}}, {{unit}} ka December 2026 rent {{paid}} receive ho gaya hai. Outstanding balance {{outstanding}} hai. Ye ledger me already recorded credit ki confirmation hai.",
  },
  partial_reminder: {
    en: "Hello {{name}}, we received {{paid}} for {{unit}}. {{outstanding}} is still outstanding for December 2026. Please pay the balance with your rent reference.",
    hi: "नमस्ते {{name}}, {{unit}} के लिए {{paid}} प्राप्त हुए हैं। दिसंबर 2026 का बकाया {{outstanding}} अभी बाकी है। कृपया बकाया राशि अपने किराया संदर्भ के साथ भेजें।",
    hinglish: "Hi {{name}}, {{unit}} ke liye {{paid}} aa gaya hai. December 2026 ka {{outstanding}} abhi outstanding hai. Balance apne rent reference ke saath bhej dena.",
  },
  unknown_sender: {
    en: "We received {{paid}} from {{payer}}. It is not matched to {{name}} at {{unit}}. Reply with the UPI reference if this is your rent. The ledger has not been updated.",
    hi: "{{payer}} से {{paid}} प्राप्त हुए हैं। यह {{unit}} के {{name}} से अभी मेल नहीं खाता। यदि यह आपका किराया है तो UPI संदर्भ भेजें। बही नहीं बदली गई है।",
    hinglish: "{{payer}} se {{paid}} aaya hai. Ye {{unit}} ke {{name}} se match nahi hua. Agar ye aapka rent hai to UPI reference bhej dena. Ledger update nahi hua hai.",
  },
};

export function renderTemplate(kind: DraftKind, language: Language, facts: DraftFacts): string {
  return applyPlaceholders(TEMPLATES[kind][language], facts).body;
}

export function applyPlaceholders(body: string, facts: DraftFacts): { body: string; ok: boolean } {
  const replacements: Record<string, string> = {
    "{{name}}": facts.name,
    "{{unit}}": facts.unit,
    "{{paid}}": formatRupees(facts.paidRupees),
    "{{outstanding}}": formatRupees(facts.outstandingRupees),
    "{{payer}}": facts.payerName || "the sender",
  };
  let next = body;
  for (const [token, value] of Object.entries(replacements)) {
    next = next.replaceAll(token, value);
  }
  return { body: next, ok: !inventedNumber(next, facts) && !next.includes("{{") };
}

function inventedNumber(body: string, facts: DraftFacts): boolean {
  const allowed = new Set<string>([
    String(facts.paidRupees),
    String(facts.outstandingRupees),
    "2026",
    ...(facts.unit.match(/\d+/g) ?? []),
    ...(facts.payerName.match(/\d+/g) ?? []),
    ...(facts.name.match(/\d+/g) ?? []),
  ]);
  const numbers = body.replace(/[,₹]/g, "").match(/\d+/g) ?? [];
  return numbers.some((number) => !allowed.has(number));
}

export function templateDrafts(facts: DraftFacts) {
  return LANGUAGES.map((language) => ({
    language,
    body: renderTemplate(facts.kind, language, facts),
    source: "template" as const,
  }));
}
