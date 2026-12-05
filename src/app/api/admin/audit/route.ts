import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

export async function GET() {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const { data: profile, error: profileError } = await supabase.from("profiles")
    .select("role").eq("id", user.id).single();
  if (profileError || profile?.role !== "super_admin") {
    return NextResponse.json({ error: "Super Admin access required." }, { status: 403 });
  }

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.from("admin_audit_logs")
    .select("id,actor_id,action,target_type,target_id,before_data,after_data,created_at")
    .order("created_at", { ascending: false }).limit(100);
  if (error) {
    console.error("Admin audit log query failed", error);
    return NextResponse.json({ error: "Audit history is unavailable." }, { status: 500 });
  }
  return NextResponse.json({ events: data ?? [] });
}
