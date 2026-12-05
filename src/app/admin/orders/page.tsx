import {redirect} from "next/navigation";
import Link from "next/link";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
export const dynamic="force-dynamic";
export default async function AdminOrdersPage(){
 const supabase=await createSupabaseServerClient();const {data:{user}}=await supabase.auth.getUser();if(!user)redirect("/admin/login?next=/admin/orders");
 const {data:profile}=await supabase.from("profiles").select("role").eq("id",user.id).single();if(profile?.role!=="super_admin")redirect("/");
 const admin=createSupabaseAdminClient();
 const {data:orders,error}=await admin.from("orders").select("id,order_number,customer_name,customer_email,customer_phone,currency,total_minor,payment_status,fulfilment_status,created_at,order_items(product_name_snapshot,shop_name_snapshot,quantity,line_total_minor,fulfilment_status)").order("created_at",{ascending:false}).limit(200);
 if(error)throw new Error("Marketplace orders could not be loaded.");
 return <main className="dashboard-shell"><header className="dashboard-header"><div><p className="eyebrow">SUPER ADMINISTRATION</p><h1>Marketplace orders</h1><p className="muted">Marketplace-wide order oversight. Fulfilment remains assigned to each trader.</p></div><Link href="/admin/settings">Admin settings</Link></header>
 {!orders?.length?<section className="panel">No customer orders have been placed.</section>:orders.map(order=><section className="panel" key={order.id}><div className="dashboard-header"><div><h2>{order.order_number}</h2><p>{new Date(order.created_at).toLocaleString()}</p></div><strong>{order.payment_status} · {order.fulfilment_status}</strong></div><p>{order.customer_name} · {order.customer_email} · {order.customer_phone}</p><h3>{order.currency} {(Number(order.total_minor)/100).toFixed(2)}</h3>{(order.order_items??[]).map((item:{product_name_snapshot:string;shop_name_snapshot:string;quantity:number;line_total_minor:number;fulfilment_status:string},i:number)=><p key={i}>{item.product_name_snapshot} · {item.shop_name_snapshot} · Qty {item.quantity} · {item.fulfilment_status}</p>)}</section>)}
 </main>;
}
