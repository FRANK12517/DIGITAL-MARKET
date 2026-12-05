import {NextResponse} from "next/server";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
export const runtime="nodejs";
export async function GET(){
 const supabase=await createSupabaseServerClient();const {data:{user}}=await supabase.auth.getUser();if(!user)return NextResponse.json({error:"Authentication required."},{status:401});
 const admin=createSupabaseAdminClient();const {data,error}=await admin.from("products").select("id,name,slug,description,category,price_minor,currency,stock_quantity,status,created_at,product_images(id,storage_path,alt_text,sort_order)").eq("trader_id",user.id).order("created_at",{ascending:false});
 if(error)return NextResponse.json({error:"Products could not be loaded."},{status:500});return NextResponse.json({products:data??[]});
}
export async function POST(request:Request){
 try{
  const supabase=await createSupabaseServerClient();const {data:{user}}=await supabase.auth.getUser();if(!user)return NextResponse.json({error:"Authentication required."},{status:401});
  const body=await request.json();const name=typeof body.name==="string"?body.name.trim():"";const description=typeof body.description==="string"?body.description.trim():"";const category=typeof body.category==="string"?body.category.trim():"";const price=Number(body.priceGhs);const stock=Number(body.stockQuantity);
  if(name.length<2||name.length>160||description.length>5000||category.length>80||!Number.isFinite(price)||price<0||!Number.isSafeInteger(Math.round(price*100))||!Number.isSafeInteger(stock)||stock<0)return NextResponse.json({error:"Check product name, description, category, price and stock values."},{status:400});
  const admin=createSupabaseAdminClient();const [{data:profile},{data:shop},{data:sub}]=await Promise.all([
   admin.from("profiles").select("role").eq("id",user.id).single(),
   admin.from("shops").select("id").eq("trader_id",user.id).single(),
   admin.from("subscriptions").select("status,trial_ends_at,current_period_ends_at").eq("trader_id",user.id).single()
  ]);
  if(profile?.role!=="trader")return NextResponse.json({error:"Trader access required."},{status:403});
  if(!shop)return NextResponse.json({error:"Create your shop before adding products."},{status:409});
  const now=Date.now(),active=(sub?.status==="trialing"&&Date.parse(sub.trial_ends_at)>now)||(sub?.status==="active"&&!!sub.current_period_ends_at&&Date.parse(sub.current_period_ends_at)>now);
  if(!active)return NextResponse.json({error:"Your trader subscription has expired. Renew it before creating products for sale."},{status:403});
  const slug=name.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,70)+"-"+crypto.randomUUID().slice(0,8);
  const {data:product,error}=await admin.from("products").insert({trader_id:user.id,shop_id:shop.id,name,slug,description:description||null,category:category||null,price_minor:Math.round(price*100),currency:"GHS",stock_quantity:stock,status:"draft"}).select("id,name,slug,description,category,price_minor,currency,stock_quantity,status,created_at").single();
  if(error)throw error;return NextResponse.json({product},{status:201});
 }catch(error){console.error("Product creation failed",error);return NextResponse.json({error:"Product could not be created."},{status:500});}
}
