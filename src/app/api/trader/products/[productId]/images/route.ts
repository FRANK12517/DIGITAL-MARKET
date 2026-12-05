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
  const admin=createSupabaseAdminClient();const {data:product}=await admin.from("products").select("id,trader_id").eq("id",productId).single();
  if(!product||product.trader_id!==user.id)return NextResponse.json({error:"Product not found."},{status:404});
  const path=`${user.id}/${productId}/${randomUUID()}.${types[file.type]}`;
  const {error:uploadError}=await admin.storage.from("product-images").upload(path,Buffer.from(await file.arrayBuffer()),{contentType:file.type,upsert:false});
  if(uploadError)throw uploadError;
  const {data:imageRow,error:rowError}=await admin.from("product_images").insert({product_id:productId,trader_id:user.id,storage_path:path,alt_text:alt||null}).select("id,storage_path,alt_text").single();
  if(rowError){await admin.storage.from("product-images").remove([path]);throw rowError;}
  return NextResponse.json({image:imageRow},{status:201});
 }catch(error){console.error("Product image upload failed",error);return NextResponse.json({error:"Image upload failed."},{status:500});}
}
