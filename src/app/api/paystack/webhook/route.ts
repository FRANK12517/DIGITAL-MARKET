import {NextResponse} from "next/server";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
import {verifyPaystackTransaction,verifyPaystackWebhookSignature} from "@/lib/paystack";
export const runtime="nodejs";
type PaystackEvent={event?:string;data?:{id?:number;reference?:string}};
export async function POST(request:Request){
 const rawBody=await request.text();if(!verifyPaystackWebhookSignature(rawBody,request.headers.get("paystack-signature"),request.headers.get("x-paystack-signature")))return NextResponse.json({error:"Invalid webhook signature."},{status:401});
 let event:PaystackEvent;try{event=JSON.parse(rawBody) as PaystackEvent;}catch{return NextResponse.json({error:"Invalid JSON payload."},{status:400});}
 if(!event.event||!event.data?.reference)return NextResponse.json({received:true,ignored:true});
 const reference=event.data.reference,eventId=`${event.event}:${event.data.id??reference}`,admin=createSupabaseAdminClient();
 const {data:eventRowId,error:claimError}=await admin.rpc("claim_paystack_webhook_event",{p_event_id:eventId,p_event_type:event.event,p_provider_reference:reference,p_payload:event});
 if(claimError)return NextResponse.json({error:"Webhook could not be recorded."},{status:500});if(!eventRowId)return NextResponse.json({received:true,duplicate:true});
 try{
  if(event.event==="charge.success"){
   const {data:payment,error}=await admin.from("payment_transactions").select("id,trader_id,purpose,product_id,expected_amount_minor,expected_currency,metadata").eq("provider_reference",reference).single();
   if(error||!payment)throw new Error("Payment reference is not recognized.");
   const verified=await verifyPaystackTransaction(reference);
   if(verified.status!=="success"||verified.reference!==reference||Number(payment.expected_amount_minor)!==verified.amount||payment.expected_currency.trim()!==verified.currency)throw new Error("Paystack verification did not match stored checkout details.");
   if(payment.purpose==="subscription"){
    if(!payment.trader_id||verified.metadata?.purpose!=="subscription"||verified.metadata?.trader_id!==payment.trader_id)throw new Error("Subscription payment metadata mismatch.");
    const {error:applyError}=await admin.rpc("apply_verified_subscription_payment",{payment_reference:reference,verified_amount_minor:verified.amount,verified_currency:verified.currency});if(applyError)throw applyError;
   }else if(payment.purpose==="product_publish"){
    const meta=verified.metadata??{};if(!payment.trader_id||!payment.product_id||meta.purpose!=="product_publish"||meta.trader_id!==payment.trader_id||meta.product_id!==payment.product_id)throw new Error("Product publishing payment metadata mismatch.");
    const {error:applyError}=await admin.rpc("apply_verified_product_publish_payment",{p_payment_reference:reference,p_verified_amount_minor:verified.amount,p_verified_currency:verified.currency,p_product_id:payment.product_id,p_trader_id:payment.trader_id});if(applyError)throw applyError;
   }else if(payment.purpose==="customer_order"){
    const meta=verified.metadata??{};
    if(meta.purpose!=="customer_order"||meta.order_id!==payment.metadata?.order_id)throw new Error("Customer order payment metadata mismatch.");
    const {error:applyError}=await admin.rpc("apply_verified_customer_order_payment",{p_payment_reference:reference,p_verified_amount_minor:verified.amount,p_verified_currency:verified.currency});
    if(applyError)throw applyError;
   }else{
    throw new Error("Unsupported payment purpose.");
   }
  }
  const {error:completeError}=await admin.rpc("complete_paystack_webhook_event",{p_event_id:eventRowId});if(completeError)throw completeError;
  return NextResponse.json({received:true});
 }catch(error){
  const message=error instanceof Error?error.message:"Unknown webhook processing error";
  const {error:failError}=await admin.rpc("fail_paystack_webhook_event",{p_event_id:eventRowId,p_error:message});if(failError)console.error("Could not release webhook lease",failError);
  console.error("Paystack webhook processing failed",message);return NextResponse.json({error:"Webhook processing failed; provider may retry."},{status:500});
 }
}
