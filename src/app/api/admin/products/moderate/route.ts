import {NextResponse} from "next/server";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
export const runtime="nodejs";
export async function POST(request:Request){
 const supabase=await createSupabaseServerClient();const {data:{user}}=await supabase.auth.getUser();if(!user)return NextResponse.redirect(new URL("/admin/login",request.url),303);
 const {data:profile}=await supabase.from("profiles").select("role").eq("id",user.id).single();if(profile?.role!=="super_admin")return NextResponse.json({error:"Super Admin access required."},{status:403});
 const form=await request.formData();const productId=String(form.get("productId")??"");const decision=String(form.get("decision")??"");
 if(!/^[0-9a-f-]{36}$/i.test(productId)||!["approve","reject"].includes(decision))return NextResponse.json({error:"Invalid moderation request."},{status:400});
 const admin=createSupabaseAdminClient();const {error}=await admin.rpc("admin_moderate_product",{p_actor:user.id,p_product_id:productId,p_decision:decision});
 if(error){console.error("Product moderation failed",error);return NextResponse.json({error:"Moderation decision could not be saved."},{status:409});}
 return NextResponse.redirect(new URL("/admin/products",request.url),303);
}
