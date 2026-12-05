#!/usr/bin/env node
import {randomUUID} from "node:crypto";

const secret=process.env.PAYSTACK_SECRET_KEY??"";
if(!secret.startsWith("sk_test_")){
 console.error("Refusing to run: PAYSTACK_SECRET_KEY must be a Paystack test key beginning sk_test_.");
 process.exit(2);
}
const action=process.argv[2];
const api="https://api.paystack.co";
async function request(path,options={}){
 const response=await fetch(api+path,{...options,headers:{Authorization:`Bearer ${secret}`,"Content-Type":"application/json",...(options.headers??{})},cache:"no-store"});
 const payload=await response.json();
 if(!response.ok||payload.status!==true)throw new Error(`Paystack API failed (${response.status}): ${payload.message??"unknown error"}`);
 return payload.data;
}
if(action==="init"){
 const amount=Number(process.env.PAYSTACK_SANDBOX_AMOUNT_MINOR??"1000");
 const email=process.env.PAYSTACK_SANDBOX_EMAIL??"sandbox-checkout@example.com";
 if(!Number.isSafeInteger(amount)||amount<100)throw new Error("PAYSTACK_SANDBOX_AMOUNT_MINOR must be an integer of at least 100 pesewas.");
 const reference="dm_sandbox_"+randomUUID().replaceAll("-","");
 const payload={email,amount,currency:"GHS",reference,channels:["card","mobile_money"],metadata:{purpose:"digital_market_sandbox_smoke",reference}};
 if(process.env.PAYSTACK_SANDBOX_CALLBACK_URL)payload.callback_url=process.env.PAYSTACK_SANDBOX_CALLBACK_URL;
 const result=await request("/transaction/initialize",{method:"POST",body:JSON.stringify(payload)});
 if(result.reference!==reference||!result.authorization_url)throw new Error("Paystack returned an invalid transaction initialization response.");
 console.log(JSON.stringify({status:"initialized",reference,amount_minor:amount,currency:"GHS",authorization_url:result.authorization_url},null,2));
 console.log("Complete this checkout with Paystack test payment details, then run the verify action with the reference and expected amount.");
}else if(action==="verify"){
 const reference=process.env.PAYSTACK_SANDBOX_REFERENCE??"";
 const expectedAmount=Number(process.env.PAYSTACK_SANDBOX_EXPECTED_AMOUNT_MINOR??"");
 if(!reference||!Number.isSafeInteger(expectedAmount)||expectedAmount<100)throw new Error("Set PAYSTACK_SANDBOX_REFERENCE and PAYSTACK_SANDBOX_EXPECTED_AMOUNT_MINOR.");
 const result=await request("/transaction/verify/"+encodeURIComponent(reference));
 const checks={reference:result.reference===reference,status:result.status==="success",amount:Number(result.amount)===expectedAmount,currency:result.currency==="GHS"};
 console.log(JSON.stringify({checks,verified:{reference:result.reference,status:result.status,amount_minor:result.amount,currency:result.currency,channel:result.channel}},null,2));
 if(Object.values(checks).some(value=>!value))process.exitCode=1;
}else{
 console.error("Usage: node scripts/paystack-sandbox.mjs <init|verify>");
 process.exit(2);
}
