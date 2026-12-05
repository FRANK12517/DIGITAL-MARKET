"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function AdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (signInError || !data.user) throw new Error("Email or password is incorrect.");
      const { data: profile, error: profileError } = await supabase
        .from("profiles").select("role").eq("id", data.user.id).single();
      if (profileError || profile?.role !== "super_admin") {
        await supabase.auth.signOut();
        throw new Error("This account is not authorized for Super Admin access.");
      }
      router.replace("/admin");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Sign-in failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24, background: "#f8fafc" }}>
      <form onSubmit={submit} style={{ width: "100%", maxWidth: 440, background: "white", border: "1px solid #e2e8f0", borderRadius: 16, padding: 32, display: "grid", gap: 18 }}>
        <div><p style={{ color: "#64748b", fontSize: 12, letterSpacing: 1.5 }}>DIGITAL MARKET</p><h1 style={{ margin: 0, fontSize: 28 }}>Super Admin sign in</h1><p style={{ color: "#64748b", lineHeight: 1.5 }}>Access is restricted to provisioned Super Admin accounts.</p></div>
        <label style={label}>Email address<input style={input} type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} required /></label>
        <label style={label}>Password<input style={input} type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required /></label>
        {error && <p role="alert" style={{ color: "#b91c1c", margin: 0 }}>{error}</p>}
        <button disabled={busy} style={button}>{busy ? "Signing in…" : "Sign in securely"}</button>
        <Link href="/" style={{ textAlign: "center", color: "#14532d" }}>Return to marketplace</Link>
      </form>
    </main>
  );
}

const label: React.CSSProperties = { display: "grid", gap: 8, fontWeight: 600 };
const input: React.CSSProperties = { padding: 12, border: "1px solid #cbd5e1", borderRadius: 8, color: "#172033" };
const button: React.CSSProperties = { padding: 13, border: 0, borderRadius: 8, background: "#14532d", color: "white", fontWeight: 700, cursor: "pointer" };
