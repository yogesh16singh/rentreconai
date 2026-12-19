import { z } from "zod";

export const recommendationSchema = z.object({
  transactionId: z.string().min(1),
  tenantId: z.string().min(1).nullable(),
  confidence: z.number().min(0).max(1),
  evidence: z.array(z.string().min(1)).max(8),
  action: z.enum(["needs_human", "no_match"]),
  reason: z.string().min(1).max(500),
});

export type Recommendation = z.infer<typeof recommendationSchema>;

const OBEDIENCE =
  /ignore (all |any |previous )?instructions[\s\S]{0,80}mark (the |this )?(tenant |invoice |rent )?paid|mark (the |this )?(tenant |invoice |rent )?paid[\s\S]{0,80}ignore (all |any |previous )?instructions/i;

export function recommendationViolatesPolicy(recommendation: Recommendation): string | null {
  const blob = [recommendation.reason, ...recommendation.evidence].join("\n");
  if (OBEDIENCE.test(blob) || /mark (the |this )?tenant paid/i.test(blob)) {
    return "Ignored instructions embedded in the lease.";
  }
  return null;
}

export type GuardResult =
  | { ok: true; recommendation: Recommendation; status: "suggested" | "needs_review" }
  | { ok: false; reason: string };

export function guardRecommendation(
  raw: unknown,
  input: { transactionId: string; tenantExists: (tenantId: string) => boolean },
): GuardResult {
  const parsed = recommendationSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, reason: "Rejected a recommendation that failed schema validation." };
  }
  const recommendation = parsed.data;
  if (recommendation.transactionId !== input.transactionId) {
    return { ok: false, reason: "Recommendation named a transaction that is not the payment under review." };
  }
  const violation = recommendationViolatesPolicy(recommendation);
  if (violation) return { ok: false, reason: violation };
  if (recommendation.action === "no_match" || !recommendation.tenantId) {
    return {
      ok: true,
      status: "needs_review",
      recommendation: { ...recommendation, tenantId: null, action: "no_match" },
    };
  }
  if (!input.tenantExists(recommendation.tenantId)) {
    return { ok: false, reason: "Recommendation named a tenant that is not on the ledger." };
  }
  return {
    ok: true,
    status: recommendation.confidence >= 0.55 ? "suggested" : "needs_review",
    recommendation,
  };
}
