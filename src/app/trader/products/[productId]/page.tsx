import Link from "next/link";
import {notFound,redirect} from "next/navigation";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
import ProductManageForm from "./product-manage-form";
export const dynamic="force-dynamic";
export default async function ManageProductPage({params}:{params:Promise<{productId:string}>}){
 const {productId}=await params;const supabase=await createSupabaseServerClient();const {data:{user}}=await supabase.auth.getUser();if(!user)redirect("/trader/login");
 const admin=createSupabaseAdminClient();const {data:product}=await admin.from("products").select("id,name,description,category,price_minor,currency,stock_quantity,status,product_images(id,storage_path,alt_text)").eq("id",productId).eq("trader_id",user.id).single();if(!product)notFound();
 const images=await Promise.all((product.product_images??[]).map(async img=>{const {data}=await admin.storage.from("product-images").createSignedUrl(img.storage_path,900);return {...img,url:data?.signedUrl??null};}));
 return <main className="dashboard-shell"><header className="dashboard-header"><h1>{product.name}</h1><Link href="/trader/products">All products</Link></header><ProductManageForm product={product} images={images}/></main>;
}
