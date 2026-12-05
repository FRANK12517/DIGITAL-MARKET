import { createHmac, timingSafeEqual } from "node:crypto";

/** Verify the signature against the exact raw webhook request body. */
export function verifyPaystackWebhookSignature(
  rawBody: string,
  signature: string | null,
  legacySignature: string | null = null,
  nowSeconds = Math.floor(Date.now() / 1000)
) {
  // Prefer Paystack's timestamped signing-secret format. If it is present but
  // invalid, never downgrade to the legacy secret-key signature.
  if (signature) {
    const parts = signature.split(",");
    let timestamp: string | null = null;
    const signatures: string[] = [];
    for (const part of parts) {
      const separator = part.indexOf("=");
      if (separator < 0) continue;
      const key = part.slice(0, separator).trim();
      const value = part.slice(separator + 1).trim();
      if (key === "t") {
        if (timestamp !== null || !/^[0-9]{1,12}$/.test(value)) return false;
        timestamp = value;
      } else if (key === "v1") {
        const colon = value.indexOf(":");
        if (colon < 1 || !value.slice(0, colon).startsWith("whk_")) return false;
        signatures.push(value.slice(colon + 1));
      }
    }
    if (!timestamp || signatures.length === 0) return false;
    if (Math.abs(nowSeconds - Number(timestamp)) > 300) return false;
    const secret = process.env.PAYSTACK_WEBHOOK_SECRET;
    if (!secret?.startsWith("whsec_")) return false;
    const expected = createHmac("sha512", secret).update(timestamp + "." + rawBody, "utf8").digest();
    return signatures.some((hex) => {
      if (!/^[a-f0-9]{128}$/.test(hex)) return false;
      const received = Buffer.from(hex, "hex");
      return received.length === expected.length && timingSafeEqual(received, expected);
    });
  }

  // Legacy X-Paystack-Signature: HMAC-SHA512(raw body, API secret key).
  if (!legacySignature || !/^[a-f0-9]{128}$/i.test(legacySignature)) return false;
  const apiSecret = process.env.PAYSTACK_SECRET_KEY;
  if (!apiSecret) return false;
  const expected = createHmac("sha512", apiSecret).update(rawBody, "utf8").digest();
  const received = Buffer.from(legacySignature, "hex");
  return received.length === expected.length && timingSafeEqual(received, expected);
}
