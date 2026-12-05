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

  const eventId = `${event.event}:${event.data.id ?? event.data.reference}`;
  const admin = createSupabaseAdminClient();
  const { data: insertedEvent, error: eventInsertError } = await admin
    .from("paystack_webhook_events")
    .insert({
      event_id: eventId,
      event_type: event.event,
      provider_reference: event.data.reference,
      payload: event
    })
    .select("id")
    .single();

  if (eventInsertError?.code === "23505") {
    return NextResponse.json({ received: true, duplicate: true });
  }
  if (eventInsertError || !insertedEvent) {
    console.error("Could not persist Paystack webhook event", eventInsertError);
    return NextResponse.json({ error: "Webhook could not be recorded." }, { status: 500 });
  }

  try {
    if (event.event === "charge.success") {
      const reference = event.data.reference;
      const { data: payment, error: paymentError } = await admin
        .from("payment_transactions")
        .select("id,purpose,expected_amount_minor,expected_currency")
        .eq("provider_reference", reference)
        .single();
      if (paymentError || !payment) throw new Error("Payment reference is not recognized.");

      const verified = await verifyPaystackTransaction(reference);
      if (verified.status !== "success" || verified.reference !== reference) {
        throw new Error("Paystack API did not confirm a successful payment.");
      }
      if (Number(payment.expected_amount_minor) !== verified.amount || payment.expected_currency.trim() !== verified.currency) {
        throw new Error("Paystack verification amount/currency does not match the stored checkout.");
      }

      if (payment.purpose === "subscription") {
        const { error: renewalError } = await admin.rpc("apply_verified_subscription_payment", {
          payment_reference: reference,
          verified_amount_minor: verified.amount,
          verified_currency: verified.currency
        });
        if (renewalError) throw renewalError;
      } else {
        const { error: markError } = await admin.from("payment_transactions").update({
          status: "success", verified_at: new Date().toISOString(), updated_at: new Date().toISOString()
        }).eq("id", payment.id);
        if (markError) throw markError;
      }
    }

    await admin.from("paystack_webhook_events").update({
      processed_at: new Date().toISOString(),
      processing_error: null
    }).eq("id", insertedEvent.id);
    return NextResponse.json({ received: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown webhook processing error";
    await admin.from("paystack_webhook_events").update({ processing_error: message }).eq("id", insertedEvent.id);
    console.error("Paystack webhook processing failed", message);
    return NextResponse.json({ error: "Webhook processing failed; provider may retry." }, { status: 500 });
  }
}
