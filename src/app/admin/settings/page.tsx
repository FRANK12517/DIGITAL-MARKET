import { redirect } from "next/navigation";
import Link from "next/link";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import AdminSettingsForm from "./admin-settings-form";

export const dynamic = "force-dynamic";

export default async function AdminSettingsPage() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/admin/login?next=/admin/settings");
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (profile?.role !== "super_admin") redirect("/");

  return (
    <main style={{ maxWidth: 980, margin: "0 auto", padding: "40px 24px" }}>
      <header style={{ display: "flex", justifyContent: "space-between", gap: 20, alignItems: "center", flexWrap: "wrap" }}>
        <div><p style={{ color: "#64748b", marginBottom: 6 }}>DIGITAL MARKET / ADMINISTRATION</p><h1 style={{ fontSize: 32, margin: 0 }}>Marketplace settings</h1></div>
        <nav style={{ display: "flex", gap: 16 }}><a href="/admin">Dashboard</a><a href="/admin/audit">Audit history</a><a href="/admin/orders">Orders</a><Link href="/">View marketplace</Link></nav>
      </header>
      <p style={{ color: "#64748b", lineHeight: 1.6, margin: "18px 0 28px" }}>Configure trader billing, the Ghana cedi conversion rate, product publishing fees and moderation requirements.</p>
      <AdminSettingsForm />
    </main>
  );
}
