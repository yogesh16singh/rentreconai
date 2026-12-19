import { resetApp } from "@/lib/db/client";
import { portfolioTotals } from "@/lib/db/seed";

const app = resetApp();
const totals = portfolioTotals(app);
console.log(
  `Seeded ${totals.expectedPaise / 100} expected, ${totals.reconciledPaise / 100} reconciled, ${totals.unmatched} unmatched, ${totals.duplicates} duplicates.`,
);
