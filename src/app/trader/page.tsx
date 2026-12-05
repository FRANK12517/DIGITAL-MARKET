import {redirect} from "next/navigation";
import Link from "next/link";
import {createSupabaseServerClient} from "@/lib/supabase/server";
export const dynamic="force-dynamic";
function date(value:string|null){return value?new Intl.DateTimeFormat("en-GH",{dateStyle:"medium",timeZone:"Africa/Accra"}).format(new Date(value)):"Not available";}
export default async function TraderDashboard(){
 const supabase=await createSupabaseServerClient();const {data:{user}}=await supabase.auth.getUser();if(!user)redirect("/trader/login");
 const {data:profile}=await supabase.from("profiles").select("role,full_name,email").eq("id",user.id).single();if(profile?.role!=="trader")redirect("/");
 const [{data:shop},{data:sub},{data:payments}]=await Promise.all([
  supabase.from("shops").select("name,slug,is_active").eq("trader_id",user.id).maybeSingle(),
  supabase.from("subscriptions").select("status,registered_at,trial_ends_at,current_period_ends_at,price_usd_cents").eq("trader_id",user.id).single(),
  supabase.from("payment_transactions").select("id,purpose,status,amount_minor,currency,created_at").eq("trader_id",user.id).order("created_at",{ascending:false}).limit(8)
 ]);
 if(!shop)redirect("/trader/onboarding");if(!sub)return <main className="dashboard-shell">Subscription record unavailable. Contact support.</main>;
 const trial=sub.status==="trialing"&&Date.parse(sub.trial_ends_at)>Date.now();
 const paid=sub.status==="active"&&!!sub.current_period_ends_at&&Date.parse(sub.current_period_ends_at)>Date.now();
 const end=trial?sub.trial_ends_at:sub.current_period_ends_at;
 const days=end?Math.max(0,Math.ceil((Date.parse(end)-Date.now())/86400000)):0;
 return <main className="dashboard-shell"><header className="dashboard-header"><div><p className="eyebrow">DIGITAL MARKET · TRADER PORTAL</p><h1>Welcome, {profile.full_name||profile.email}</h1></div><form action="/api/auth/signout" method="post"><button className="secondary-button">Sign out</button></form></header>
 <section className="dashboard-grid"><article className="panel"><p className="eyebrow">YOUR SHOP</p><h2>{shop.name}</h2><p className="muted">/shop/{shop.slug}</p><span className="pill">{shop.is_active?"Active":"Paused"}</span></article>
 <article className="panel"><p className="eyebrow">SELLING ACCESS</p><h2>{trial?"Free trial":paid?"Active":"Expired"}</h2><p>{trial||paid?days+" day(s) remaining":"Selling privileges are paused until renewal is verified."}</p><p className="muted">Access ends: {date(end)}</p>{!(trial||paid)&&<form action="/api/trader/subscription/checkout" method="post"><button className="primary-button">Renew subscription · US$20 / 3 months</button></form>}</article>
 <article className="panel"><p className="eyebrow">SUBSCRIPTION</p><h2>US$ {(sub.price_usd_cents/100).toFixed(2)}</h2><p className="muted">Per three-month period after your free trial.</p><p className="muted">Registered: {date(sub.registered_at)}</p></article></section>
 <section className="panel"><p className="eyebrow">PAYMENT HISTORY</p><h2>Recent transactions</h2>{!payments?.length?<p className="muted">No payments recorded yet.</p>:<div className="table-wrap"><table><thead><tr><th>Date</th><th>Purpose</th><th>Amount</th><th>Status</th></tr></thead><tbody>{payments.map(p=><tr key={p.id}><td>{date(p.created_at)}</td><td>{p.purpose}</td><td>{p.currency} {(Number(p.amount_minor)/100).toFixed(2)}</td><td>{p.status}</td></tr>)}</tbody></table></div>}</section>
 <p className="muted">Product management and publishing will be introduced in a subsequent phase. <Link href="/">Marketplace home</Link></p></main>;
}
