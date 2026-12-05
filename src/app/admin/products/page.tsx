import Link from "next/link";
import {redirect} from "next/navigation";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
export const dynamic="force-dynamic";
export default async function AdminProductsPage(){
 const supabase=await createSupabaseServerClient();const {data:{user}}=await supabase.auth.getUser();if(!user)redirect("/admin/login");
 const {data:profile}=await supabase.from("profiles").select("role").eq("id",user.id).single();if(profile?.role!=="super_admin")redirect("/");
 const admin=createSupabaseAdminClient();const {data:products}=await admin.from("products").select("id,name,category,status,created_at,shops(name,slug)").in("status",["pending_approval"]).order("created_at",{ascending:true});
 return <main className="dashboard-shell"><header className="dashboard-header"><div><p className="eyebrow">MARKETPLACE MODERATION</p><h1>Product approval queue</h1></div><Link href="/admin">Admin dashboard</Link></header><section className="panel"><div className="table-wrap"><table><thead><tr><th>Product</th><th>Shop</th><th>Category</th><th>Submitted</th><th>Review</th></tr></thead><tbody>{(products??[]).map(p=><tr key={p.id}><td>{p.name}</td><td>{(p.shops as {name:string}|null)?.name??"—"}</td><td>{p.category??"—"}</td><td>{new Date(p.created_at).toLocaleDateString("en-GH")}</td><td><form action="/api/admin/products/moderate" method="post"><input type="hidden" name="productId" value={p.id}/><button className="primary-button" name="decision" value="approve">Approve</button> <button className="secondary-button" name="decision" value="reject">Reject</button></form></td></tr>)}</tbody></table>{!products?.length&&<p className="muted">No products are awaiting approval.</p>}</div></section></main>;
}
