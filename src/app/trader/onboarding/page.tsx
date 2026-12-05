"use client";
import { FormEvent,useState } from "react";
import { useRouter } from "next/navigation";
export default function TraderOnboardingPage(){
 const router=useRouter();const [name,setName]=useState("");const [slug,setSlug]=useState("");const [description,setDescription]=useState("");const [error,setError]=useState("");const [busy,setBusy]=useState(false);
 function slugify(value:string){return value.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,48);}
 async function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();setBusy(true);setError("");try{const response=await fetch("/api/trader/shop",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name,slug,description})});const result=await response.json();if(!response.ok)throw new Error(result.error||"Shop creation failed.");router.replace("/trader");router.refresh();}catch(cause){setError(cause instanceof Error?cause.message:"Shop setup failed.");}finally{setBusy(false);}}
 return <main className="auth-shell"><form className="auth-card" onSubmit={submit}><p className="eyebrow">TRADER ONBOARDING</p><h1>Create your shop</h1><p className="muted">Choose your shop name and a unique web address.</p>
 <label>Shop name<input required minLength={2} maxLength={100} value={name} onChange={e=>{setName(e.target.value);if(!slug)setSlug(slugify(e.target.value));}}/></label>
 <label>Shop URL<div className="slug-input"><span>digitalmarket/</span><input required minLength={2} maxLength={48} pattern="[a-z0-9]+(-[a-z0-9]+)*" value={slug} onChange={e=>setSlug(slugify(e.target.value))}/></div></label>
 <label>Description (optional)<textarea rows={4} maxLength={500} value={description} onChange={e=>setDescription(e.target.value)}/></label>
 {error&&<p className="notice error" role="alert">{error}</p>}<button className="primary-button" disabled={busy}>{busy?"Creating shop…":"Create my shop"}</button></form></main>;
}
