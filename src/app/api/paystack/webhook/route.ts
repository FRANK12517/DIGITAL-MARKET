import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { verifyPaystackTransaction, verifyPaystackWebhookSignature } from "@/lib/paystack";

export const runtime = "nodejs";

type PaystackEvent = {
  event?: string;
  data?: { id?: number; reference?: string };
};

export async function POST(request: Request) {
  const rawBody = await request.text();
  if (!verifyPaystackWebhookSignature(rawBody, request.headers.get("x-paystack-signature"))) {
    return NextResponse.json({ error: "Invalid webhook signature." }, { status: 401 });
  }

  let event: PaystackEvent;
  try {
    event = JSON.parse(rawBody) as PaystackEvent;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  if (!event.event || !event.data?.reference) {
    return NextResponse.json({ received: true, ignored: true });
  }

  const reference = event.data.reference;
  const eventId = `${event.event}:${event.data.id ?? reference}`;
  const admin = createSupabaseAdminClient();

  // The database function atomically claims new events and reclaims failed/stale
  // events. A five-minute lease prevents concurrent deliveries processing twice.
  const { data: eventRowId, error: claimError } = await admin.rpc("claim_paystack_webhook_event", {
    p_event_id: eventId,
    p_event_type: event.event,
    p_provider_reference: reference,
    p_payload: event
  });

  if (claimError) {
    console.error("Could not claim Paystack webhook event", claimError);
    return NextResponse.json({ error: "Webhook could not be recorded." }, { status: 500 });
  }
  if (!eventRowId) {
    return NextResponse.json({ received: true, duplicate: true });
  }

  try {
    if (event.event === "charge.success") {
      const { data: payment, error: paymentError } = await admin
        .from("payment_transactions")
        .select("id,trader_id,purpose,expected_amount_minor,expected_currency")
        .eq("provider_reference", reference)
        .single();
      if (paymentError || !payment) throw new Error("Payment reference is not recognized.");

      const verified = await verifyPaystackTransaction(reference);
      if (verified.status !== "success" || verified.reference !== reference) {
        throw new Error("Paystack API did not confirm a successful payment.");
      }
      if (
        Number(payment.expected_amount_minor) !== verified.amount ||
        payment.expected_currency.trim() !== verified.currency
      ) {
        throw new Error("Paystack verification amount/currency does not match the stored checkout.");
      }

      if (payment.purpose === "subscription") {
        if (!payment.trader_id || verified.metadata?.purpose !== "subscription" ||
            verified.metadata?.trader_id !== payment.trader_id) {
          throw new Error("Verified payment metadata does not match the subscription owner and purpose.");
        }
        const { error: renewalError } = await admin.rpc("apply_verified_subscription_payment", {
          payment_reference: reference,
          verified_amount_minor: verified.amount,
          verified_currency: verified.currency
        });
        if (renewalError) throw renewalError;
      } else {
        // Record the verified charge, but leave product publication and order
        // fulfilment to their own purpose-specific workflows.
        const verifiedAt = new Date().toISOString();
        const { error: paymentUpdateError } = await admin.from("payment_transactions").update({
          status: "success",
          verified_at: verifiedAt,
          updated_at: verifiedAt
        }).eq("id", payment.id);
        if (paymentUpdateError) throw paymentUpdateError;
      }
    }

    const { error: completeError } = await admin.rpc("complete_paystack_webhook_event", {
      p_event_id: eventRowId
    });
    if (completeError) throw completeError;

    return NextResponse.json({ received: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown webhook processing error";
    const { error: failError } = await admin.rpc("fail_paystack_webhook_event", {
      p_event_id: eventRowId,
      p_error: message
    });
    if (failError) console.error("Could not release Paystack webhook event lease", failError);
    console.error("Paystack webhook processing failed", message);
    return NextResponse.json({ error: "Webhook processing failed; provider may retry." }, { status: 500 });
  }
}
