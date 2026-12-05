import { redirect } from "next/navigation";
import Link from "next/link";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export default async function AdminAuditPage() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/admin/login?next=/admin/audit");
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (profile?.role !== "super_admin") redirect("/");

  const admin = createSupabaseAdminClient();
  const { data: events, error } = await admin.from("admin_audit_logs")
    .select("id,actor_id,action,target_type,target_id,before_data,after_data,created_at")
    .order("created_at", { ascending: false }).limit(100);

  return (
    <main style={{ maxWidth: 1100, margin: "0 auto", padding: "40px 24px" }}>
      <header style={{ display: "flex", justifyContent: "space-between", gap: 20, flexWrap: "wrap" }}>
        <div><p style={{ color: "#64748b", marginBottom: 6 }}>DIGITAL MARKET / ADMINISTRATION</p><h1 style={{ fontSize: 32, margin: 0 }}>Administrative audit history</h1></div>
        <nav style={{ display: "flex", gap: 16 }}><a href="/admin/settings">Settings</a><Link href="/">Marketplace</Link></nav>
      </header>
      <p style={{ color: "#64748b" }}>Latest 100 administrative events. Configuration changes include before-and-after snapshots.</p>
      {error ? <p role="alert">Audit history could not be loaded.</p> : !events?.length ? <p>No administrative events have been recorded.</p> : (
        <div style={{ overflowX: "auto", background: "white", border: "1px solid #e5e7eb", borderRadius: 12 }}>
          <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
            <thead><tr>{["Date","Actor","Action","Target","Details"].map(item => <th key={item} style={th}>{item}</th>)}</tr></thead>
            <tbody>{events.map(event => <tr key={event.id}>
              <td style={td}>{new Date(event.created_at).toLocaleString()}</td>
              <td style={td}><code>{event.actor_id}</code></td>
              <td style={td}>{event.action}</td>
              <td style={td}>{event.target_type} / {event.target_id ?? "—"}</td>
              <td style={td}><details><summary>View change</summary><pre style={{ whiteSpace: "pre-wrap", maxWidth: 420 }}>{JSON.stringify({ before: event.before_data, after: event.after_data }, null, 2)}</pre></details></td>
            </tr>)}</tbody>
          </table>
        </div>
      )}
    </main>
  );
}

const th: React.CSSProperties = { padding: 14, borderBottom: "1px solid #e5e7eb", fontSize: 13 };
const td: React.CSSProperties = { padding: 14, borderBottom: "1px solid #e5e7eb", verticalAlign: "top", fontSize: 13 };
