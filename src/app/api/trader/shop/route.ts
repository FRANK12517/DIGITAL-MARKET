import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
export const runtime="nodejs";
export async function POST(request:Request) {
 try {
  const supabase=await createSupabaseServerClient();
  const {data:{user},error:authError}=await supabase.auth.getUser();
  if(authError||!user)return NextResponse.json({error:"Sign in to create your shop."},{status:401});
  const body=await request.json();
  const name=typeof body.name==="string"?body.name.trim():"";
  const slug=typeof body.slug==="string"?body.slug.trim().toLowerCase():"";
  const description=typeof body.description==="string"?body.description.trim():"";
  if(name.length<2||name.length>100)return NextResponse.json({error:"Shop name must contain 2 to 100 characters."},{status:400});
  if(slug.length>48||!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug))return NextResponse.json({error:"Use a valid shop URL with lowercase letters, numbers and hyphens."},{status:400});
  if(description.length>500)return NextResponse.json({error:"Description cannot exceed 500 characters."},{status:400});
  const admin=createSupabaseAdminClient();
  const {data:profile,error:profileError}=await admin.from("profiles").select("role").eq("id",user.id).single();
  if(profileError||profile?.role!=="trader")return NextResponse.json({error:"A valid trader profile is required."},{status:403});
  const {data:existing,error:existingError}=await admin.from("shops").select("id").eq("trader_id",user.id).maybeSingle();
  if(existingError)throw existingError;
  if(existing)return NextResponse.json({error:"Your shop has already been created."},{status:409});
  const {data:shop,error:insertError}=await admin.from("shops").insert({trader_id:user.id,name,slug,description:description||null,is_active:true}).select("id,name,slug,created_at").single();
  if(insertError){if(insertError.code==="23505")return NextResponse.json({error:"That shop URL is already in use."},{status:409});throw insertError;}
  return NextResponse.json({shop},{status:201});
 }catch(error){console.error("Trader shop setup failed",error);return NextResponse.json({error:"Shop setup could not be completed."},{status:500});}
}
