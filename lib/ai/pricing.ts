export const ESTIMATED_INPUT_USD_PER_MILLION = 1;
export const ESTIMATED_OUTPUT_USD_PER_MILLION = 5;

export function estimateUsd(inputTokens: number, outputTokens: number): number {
  return (
    (inputTokens / 1_000_000) * ESTIMATED_INPUT_USD_PER_MILLION +
    (outputTokens / 1_000_000) * ESTIMATED_OUTPUT_USD_PER_MILLION
  );
}
