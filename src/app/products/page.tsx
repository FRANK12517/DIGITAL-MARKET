import Link from "next/link";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
export const dynamic="force-dynamic";
export default async function ProductsPage({searchParams}:{searchParams:Promise<{q?:string;category?:string}>}){
 const params=await searchParams;const q=params.q?.trim().slice(0,100)??"",category=params.category?.trim().slice(0,80)??"";
 const supabase=await createSupabaseServerClient();const admin=createSupabaseAdminClient();let query=supabase.from("products").select("id,name,slug,description,category,price_minor,currency,shops!inner(name,slug),product_images(storage_path,alt_text,sort_order)").eq("status","published").order("published_at",{ascending:false}).limit(60);
 if(q)query=query.ilike("name",`%${q.replace(/[%_]/g,"")}%`);if(category)query=query.eq("category",category);
 const {data}=await query;
 const products=await Promise.all((data??[]).map(async p=>{const first=[...(p.product_images??[])].sort((a,b)=>a.sort_order-b.sort_order)[0];const signed=first?await admin.storage.from("product-images").createSignedUrl(first.storage_path,900):null;return {...p,image:signed?.data?.signedUrl??null};}));
 return <main className="dashboard-shell"><header className="dashboard-header"><div><p className="eyebrow">DIGITAL MARKETPLACE</p><h1>Discover products</h1></div><Link href="/">Home</Link></header><form className="search-bar"><input name="q" placeholder="Search products" defaultValue={q}/><button className="primary-button">Search</button></form>{category&&<p>Category: {category}</p>}<section className="product-grid">{products.map(p=><Link className="product-card" key={p.id} href={`/shop/${p.shops[0]?.slug}/product/${p.slug}`}>{p.image?<img src={p.image} alt={p.product_images?.[0]?.alt_text??p.name}/>:<div className="product-placeholder">No image</div>}<div><p className="eyebrow">{p.category||"General"}</p><h2>{p.name}</h2><p className="muted">{p.shops[0]?.name}</p><strong>{p.currency} {(Number(p.price_minor)/100).toFixed(2)}</strong></div></Link>)}</section>{!products.length&&<p className="muted">No published products found.</p>}</main>;
}
