import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { initializePaystackTransaction } from "@/lib/paystack";
import { usdCentsToGhsPesewas } from "@/lib/subscription-billing";

export const runtime = "nodejs";

export async function POST() {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user?.email) {
      return NextResponse.json({ error: "Authentication is required." }, { status: 401 });
    }

    const admin = createSupabaseAdminClient();
    const [{ data: profile, error: profileError }, { data: subscription, error: subscriptionError }, { data: settings, error: settingsError }] = await Promise.all([
      admin.from("profiles").select("id,email,role").eq("id", user.id).single(),
      admin.from("subscriptions").select("status,trial_ends_at,current_period_ends_at").eq("trader_id", user.id).single(),
      admin.from("marketplace_billing_settings").select("subscription_price_usd_cents,usd_to_ghs_rate,rate_updated_at").eq("id", true).single()
    ]);

    if (profileError || !profile || profile.role !== "trader") {
      return NextResponse.json({ error: "A valid trader profile is required." }, { status: 403 });
    }
    if (subscriptionError || !subscription) {
      return NextResponse.json({ error: "Trader subscription could not be found." }, { status: 404 });
    }
    if (settingsError || !settings || !settings.usd_to_ghs_rate) {
      return NextResponse.json({ error: "The Super Admin must configure the USD/GHS exchange rate before checkout." }, { status: 503 });
    }

    const now = Date.now();
    const trialActive = subscription.status === "trialing" && Date.parse(subscription.trial_ends_at) > now;
    const paidActive = subscription.status === "active" && subscription.current_period_ends_at && Date.parse(subscription.current_period_ends_at) > now;
    if (trialActive || paidActive) {
      return NextResponse.json({ error: "Your selling access is already active. Renewal is not yet due." }, { status: 409 });
    }

    const usdCents = Number(settings.subscription_price_usd_cents);
    const rate = Number(settings.usd_to_ghs_rate);
    const ghsPesewas = usdCentsToGhsPesewas(usdCents, rate);
    const reference = `dm_sub_${user.id.replaceAll("-", "").slice(0, 12)}_${randomUUID().replaceAll("-", "")}`;
    const appUrl = process.env.NEXT_PUBLIC_APP_URL;
    if (!appUrl) throw new Error("NEXT_PUBLIC_APP_URL is not configured.");

    const { data: payment, error: insertError } = await admin.from("payment_transactions").insert({
      trader_id: user.id,
      customer_email: user.email,
      purpose: "subscription",
      status: "initialized",
      provider: "paystack",
      provider_reference: reference,
      amount_minor: ghsPesewas,
      currency: "GHS",
      expected_amount_minor: ghsPesewas,
      expected_currency: "GHS",
      base_amount_usd_cents: usdCents,
      fx_rate: rate,
      fx_rate_timestamp: settings.rate_updated_at
    }).select("id").single();

    if (insertError || !payment) {
      throw new Error("Could not create the subscription payment record.");
    }

    try {
      const initialized = await initializePaystackTransaction({
        email: user.email,
        amount: ghsPesewas,
        currency: "GHS",
        reference,
        callback_url: `${appUrl.replace(/\/$/, "")}/trader/subscription/return`,
        channels: ["card", "mobile_money"],
        metadata: {
          purpose: "subscription",
          trader_id: user.id,
          payment_transaction_id: payment.id,
          base_amount_usd_cents: usdCents,
          usd_to_ghs_rate: rate,
          fx_rate_timestamp: settings.rate_updated_at
        }
      });
      if (initialized.reference !== reference || !initialized.authorization_url || !initialized.access_code) {
        throw new Error("Paystack returned an incomplete or mismatched checkout response.");
      }
      const { error: checkoutUpdateError } = await admin.from("payment_transactions").update({
        status: "pending",
        paystack_access_code: initialized.access_code,
        authorization_url: initialized.authorization_url,
        updated_at: new Date().toISOString()
      }).eq("id", payment.id);
      if (checkoutUpdateError) {
        throw new Error("Paystack initialized checkout but its details could not be saved. Contact support before retrying.");
      }
      return NextResponse.json({
        authorizationUrl: initialized.authorization_url,
        reference,
        baseAmountUsdCents: usdCents,
        chargeAmountGhsPesewas: ghsPesewas,
        exchangeRate: rate,
        exchangeRateTimestamp: settings.rate_updated_at
      });
    } catch (error) {
      await admin.from("payment_transactions").update({ status: "failed", updated_at: new Date().toISOString() }).eq("id", payment.id);
      throw error;
    }
  } catch (error) {
    console.error("Subscription checkout initialization failed", error);
    return NextResponse.json({ error: "Subscription checkout could not be initialized." }, { status: 500 });
  }
}
