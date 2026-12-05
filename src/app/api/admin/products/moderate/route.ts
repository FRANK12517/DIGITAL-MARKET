import {NextResponse} from "next/server";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
export const runtime="nodejs";
export async function POST(request:Request){
 const supabase=await createSupabaseServerClient();const {data:{user}}=await supabase.auth.getUser();if(!user)return NextResponse.redirect(new URL("/admin/login",request.url),303);
 const {data:profile}=await supabase.from("profiles").select("role").eq("id",user.id).single();if(profile?.role!=="super_admin")return NextResponse.json({error:"Super Admin access required."},{status:403});
 const form=await request.formData();const productId=String(form.get("productId")??"");const decision=String(form.get("decision")??"");
 if(!/^[0-9a-f-]{36}$/i.test(productId)||!["approve","reject"].includes(decision))return NextResponse.json({error:"Invalid moderation request."},{status:400});
 const admin=createSupabaseAdminClient();const {data:product,error}=await admin.from("products").select("id,status,trader_id").eq("id",productId).single();
 if(error||!product||product.status!=="pending_approval")return NextResponse.json({error:"Product is not awaiting moderation."},{status:409});
 const now=new Date().toISOString();const next=decision==="approve"?"published":"rejected";
 const {error:updateError}=await admin.from("products").update({status:next,published_at:decision==="approve"?now:null,updated_at:now}).eq("id",productId).eq("status","pending_approval");
 if(updateError) return NextResponse.json({error:"Moderation decision could not be saved."},{status:500});
 const {error:auditError}=await admin.from("admin_audit_logs").insert({actor_id:user.id,action:decision==="approve"?"product.approved":"product.rejected",target_type:"product",target_id:productId,before_data:{status:product.status},after_data:{status:next}});
 if(auditError){console.error("Product moderation audit failed",auditError);return NextResponse.json({error:"Decision saved, but audit logging failed. Escalate before further moderation."},{status:500});}
 return NextResponse.redirect(new URL("/admin/products",request.url),303);
}
