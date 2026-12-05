import {createHash,randomBytes,randomUUID} from "node:crypto";
import {NextResponse} from "next/server";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
import {initializePaystackTransaction} from "@/lib/paystack";
export const runtime="nodejs";

export async function POST(request:Request){
 try{
  const parsed:unknown=await request.json();
  if(!parsed||typeof parsed!=="object"||Array.isArray(parsed))return NextResponse.json({error:"Invalid checkout request."},{status:400});
  const body=parsed as Record<string,unknown>;
  const name=typeof body.customerName==="string"?body.customerName.trim():"";
  const email=typeof body.customerEmail==="string"?body.customerEmail.trim().toLowerCase():"";
  const phone=typeof body.customerPhone==="string"?body.customerPhone.trim():"";
  const items:unknown[]=Array.isArray(body.items)?body.items:[];
  const rawAddress=body.deliveryAddress&&typeof body.deliveryAddress==="object"&&!Array.isArray(body.deliveryAddress)?body.deliveryAddress as Record<string,unknown>:{};
  const address={address:typeof rawAddress.address==="string"?rawAddress.address.trim().slice(0,1000):""};
  if(name.length<2||name.length>160||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||phone.length<7||phone.length>30)
   return NextResponse.json({error:"Enter a valid name, email address and phone number."},{status:400});
  if(items.length<1||items.length>30)return NextResponse.json({error:"Your cart must contain between 1 and 30 products."},{status:400});
  const normalized=items.map((item:unknown)=>{const value=item&&typeof item==="object"&&!Array.isArray(item)?item as Record<string,unknown>:{};return {productId:typeof value.productId==="string"?value.productId:"",quantity:Number(value.quantity)};});
  if(normalized.some(item=>!/^[0-9a-f-]{36}$/i.test(item.productId)||!Number.isInteger(item.quantity)||item.quantity<1||item.quantity>99))
   return NextResponse.json({error:"One or more cart items are invalid."},{status:400});
  const token=randomBytes(32).toString("hex");
  const tokenHash=createHash("sha256").update(token).digest("hex");
  const reference="dm_order_"+randomUUID().replaceAll("-","");
  const admin=createSupabaseAdminClient();
  const {error:cleanupError}=await admin.rpc("expire_guest_order_reservations");
  if(cleanupError)console.error("Pre-checkout reservation cleanup failed",cleanupError);
  const {data:order,error}=await admin.rpc("create_guest_checkout",{
   p_reference:reference,p_customer_name:name,p_customer_email:email,p_customer_phone:phone,
   p_delivery_address:address,p_items:normalized,p_guest_token_hash:tokenHash
  });
  if(error){console.error("Guest order creation failed",error);return NextResponse.json({error:error.message.includes("stock")||error.message.includes("available")?error.message:"Checkout could not be created. Review your cart and try again."},{status:409});}
  const appUrl=process.env.NEXT_PUBLIC_APP_URL;
  if(!appUrl)throw new Error("NEXT_PUBLIC_APP_URL is not configured.");
  try{
   const initialized=await initializePaystackTransaction({
    email,amount:Number(order.amount_minor),currency:"GHS",reference,
    callback_url:`${appUrl.replace(/\/$/,"")}/checkout/complete?access=${encodeURIComponent(token)}`,
    channels:["card","mobile_money"],
    metadata:{purpose:"customer_order",order_id:order.order_id,order_number:order.order_number}
   });
   if(initialized.reference!==reference||!initialized.authorization_url)throw new Error("Paystack returned an invalid checkout response.");
   const {error:updateError}=await admin.from("payment_transactions").update({
    status:"pending",authorization_url:initialized.authorization_url,paystack_access_code:initialized.access_code
   }).eq("provider_reference",reference).eq("purpose","customer_order");
   if(updateError)throw updateError;
   return NextResponse.json({
    authorizationUrl:initialized.authorization_url,reference,orderNumber:order.order_number,
    amountMinor:order.amount_minor,currency:order.currency,accessToken:token
   });
  }catch(error){
   console.error("Guest checkout payment initialization failed",reference,error);
   await admin.from("orders").update({reservation_expires_at:new Date().toISOString()}).eq("id",order.order_id);
   await admin.rpc("expire_guest_order_reservations");
   return NextResponse.json({error:"Payment checkout could not be initialized. Your reserved stock has been released."},{status:502});
  }
 }catch(error){
  console.error("Guest checkout failed",error);
  return NextResponse.json({error:"Checkout is temporarily unavailable."},{status:500});
 }
}
