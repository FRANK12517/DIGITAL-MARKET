import {NextResponse} from "next/server";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
export const runtime="nodejs";
export async function PATCH(request:Request,{params}:{params:Promise<{productId:string}>}){
 try{
  const {productId}=await params;const supabase=await createSupabaseServerClient();const {data:{user}}=await supabase.auth.getUser();if(!user)return NextResponse.json({error:"Authentication required."},{status:401});
  const body=await request.json();const name=typeof body.name==="string"?body.name.trim():"";const description=typeof body.description==="string"?body.description.trim():"";const category=typeof body.category==="string"?body.category.trim():"";const price=Number(body.priceGhs);const stock=Number(body.stockQuantity);
  if(name.length<2||name.length>160||description.length>5000||category.length>80||!Number.isFinite(price)||price<0||!Number.isSafeInteger(Math.round(price*100))||!Number.isSafeInteger(stock)||stock<0)return NextResponse.json({error:"Check product name, description, category, price and stock values."},{status:400});
  const admin=createSupabaseAdminClient();const {data:product,error:lookupError}=await admin.from("products").select("id,status").eq("id",productId).eq("trader_id",user.id).single();
  if(lookupError||!product)return NextResponse.json({error:"Product not found."},{status:404});
  if(!["draft","unpublished","rejected","pending_payment"].includes(product.status))return NextResponse.json({error:"Product details cannot be changed in its current state."},{status:409});
  const {data,error}=await admin.from("products").update({name,description:description||null,category:category||null,price_minor:Math.round(price*100),stock_quantity:stock,updated_at:new Date().toISOString()}).eq("id",productId).eq("trader_id",user.id).select("id,name").single();
  if(error)throw error;return NextResponse.json({product:data});
 }catch(error){console.error("Product update failed",error);return NextResponse.json({error:"Product details could not be saved."},{status:500});}
}
