import {notFound} from "next/navigation";
import Link from "next/link";
import AddToCartButton from "@/components/add-to-cart-button";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
export const dynamic="force-dynamic";
export default async function ProductDetailPage({params}:{params:Promise<{slug:string;productSlug:string}>}){
 const {slug,productSlug}=await params;const supabase=await createSupabaseServerClient();const admin=createSupabaseAdminClient();
 const {data:shop}=await supabase.from("shops").select("id,name,slug").eq("slug",slug).eq("is_active",true).single();if(!shop)notFound();
 const {data:product}=await supabase.from("products").select("id,name,slug,description,category,price_minor,currency,stock_quantity,product_images(storage_path,alt_text,sort_order)").eq("shop_id",shop.id).eq("slug",productSlug).eq("status","published").single();if(!product)notFound();
 const images=await Promise.all([...(product.product_images??[])].sort((a,b)=>a.sort_order-b.sort_order).map(async img=>{const {data}=await admin.storage.from("product-images").createSignedUrl(img.storage_path,900);return {url:data?.signedUrl??null,alt:img.alt_text??product.name};}));
 return <main className="dashboard-shell"><Link href={`/shop/${shop.slug}`}>← {shop.name}</Link><section className="panel"><div className="product-detail-grid"><div className="image-gallery">{images.map((img,i)=>img.url&&<img key={i} src={img.url} alt={img.alt}/>)}</div><div><p className="eyebrow">{product.category??"PRODUCT"}</p><h1>{product.name}</h1><p className="muted">Sold by {shop.name}</p><h2>{product.currency} {(Number(product.price_minor)/100).toFixed(2)}</h2><p>{product.description}</p><p className="muted">{product.stock_quantity>0?`${product.stock_quantity} available`:"Currently out of stock"}</p>{product.stock_quantity>0&&<AddToCartButton product={{productId:product.id,name:product.name,slug:product.slug,shopSlug:shop.slug,priceMinor:Number(product.price_minor),currency:product.currency,image:images[0]?.url??null}}/>}</div></div></section></main>;
}
