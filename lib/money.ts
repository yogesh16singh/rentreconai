export const PERIOD = "2026-12";

export function rupeesToPaise(rupees: number): number {
  if (!Number.isFinite(rupees)) {
    throw new Error("Amount is not a finite number.");
  }
  return Math.round(rupees * 100);
}

export function formatInr(paise: number): string {
  const rupees = Math.round(paise / 100);
  const sign = rupees < 0 ? "-" : "";
  return `${sign}₹${groupIndian(String(Math.abs(rupees)))}`;
}

function groupIndian(digits: string): string {
  if (digits.length <= 3) return digits;
  const head = digits.slice(0, -3);
  const tail = digits.slice(-3);
  return `${head.replace(/\B(?=(\d{2})+(?!\d))/g, ",")},${tail}`;
}

export function formatRupees(rupees: number): string {
  return formatInr(rupeesToPaise(rupees));
}
