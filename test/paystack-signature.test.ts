import test from "node:test";
import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import {verifyPaystackWebhookSignature} from "../src/lib/paystack-signature.ts";

const body='{"event":"charge.success","data":{"amount":1000,"currency":"GHS"}}';
const timestamp=String(Math.floor(Date.now()/1000));
const signingSecret="whsec_test_verification_secret";
const apiSecret="sk_test_verification_secret";
const digest=(secret:string,message:string)=>createHmac("sha512",secret).update(message).digest("hex");

test("accepts timestamped Paystack-Signature with the webhook signing secret",()=>{
 process.env.PAYSTACK_WEBHOOK_SECRET=signingSecret;
 const sig=digest(signingSecret,timestamp+"."+body);
 assert.equal(verifyPaystackWebhookSignature(body,`t=${timestamp},v1=whk_testkey:${sig}`,null),true);
});

test("accepts any matching v1 during signing-secret rotation",()=>{
 process.env.PAYSTACK_WEBHOOK_SECRET=signingSecret;
 const valid=digest(signingSecret,timestamp+"."+body);
 const invalid="0".repeat(128);
 assert.equal(verifyPaystackWebhookSignature(body,`t=${timestamp},v1=whk_old:${invalid},v1=whk_new:${valid}`,null),true);
});

test("rejects timestamped signatures outside the five-minute replay window",()=>{
 process.env.PAYSTACK_WEBHOOK_SECRET=signingSecret;
 const stale=String(Number(timestamp)-301);
 const sig=digest(signingSecret,stale+"."+body);
 assert.equal(verifyPaystackWebhookSignature(body,`t=${stale},v1=whk_testkey:${sig}`,null),false);
});

test("does not downgrade an invalid modern signature to a valid legacy signature",()=>{
 process.env.PAYSTACK_WEBHOOK_SECRET=signingSecret;
 process.env.PAYSTACK_SECRET_KEY=apiSecret;
 const legacy=digest(apiSecret,body);
 assert.equal(verifyPaystackWebhookSignature(body,`t=${timestamp},v1=whk_testkey:${"0".repeat(128)}`,legacy),false);
});

test("accepts legacy X-Paystack-Signature only when modern header is absent",()=>{
 process.env.PAYSTACK_SECRET_KEY=apiSecret;
 assert.equal(verifyPaystackWebhookSignature(body,null,digest(apiSecret,body)),true);
});

test("rejects malformed signatures and missing secrets",()=>{
 delete process.env.PAYSTACK_WEBHOOK_SECRET;
 delete process.env.PAYSTACK_SECRET_KEY;
 assert.equal(verifyPaystackWebhookSignature(body,"t=x,v1=whk_test:bad",null),false);
 assert.equal(verifyPaystackWebhookSignature(body,null,"not-a-signature"),false);
});
