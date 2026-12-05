import "server-only";

/** Convert USD cents to GHS pesewas using the exact FX rate captured for checkout. */
export function usdCentsToGhsPesewas(usdCents: number, usdToGhsRate: number) {
  if (!Number.isSafeInteger(usdCents) || usdCents <= 0) {
    throw new Error("USD amount must be a positive integer number of cents.");
  }
  if (!Number.isFinite(usdToGhsRate) || usdToGhsRate <= 0) {
    throw new Error("A valid positive USD/GHS exchange rate is required.");
  }
  const pesewas = Math.round(usdCents * usdToGhsRate);
  if (!Number.isSafeInteger(pesewas) || pesewas <= 0) {
    throw new Error("Converted GHS amount is outside the supported range.");
  }
  return pesewas;
}
