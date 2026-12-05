import Link from "next/link";
import {redirect} from "next/navigation";
import {createSupabaseServerClient} from "@/lib/supabase/server";
export const dynamic="force-dynamic";
export default async function TraderOrdersPage(){
 const supabase=await createSupabaseServerClient();const {data:{user}}=await supabase.auth.getUser();if(!user)redirect("/login");
 const {data:orders,error}=await supabase.from("orders").select("id,order_number,customer_name,customer_email,customer_phone,currency,total_minor,payment_status,fulfilment_status,created_at,order_items(id,product_name_snapshot,quantity,unit_price_minor,line_total_minor,fulfilment_status)").order("created_at",{ascending:false}).limit(100);
 if(error)throw new Error("Orders could not be loaded.");
 return <main className="dashboard-shell"><header className="dashboard-header"><div><p className="eyebrow">TRADER WORKSPACE</p><h1>Customer orders</h1><p className="muted">Only order lines belonging to your shop are shown.</p></div><Link href="/trader">Dashboard</Link></header>
 {!orders?.length?<section className="panel"><p>No customer orders yet.</p></section>:orders.map(order=><section className="panel" key={order.id}><div className="dashboard-header"><div><h2>{order.order_number}</h2><p className="muted">{new Date(order.created_at).toLocaleString()}</p></div><div><strong>{order.payment_status==="success"?"Paid":order.payment_status}</strong><p>{order.fulfilment_status}</p></div></div><p><strong>Customer:</strong> {order.customer_name}</p><p><strong>Email:</strong> {order.customer_email} · <strong>Phone:</strong> {order.customer_phone}</p>{(order.order_items??[]).map((item:any)=><div className="cart-line" key={item.id}><div><strong>{item.product_name_snapshot}</strong><p>Quantity: {item.quantity}</p></div><strong>{order.currency} {(Number(item.line_total_minor)/100).toFixed(2)}</strong></div>)}</section>)}
 </main>;
}
