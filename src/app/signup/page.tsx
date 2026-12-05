"use client";
import { FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function SignupPage() {
 const router=useRouter(); const [name,setName]=useState(""); const [email,setEmail]=useState(""); const [password,setPassword]=useState("");
 const [error,setError]=useState(""); const [message,setMessage]=useState(""); const [busy,setBusy]=useState(false);
 async function submit(e:FormEvent<HTMLFormElement>) {
  e.preventDefault(); setBusy(true); setError(""); setMessage("");
  try {
   const supabase=createSupabaseBrowserClient();
   const {data,error}=await supabase.auth.signUp({email:email.trim().toLowerCase(),password,options:{data:{full_name:name.trim()},emailRedirectTo:window.location.origin+"/trader/onboarding"}});
   if(error) throw error;
   if(data.session) { router.replace("/trader/onboarding"); router.refresh(); }
   else setMessage("Account created. Check your email to confirm your address, then sign in. Your individual three-month trial starts from your registration timestamp.");
  } catch(cause) { setError(cause instanceof Error?cause.message:"Registration failed."); }
  finally { setBusy(false); }
 }
 return <main className="auth-shell"><form className="auth-card" onSubmit={submit}>
  <p className="eyebrow">DIGITAL MARKET · TRADER ACCOUNT</p><h1>Start selling online</h1>
  <p className="muted">Create your account and receive an individual three-month free trial.</p>
  <label>Full name<input required minLength={2} maxLength={100} autoComplete="name" value={name} onChange={e=>setName(e.target.value)}/></label>
  <label>Email address<input required type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)}/></label>
  <label>Password<input required type="password" minLength={10} autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)}/><small>At least 10 characters.</small></label>
  {error&&<p className="notice error" role="alert">{error}</p>}{message&&<p className="notice success" role="status">{message}</p>}
  <button className="primary-button" disabled={busy}>{busy?"Creating account…":"Create trader account"}</button>
  <p className="muted center">Already registered? <Link href="/trader/login">Sign in</Link></p>
 </form></main>;
}
