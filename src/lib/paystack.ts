import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

const PAYSTACK_API = "https://api.paystack.co";

function getSecretKey() {
  const key = process.env.PAYSTACK_SECRET_KEY;
  if (!key) throw new Error("PAYSTACK_SECRET_KEY is not configured.");
  return key;
}

export type PaystackInitializeInput = {
  email: string;
  amount: number;
  currency: "GHS" | "USD";
  reference: string;
  callback_url: string;
  channels?: string[];
  metadata: Record<string, unknown>;
};

export async function initializePaystackTransaction(input: PaystackInitializeInput) {
  if (!Number.isSafeInteger(input.amount) || input.amount <= 0) {
    throw new Error("Paystack amount must be a positive integer in the currency's minor unit.");
  }
  const response = await fetch(`${PAYSTACK_API}/transaction/initialize`, {
    method: "POST",
    headers: { Authorization: `Bearer ${getSecretKey()}`, "Content-Type": "application/json" },
    body: JSON.stringify(input),
    cache: "no-store"
  });
  const payload = await response.json();
  if (!response.ok || payload.status !== true) {
    throw new Error(payload.message || "Paystack could not initialize the transaction.");
  }
  return payload.data as { authorization_url: string; access_code: string; reference: string };
}

export async function verifyPaystackTransaction(reference: string) {
  const response = await fetch(`${PAYSTACK_API}/transaction/verify/${encodeURIComponent(reference)}`, {
    headers: { Authorization: `Bearer ${getSecretKey()}` },
    cache: "no-store"
  });
  const payload = await response.json();
  if (!response.ok || payload.status !== true) {
    throw new Error(payload.message || "Paystack transaction verification failed.");
  }
  return payload.data as {
    status: string; reference: string; amount: number; currency: string;
    metadata?: Record<string, unknown>; paid_at?: string; channel?: string;
  };
}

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
  const expected = createHmac("sha512", getSecretKey()).update(rawBody, "utf8").digest();
  const received = Buffer.from(legacySignature, "hex");
  return received.length === expected.length && timingSafeEqual(received, expected);
}
