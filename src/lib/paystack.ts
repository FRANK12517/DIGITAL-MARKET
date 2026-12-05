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
export function verifyPaystackWebhookSignature(rawBody: string, signature: string | null) {
  const secret = process.env.PAYSTACK_WEBHOOK_SECRET || getSecretKey();
  if (!signature || !/^[a-f0-9]{128}$/i.test(signature)) return false;
  const expected = createHmac("sha512", secret).update(rawBody, "utf8").digest();
  const received = Buffer.from(signature, "hex");
  return received.length === expected.length && timingSafeEqual(received, expected);
}
