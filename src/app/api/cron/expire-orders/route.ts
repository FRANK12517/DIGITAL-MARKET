import {NextResponse} from "next/server";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
export const runtime="nodejs";
export async function POST(request:Request){
 const secret=process.env.CRON_SECRET;
 if(!secret||request.headers.get("authorization")!=="Bearer "+secret)
  return NextResponse.json({error:"Unauthorized."},{status:401});
 const admin=createSupabaseAdminClient();const {data,error}=await admin.rpc("expire_guest_order_reservations");
 if(error){console.error("Guest order reservation cleanup failed",error);return NextResponse.json({error:"Cleanup failed."},{status:500});}
 return NextResponse.json({expiredOrders:data??0});
}
