import {createHash} from "node:crypto";
import {NextResponse} from "next/server";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
export const runtime="nodejs";
export async function GET(request:Request){
 const url=new URL(request.url);const token=url.searchParams.get("access")??"";const reference=url.searchParams.get("reference")??"";
 if(!/^[a-f0-9]{64}$/.test(token)||!/^dm_order_[a-f0-9]{32}$/.test(reference))
  return NextResponse.json({error:"A valid order access token and reference are required."},{status:400});
 const hash=createHash("sha256").update(token).digest("hex");const admin=createSupabaseAdminClient();
 const {data:payment,error}=await admin.from("payment_transactions")
  .select("order_id,status,provider_reference").eq("provider_reference",reference)
  .eq("purpose","customer_order").single();
 if(error||!payment?.order_id)return NextResponse.json({error:"Order not found."},{status:404});
 const {data:order,error:orderError}=await admin.from("orders")
  .select("id,order_number,customer_name,customer_email,currency,subtotal_minor,delivery_minor,total_minor,payment_status,fulfilment_status,created_at,reservation_expires_at,guest_access_token_hash")
  .eq("id",payment.order_id).eq("guest_access_token_hash",hash).single();
 if(orderError||!order)return NextResponse.json({error:"Order not found."},{status:404});
 const {data:items}=await admin.from("order_items")
  .select("product_name_snapshot,shop_name_snapshot,quantity,unit_price_minor,line_total_minor,fulfilment_status")
  .eq("order_id",order.id);
 return NextResponse.json({order:{...order,guest_access_token_hash:undefined},items:items??[]});
}
