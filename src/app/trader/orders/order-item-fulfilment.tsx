"use client";
import {useState} from "react";
export default function OrderItemFulfilment({item}:{item:{id:string;product_name_snapshot:string;quantity:number;line_total_minor:number;fulfilment_status:string;currency:string}}){
 const [status,setStatus]=useState(item.fulfilment_status);const [busy,setBusy]=useState(false);const [error,setError]=useState("");
 const next=status==="pending"?"processing":status==="processing"?"shipped":status==="shipped"?"delivered":null;
 async function advance(){
  if(!next)return;setBusy(true);setError("");
  try{const response=await fetch("/api/trader/orders/items",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({orderItemId:item.id,status:next})});const data=await response.json();if(!response.ok)throw new Error(data.error??"Update failed.");setStatus(data.status);}
  catch(e){setError(e instanceof Error?e.message:"Update failed.");}finally{setBusy(false);}
 }
 return <div className="cart-line"><div><strong>{item.product_name_snapshot}</strong><p>Quantity: {item.quantity} · {status}</p>{error&&<p role="alert">{error}</p>}</div><div><strong>{item.currency} {(Number(item.line_total_minor)/100).toFixed(2)}</strong>{next&&<button className="secondary-button" disabled={busy} onClick={advance}>{busy?"Saving…":"Mark "+next}</button>}</div></div>;
}
