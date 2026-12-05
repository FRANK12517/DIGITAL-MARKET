import {NextResponse} from "next/server";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
export const runtime="nodejs";
export async function PATCH(request:Request){
 try{
  const supabase=await createSupabaseServerClient();const {data:{user}}=await supabase.auth.getUser();
  if(!user)return NextResponse.json({error:"Authentication required."},{status:401});
  const body=await request.json();const itemId=String(body.orderItemId??"");const status=String(body.status??"");
  if(!/^[0-9a-f-]{36}$/i.test(itemId))return NextResponse.json({error:"Invalid order item."},{status:400});
  const admin=createSupabaseAdminClient();
  const {data:profile}=await admin.from("profiles").select("role").eq("id",user.id).single();
  if(profile?.role!=="trader")return NextResponse.json({error:"Trader access required."},{status:403});
  const {data,error}=await admin.rpc("update_trader_order_item_status",{p_trader_id:user.id,p_order_item_id:itemId,p_next_status:status});
  if(error)return NextResponse.json({error:error.message},{status:409});
  return NextResponse.json({status:data});
 }catch(error){console.error("Order fulfilment update failed",error);return NextResponse.json({error:"Order status could not be updated."},{status:500});}
}
