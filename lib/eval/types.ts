import type { InvestigationFixture } from "@/lib/ai/investigate";

export type EvalTenant = {
  id: string;
  name: string;
  unit: string;
  rent: number;
  ref?: string | null;
  dueDay?: number;
  lateFee?: number;
  leaseRent?: number;
  injection?: boolean;
};

export type EvalTxn = {
  utr: string;
  amount: number;
  narration: string;
  payer?: string;
  date?: string;
  source?: "upi" | "razorpay" | "bank";
};

export type EvalCase = {
  id: string;
  title: string;
  group: string;
  tenants: EvalTenant[];
  transactions?: EvalTxn[];
  action: "import" | "investigate" | "confirm_twice" | "screenshot" | "extract_lease";
  fixture?: InvestigationFixture;
  expectedTools?: string[];
  truthTenantId?: string | null;
  expect: {
    ledgerCount: number;
    ledgerAmounts?: Record<string, number>;
    outstanding?: Record<string, number>;
    duplicateEvents?: number;
    decisionStatus?: string;
    decisionTenantId?: string | null;
    rejected?: boolean;
    mismatchTenantId?: string;
    chargeExpected?: Record<string, number>;
  };
};

export type CaseResult = {
  id: string;
  title: string;
  group: string;
  passed: boolean;
  error: string | null;
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
  predictedTenantId: string | null;
  truthTenantId: string | null | undefined;
  humanReview: boolean;
  usedLlm: boolean;
  toolOk: boolean | null;
  incorrectFinancialUpdate: boolean;
};

export type Metrics = {
  cases: number;
  passed: number;
  precision: number | null;
  recall: number | null;
  incorrectFinancialUpdates: number;
  duplicatePreventionRate: number | null;
  humanReviewRate: number;
  toolAccuracy: number | null;
  averageLatencyMs: number;
  p95LatencyMs: number;
  estimatedCostUsd: number;
  costPerTransactionUsd: number;
  percentWithoutLlm: number;
};
