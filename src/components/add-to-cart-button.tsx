"use client";
import {useState} from "react";
type CartLine={productId:string;name:string;slug:string;shopSlug:string;priceMinor:number;currency:string;image:string|null;quantity:number};
export default function AddToCartButton({product}:{product:Omit<CartLine,"quantity">}){
 const [message,setMessage]=useState("");
 function add(){
  try{
   const raw=localStorage.getItem("digital-market-cart");const cart:CartLine[]=raw?JSON.parse(raw):[];
   const existing=cart.find(x=>x.productId===product.productId);
   if(existing){if(existing.quantity>=99){setMessage("Maximum quantity is 99.");return;}existing.quantity+=1;}
   else cart.push({...product,quantity:1});
   localStorage.setItem("digital-market-cart",JSON.stringify(cart));window.dispatchEvent(new Event("digital-market-cart-updated"));
   setMessage("Added to cart.");
  }catch{setMessage("Cart could not be updated.");}
 }
 return <div><button className="primary-button" type="button" onClick={add}>Add to cart</button>{message&&<p role="status" className="muted">{message}</p>}</div>;
}
