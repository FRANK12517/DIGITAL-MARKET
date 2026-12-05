import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

const settingsSchema = z.object({
  subscription_price_usd_cents: z.number().int().min(1).max(100_000_000).optional(),
  usd_to_ghs_rate: z.number().finite().positive().max(1_000_000).optional(),
  product_publish_fee_mode: z.enum(["free", "per_product"]).optional(),
  product_publish_fee_minor: z.number().int().min(0).max(9_000_000_000_000).optional(),
  product_publish_fee_currency: z.literal("GHS").optional(),
  require_product_moderation: z.boolean().optional()
}).strict().refine(value => Object.keys(value).length > 0, {
  message: "At least one setting must be supplied."
});

async function requireSuperAdmin() {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return { response: NextResponse.json({ error: "Authentication required." }, { status: 401 }) };

  const { data: profile, error: profileError } = await supabase
    .from("profiles").select("id,role").eq("id", user.id).single();
  if (profileError || profile?.role !== "super_admin") {
    return { response: NextResponse.json({ error: "Super Admin access required." }, { status: 403 }) };
  }
  return { user };
}

export async function GET() {
  const access = await requireSuperAdmin();
  if ("response" in access) return access.response;

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.from("marketplace_billing_settings")
    .select("subscription_price_usd_cents,usd_to_ghs_rate,rate_updated_at,product_publish_fee_mode,product_publish_fee_minor,product_publish_fee_currency,require_product_moderation,updated_at,updated_by")
    .eq("id", true).single();

  if (error || !data) {
    console.error("Super Admin settings read failed", error);
    return NextResponse.json({ error: "Marketplace settings are not available." }, { status: 500 });
  }
  return NextResponse.json({ settings: data });
}

export async function PATCH(request: Request) {
  const access = await requireSuperAdmin();
  if ("response" in access) return access.response;

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid settings.", details: parsed.error.flatten() }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  const { data: before, error: readError } = await admin.from("marketplace_billing_settings")
    .select("*").eq("id", true).single();
  if (readError || !before) {
    return NextResponse.json({ error: "Marketplace settings are not initialized." }, { status: 500 });
  }

  const patch = { ...parsed.data, updated_at: new Date().toISOString(), updated_by: access.user.id };
  if (parsed.data.usd_to_ghs_rate !== undefined) {
    Object.assign(patch, { rate_updated_at: patch.updated_at, rate_updated_by: access.user.id });
  }

  const resultingMode = parsed.data.product_publish_fee_mode ?? before.product_publish_fee_mode;
  const resultingFee = parsed.data.product_publish_fee_minor ?? before.product_publish_fee_minor;
  if (resultingMode === "free" && resultingFee !== 0) {
    return NextResponse.json({ error: "A free publishing model must have a zero fee." }, { status: 400 });
  }
  if (resultingMode === "per_product" && resultingFee <= 0) {
    return NextResponse.json({ error: "A per-product publishing fee must be greater than zero." }, { status: 400 });
  }

  const { data: updated, error: updateError } = await admin.from("marketplace_billing_settings")
    .update(patch).eq("id", true)
    .select("subscription_price_usd_cents,usd_to_ghs_rate,rate_updated_at,product_publish_fee_mode,product_publish_fee_minor,product_publish_fee_currency,require_product_moderation,updated_at,updated_by")
    .single();
  if (updateError || !updated) {
    console.error("Super Admin settings update failed", updateError);
    return NextResponse.json({ error: "Settings could not be saved." }, { status: 500 });
  }

  const { error: auditError } = await admin.from("admin_audit_logs").insert({
    actor_id: access.user.id,
    action: "marketplace.settings.updated",
    target_type: "marketplace_billing_settings",
    target_id: "singleton",
    before_data: before,
    after_data: updated,
    request_id: request.headers.get("x-request-id"),
    user_agent: request.headers.get("user-agent")
  });
  if (auditError) {
    console.error("Critical: settings saved but audit record failed", auditError);
    return NextResponse.json({ error: "Settings were saved but the audit record failed. Contact support before making further changes." }, { status: 500 });
  }

  return NextResponse.json({ settings: updated });
}
