"use client";
import Link from "next/link";
import {useEffect,useState} from "react";
type GuestOrder={order_number:string;payment_status:string;total_minor:number};
type GuestItem={product_name_snapshot:string;quantity:number;line_total_minor:number};
export default function CheckoutCompletePage(){
 const [state,setState]=useState<"loading"|"paid"|"pending"|"error">("loading");
 const [order,setOrder]=useState<GuestOrder|null>(null);const [items,setItems]=useState<GuestItem[]>([]);
 useEffect(()=>{
  const params=new URLSearchParams(window.location.search);const access=sessionStorage.getItem("digital-market-order-access")??"";const reference=params.get("reference")??sessionStorage.getItem("digital-market-order-reference")??"";
  if(!access||!reference){setState("error");return;}
  let cancelled=false;let attempts=0;
  async function load(){
   try{
    const response=await fetch("/api/orders/guest?access="+encodeURIComponent(access)+"&reference="+encodeURIComponent(reference),{cache:"no-store"});
    const data=await response.json() as {order:GuestOrder;items:GuestItem[];error?:string};if(!response.ok)throw new Error(data.error??"Order lookup failed.");
    if(cancelled)return;setOrder(data.order);setItems(data.items??[]);
    if(data.order.payment_status==="success")setState("paid");
    else if(data.order.payment_status==="abandoned"||data.order.payment_status==="failed")setState("error");
    else {setState("pending");if(attempts++<8)setTimeout(load,3000);}
   }catch{if(!cancelled)setState("error");}
  }
  load();return()=>{cancelled=true;};
 },[]);
 return <main className="dashboard-shell"><section className="panel"><p className="eyebrow">ORDER CONFIRMATION</p>
 {state==="loading"&&<><h1>Checking your payment…</h1><p>We are confirming the transaction with the payment provider.</p></>}
 {state==="pending"&&<><h1>Payment verification in progress</h1><p>Your payment has not yet been confirmed. Keep this page open or revisit it shortly. Do not pay again while verification is pending.</p></>}
 {state==="error"&&<><h1>Order status unavailable</h1><p>We could not verify this order using the supplied access details. Contact support with your Paystack reference.</p></>}
 {state==="paid"&&order&&<><h1>Thank you. Your order is confirmed.</h1><p>Order number: <strong>{order.order_number}</strong></p><p>Payment status: Paid</p><h2>Order summary</h2>{items.map((item,i)=><p key={i}>{item.product_name_snapshot} × {item.quantity} · GHS {(item.line_total_minor/100).toFixed(2)}</p>)}<h2>Total: GHS {(order.total_minor/100).toFixed(2)}</h2><p>A copy of your order details is available on this page using your private order-access link.</p></>}
 <Link href="/products">Continue shopping</Link></section></main>;
}
