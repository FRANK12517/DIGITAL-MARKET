"use client";
import {useState} from "react";
export default function SubscriptionActions(){
 const [busy,setBusy]=useState(false);const [error,setError]=useState("");
 async function renew(){setBusy(true);setError("");try{const response=await fetch("/api/trader/subscription/checkout",{method:"POST"});const result=await response.json();if(!response.ok)throw new Error(result.error||"Checkout could not be started.");if(!result.authorizationUrl)throw new Error("Paystack did not return a checkout URL.");window.location.assign(result.authorizationUrl);}catch(cause){setError(cause instanceof Error?cause.message:"Checkout failed.");setBusy(false);}}
 return <div><button className="primary-button" onClick={renew} disabled={busy}>{busy?"Preparing secure checkout…":"Renew subscription · US$20 / 3 months"}</button>{error&&<p className="notice error" role="alert">{error}</p>}<p className="muted">Selling access is restored only after server-side payment verification.</p></div>;
}
