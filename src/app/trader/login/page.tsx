"use client";
import { FormEvent,useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
export default function TraderLoginPage() {
 const router=useRouter(); const [email,setEmail]=useState(""); const [password,setPassword]=useState(""); const [error,setError]=useState(""); const [busy,setBusy]=useState(false);
 async function submit(e:FormEvent<HTMLFormElement>) {
  e.preventDefault();setBusy(true);setError("");
  try {
   const supabase=createSupabaseBrowserClient();
   const {data,error}=await supabase.auth.signInWithPassword({email:email.trim().toLowerCase(),password});
   if(error||!data.user) throw new Error("Incorrect credentials or email address not confirmed.");
   const {data:profile,error:profileError}=await supabase.from("profiles").select("role").eq("id",data.user.id).single();
   if(profileError||profile?.role!=="trader"){await supabase.auth.signOut();throw new Error("This account does not have trader access.");}
   router.replace("/trader");router.refresh();
  }catch(cause){setError(cause instanceof Error?cause.message:"Sign-in failed.");}finally{setBusy(false);}
 }
 return <main className="auth-shell"><form className="auth-card" onSubmit={submit}>
  <p className="eyebrow">DIGITAL MARKET · TRADER PORTAL</p><h1>Welcome back</h1>
  <label>Email address<input required type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)}/></label>
  <label>Password<input required type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)}/></label>
  {error&&<p className="notice error" role="alert">{error}</p>}
  <button className="primary-button" disabled={busy}>{busy?"Signing in…":"Sign in"}</button>
  <p className="muted center">New trader? <Link href="/signup">Create an account</Link></p>
 </form></main>;
}
