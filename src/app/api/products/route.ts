import {NextResponse} from "next/server";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
export const dynamic="force-dynamic";
export async function GET(request:Request){
 const {searchParams}=new URL(request.url);const q=searchParams.get("q")?.trim().slice(0,100)??"";const category=searchParams.get("category")?.trim().slice(0,80)??"";
 const supabase=await createSupabaseServerClient();const admin=createSupabaseAdminClient();let query=supabase.from("products").select("id,name,slug,description,category,price_minor,currency,shop_id,shops!inner(name,slug),product_images(storage_path,alt_text,sort_order)").eq("status","published").order("published_at",{ascending:false}).limit(60);
 if(q)query=query.ilike("name",`%${q.replace(/[%_]/g,"")}%`);if(category)query=query.eq("category",category);
 const {data,error}=await query;if(error){console.error("Public product query failed",error);return NextResponse.json({error:"Products are temporarily unavailable."},{status:500});}
 const products=await Promise.all((data??[]).map(async p=>{const images=await Promise.all((p.product_images??[]).sort((a,b)=>a.sort_order-b.sort_order).map(async img=>{const {data}=await admin.storage.from("product-images").createSignedUrl(img.storage_path,900);return {url:data?.signedUrl??null,alt_text:img.alt_text};}));return {...p,product_images:images};}));
 return NextResponse.json({products});
}
