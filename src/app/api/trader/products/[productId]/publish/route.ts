import {randomUUID} from "node:crypto";
import {NextResponse} from "next/server";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
import {initializePaystackTransaction} from "@/lib/paystack";
export const runtime="nodejs";
export async function POST(request:Request,{params}:{params:Promise<{productId:string}>}){
 try{
  const {productId}=await params;const supabase=await createSupabaseServerClient();const {data:{user}}=await supabase.auth.getUser();if(!user?.email)return NextResponse.json({error:"Authentication required."},{status:401});
  const admin=createSupabaseAdminClient();const [{data:product},{data:settings},{data:sub}]=await Promise.all([
   admin.from("products").select("id,trader_id,name,status,product_images(id)").eq("id",productId).single(),
   admin.from("marketplace_billing_settings").select("product_publish_fee_mode,product_publish_fee_minor,product_publish_fee_currency").eq("id",true).single(),
   admin.from("subscriptions").select("status,trial_ends_at,current_period_ends_at").eq("trader_id",user.id).single()
  ]);
  if(!product||product.trader_id!==user.id)return NextResponse.json({error:"Product not found."},{status:404});
  const now=Date.now(),active=(sub?.status==="trialing"&&Date.parse(sub.trial_ends_at)>now)||(sub?.status==="active"&&!!sub.current_period_ends_at&&Date.parse(sub.current_period_ends_at)>now);
  if(!active)return NextResponse.json({error:"Renew your trader subscription before publishing products."},{status:403});
  if(!product.product_images?.length)return NextResponse.json({error:"Upload at least one product image before publishing."},{status:400});
  if(!settings)return NextResponse.json({error:"Marketplace publishing settings are unavailable."},{status:503});
  if(settings.product_publish_fee_mode==="free"){
   const {data:status,error}=await admin.rpc("submit_product_for_publication",{p_product_id:productId,p_trader_id:user.id});
   if(error)throw error;return NextResponse.json({status});
  }
  if(!Number.isSafeInteger(Number(settings.product_publish_fee_minor))||Number(settings.product_publish_fee_minor)<=0)return NextResponse.json({error:"Publishing fee configuration is invalid."},{status:503});
  if(!["draft","unpublished","rejected","pending_payment"].includes(product.status))return NextResponse.json({error:"This product cannot be submitted for publishing in its current state."},{status:409});
  const fee=Number(settings.product_publish_fee_minor),currency=settings.product_publish_fee_currency.trim();
  const reference="dm_prod_"+randomUUID().replaceAll("-","");
  const appUrl=process.env.NEXT_PUBLIC_APP_URL;if(!appUrl)throw new Error("NEXT_PUBLIC_APP_URL is not configured.");
  const {data:payment,error:paymentError}=await admin.from("payment_transactions").insert({
   trader_id:user.id,customer_email:user.email,purpose:"product_publish",status:"initialized",provider:"paystack",provider_reference:reference,
   amount_minor:fee,currency,expected_amount_minor:fee,expected_currency:currency,product_id:productId,
   metadata:{purpose:"product_publish",product_id:productId,trader_id:user.id}
  }).select("id").single();
  if(paymentError||!payment)throw new Error("Could not create publishing payment record.");
  await admin.from("products").update({status:"pending_payment",updated_at:new Date().toISOString()}).eq("id",productId).eq("trader_id",user.id);
  try{
   const initialized=await initializePaystackTransaction({email:user.email,amount:fee,currency:currency as "GHS",reference,callback_url:`${appUrl.replace(/\/$/,"")}/trader/products/return`,channels:["card","mobile_money"],metadata:{purpose:"product_publish",product_id:productId,trader_id:user.id,payment_transaction_id:payment.id}});
   if(initialized.reference!==reference||!initialized.authorization_url)throw new Error("Paystack returned an invalid checkout response.");
   const {error:updateError}=await admin.from("payment_transactions").update({status:"pending",authorization_url:initialized.authorization_url,paystack_access_code:initialized.access_code}).eq("id",payment.id);
   if(updateError)throw new Error("Checkout was initialized but could not be saved. Contact support with reference "+reference+".");
   return NextResponse.json({authorizationUrl:initialized.authorization_url,reference,amountMinor:fee,currency});
  }catch(error){console.error("Product publishing checkout initialization failed",reference,error);return NextResponse.json({error:"Publishing checkout could not be initialized. Contact support if a payment attempt was opened."},{status:502});}
 }catch(error){console.error("Product publishing request failed",error);return NextResponse.json({error:"Product could not be submitted for publishing."},{status:500});}
}
