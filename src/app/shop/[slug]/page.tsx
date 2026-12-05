import {notFound} from "next/navigation";
import Link from "next/link";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
export const dynamic="force-dynamic";
export default async function PublicShopPage({params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const supabase=await createSupabaseServerClient();const admin=createSupabaseAdminClient();const {data:shop}=await supabase.from("shops").select("id,name,slug,description").eq("slug",slug).eq("is_active",true).single();if(!shop)notFound();
 const {data:products}=await supabase.from("products").select("id,name,slug,description,price_minor,currency,product_images(storage_path,alt_text,sort_order)").eq("shop_id",shop.id).eq("status","published").order("published_at",{ascending:false});
 const cards=await Promise.all((products??[]).map(async p=>{const image=[...(p.product_images??[])].sort((a,b)=>a.sort_order-b.sort_order)[0];const signed=image?await admin.storage.from("product-images").createSignedUrl(image.storage_path,900):null;return {...p,image:signed?.data?.signedUrl??null,alt:image?.alt_text??p.name};}));
 return <main className="dashboard-shell"><Link href="/products">← All products</Link><header><p className="eyebrow">INDEPENDENT TRADER</p><h1>{shop.name}</h1><p className="muted">{shop.description}</p></header><section className="product-grid">{cards.map(p=><article className="product-card" key={p.id}>{p.image?<img src={p.image} alt={p.alt}/>:<div className="product-placeholder">No image</div>}<div><h2>{p.name}</h2><p>{p.description}</p><strong>{p.currency} {(Number(p.price_minor)/100).toFixed(2)}</strong></div></article>)}</section>{!cards.length&&<p className="muted">This shop has no published products yet.</p>}</main>;
}
