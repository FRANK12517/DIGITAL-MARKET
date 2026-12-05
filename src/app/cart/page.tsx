"use client";
import Link from "next/link";
import {useEffect,useMemo,useState} from "react";
type Line={productId:string;name:string;slug:string;shopSlug:string;priceMinor:number;currency:string;image:string|null;quantity:number};
export default function CartPage(){
 const [cart,setCart]=useState<Line[]>([]);const [name,setName]=useState("");const [email,setEmail]=useState("");const [phone,setPhone]=useState("");const [address,setAddress]=useState("");const [busy,setBusy]=useState(false);const [error,setError]=useState("");
 useEffect(()=>{try{const value=localStorage.getItem("digital-market-cart");if(value)setCart(JSON.parse(value));}catch{setCart([]);}},[]);
 const total=useMemo(()=>cart.reduce((sum,line)=>sum+line.priceMinor*line.quantity,0),[cart]);
 function save(next:Line[]){setCart(next);localStorage.setItem("digital-market-cart",JSON.stringify(next));}
 async function checkout(event:React.FormEvent){
  event.preventDefault();setError("");if(!cart.length)return;setBusy(true);
  try{
   const response=await fetch("/api/checkout",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({
    customerName:name,customerEmail:email,customerPhone:phone,deliveryAddress:{address},
    items:cart.map(x=>({productId:x.productId,quantity:x.quantity}))
   })});
   const payload=await response.json();if(!response.ok)throw new Error(payload.error??"Checkout could not be started.");
   sessionStorage.setItem("digital-market-order-access",payload.accessToken);sessionStorage.setItem("digital-market-order-reference",payload.reference);
   localStorage.removeItem("digital-market-cart");window.location.assign(payload.authorizationUrl);
  }catch(e){setError(e instanceof Error?e.message:"Checkout failed.");setBusy(false);}
 }
 return <main className="dashboard-shell"><header className="dashboard-header"><div><p className="eyebrow">DIGITAL MARKETPLACE</p><h1>Your shopping cart</h1><p className="muted">Checkout as a guest. No customer account is required.</p></div><Link href="/products">Continue shopping</Link></header>
 {!cart.length?<section className="panel"><p>Your cart is empty.</p><Link className="primary-button" href="/products">Browse products</Link></section>:
 <div className="product-detail-grid"><section className="panel"><h2>Items</h2>{cart.map(line=><article className="cart-line" key={line.productId}>{line.image&&<img src={line.image} alt={line.name}/>}<div><h3>{line.name}</h3><p className="muted">From {line.shopSlug}</p><strong>{line.currency} {(line.priceMinor/100).toFixed(2)}</strong><div className="cart-controls"><button type="button" onClick={()=>save(cart.map(x=>x.productId===line.productId?{...x,quantity:Math.max(1,x.quantity-1)}:x))}>−</button><span>{line.quantity}</span><button type="button" onClick={()=>save(cart.map(x=>x.productId===line.productId?{...x,quantity:Math.min(99,x.quantity+1)}:x))}>+</button><button type="button" onClick={()=>save(cart.filter(x=>x.productId!==line.productId))}>Remove</button></div></div><strong>{line.currency} {(line.priceMinor*line.quantity/100).toFixed(2)}</strong></article>)}
 <h2>Subtotal: GHS {(total/100).toFixed(2)}</h2><p className="muted">Delivery charges, if any, will be confirmed by the seller. This checkout currently collects the product subtotal only.</p></section>
 <form className="panel form-stack" onSubmit={checkout}><h2>Guest details</h2><label>Full name<input required minLength={2} maxLength={160} value={name} onChange={e=>setName(e.target.value)}/></label><label>Email address<input required type="email" maxLength={254} value={email} onChange={e=>setEmail(e.target.value)}/></label><label>Phone number<input required type="tel" value={phone} onChange={e=>setPhone(e.target.value)}/></label><label>Delivery address<textarea value={address} onChange={e=>setAddress(e.target.value)} maxLength={1000}/></label>{error&&<p role="alert">{error}</p>}<button className="primary-button" disabled={busy||!cart.length}>{busy?"Preparing secure checkout…":"Pay GHS "+(total/100).toFixed(2)}</button><p className="muted">Payment is processed securely by Paystack. Your order is confirmed only after server-side payment verification.</p></form></div>}
 </main>;
}
