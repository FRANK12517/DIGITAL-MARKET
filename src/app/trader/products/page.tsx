import Link from "next/link";
import {redirect} from "next/navigation";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
export const dynamic="force-dynamic";
export default async function TraderProductsPage(){
 const supabase=await createSupabaseServerClient();const {data:{user}}=await supabase.auth.getUser();if(!user)redirect("/trader/login");
 const admin=createSupabaseAdminClient();const {data:rows,error}=await admin.from("products").select("id,name,price_minor,currency,status,stock_quantity,created_at").eq("trader_id",user.id).order("created_at",{ascending:false});
 return <main className="dashboard-shell"><header className="dashboard-header"><div><p className="eyebrow">TRADER PORTAL</p><h1>Product management</h1></div><nav><Link href="/trader">Dashboard</Link> · <Link className="primary-button" href="/trader/products/new">Add product</Link></nav></header>{error&&<p className="notice error">Products could not be loaded.</p>}<section className="panel"><div className="table-wrap"><table><thead><tr><th>Product</th><th>Price</th><th>Stock</th><th>Status</th><th>Action</th></tr></thead><tbody>{(rows??[]).map(p=><tr key={p.id}><td>{p.name}</td><td>{p.currency} {(Number(p.price_minor)/100).toFixed(2)}</td><td>{p.stock_quantity}</td><td>{p.status.replace("_"," ")}</td><td><Link href={`/trader/products/${p.id}`}>Manage</Link></td></tr>)}</tbody></table>{!rows?.length&&<p className="muted">No products yet. Add your first product.</p>}</div></section></main>;
}
