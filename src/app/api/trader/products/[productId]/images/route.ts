import {randomUUID} from "node:crypto";
import {NextResponse} from "next/server";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
export const runtime="nodejs";
const types:Record<string,string>={"image/jpeg":"jpg","image/png":"png","image/webp":"webp"};
export async function POST(request:Request,{params}:{params:Promise<{productId:string}>}){
 try{
  const {productId}=await params;const supabase=await createSupabaseServerClient();const {data:{user}}=await supabase.auth.getUser();if(!user)return NextResponse.json({error:"Authentication required."},{status:401});
  const form=await request.formData();const file=form.get("file");const alt=String(form.get("altText")??"").trim();
  if(!(file instanceof File)||!types[file.type]||file.size>5*1024*1024)return NextResponse.json({error:"Choose a JPEG, PNG or WebP image up to 5 MB."},{status:400});
  if(alt.length>250)return NextResponse.json({error:"Alternative text must be 250 characters or fewer."},{status:400});
  const admin=createSupabaseAdminClient();
  const {data:profile}=await admin.from("profiles").select("role").eq("id",user.id).single();
  if(profile?.role!=="trader")return NextResponse.json({error:"Trader access required."},{status:403});
  const {data:product}=await admin.from("products").select("id,trader_id,status").eq("id",productId).single();
  if(!product||product.trader_id!==user.id)return NextResponse.json({error:"Product not found."},{status:404});
  if(!["draft","unpublished","rejected"].includes(product.status))return NextResponse.json({error:"Images cannot be changed after publication submission."},{status:409});
  const {data:subscription}=await admin.from("subscriptions").select("status,trial_ends_at,current_period_ends_at").eq("trader_id",user.id).single();
  const now=Date.now();
  const active=subscription?.status==="trialing"?Date.parse(subscription.trial_ends_at)>now:
    subscription?.status==="active"&&!!subscription.current_period_ends_at&&Date.parse(subscription.current_period_ends_at)>now;
  if(!active)return NextResponse.json({error:"An active trader subscription is required."},{status:403});
  const path=`${user.id}/${productId}/${randomUUID()}.${types[file.type]}`;
  const {error:uploadError}=await admin.storage.from("product-images").upload(path,Buffer.from(await file.arrayBuffer()),{contentType:file.type,upsert:false});
  if(uploadError)throw uploadError;
  const {data:imageRow,error:rowError}=await admin.from("product_images").insert({product_id:productId,trader_id:user.id,storage_path:path,alt_text:alt||null}).select("id,storage_path,alt_text").single();
  if(rowError){await admin.storage.from("product-images").remove([path]);throw rowError;}
  return NextResponse.json({image:imageRow},{status:201});
 }catch(error){console.error("Product image upload failed",error);return NextResponse.json({error:"Image upload failed."},{status:500});}
}
