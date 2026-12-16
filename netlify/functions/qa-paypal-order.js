"use strict";
const crypto=require("node:crypto");
const base="https://api-m.sandbox.paypal.com";
// Netlify CONTEXT and DEPLOY_PRIME_URL are build-time only. Pin this QA branch to its exact preview host.
const preview="https://deploy-preview-5--vaveworkflows.netlify.app";
const headers={"Content-Type":"application/json","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"};
const json=(statusCode,body)=>({statusCode,headers,body:JSON.stringify(body)});
const eq=(a,b)=>typeof a==="string"&&typeof b==="string"&&crypto.timingSafeEqual(crypto.createHash("sha256").update(a).digest(),crypto.createHash("sha256").update(b).digest());
const validId=x=>typeof x==="string"&&/^[A-Z0-9]{8,36}$/.test(x);
const sign=(id,expires,key)=>crypto.createHmac("sha256",key).update(id+":"+expires+":vave-fictional-sample").digest("hex");
const sameAmount=a=>a&&a.currency_code==="USD"&&a.value==="1.00";
const sameUnit=u=>u&&u.reference_id==="VAVE-QA-SAMPLE"&&sameAmount(u.amount);
function providerError(status,d){
 const validCode=x=>typeof x==="string"&&/^[A-Z][A-Z0-9_]{2,95}$/.test(x);
 const details=Array.isArray(d?.details)?[...new Set(d.details.map(x=>x?.issue).filter(validCode))].slice(0,4):[];
 const name=validCode(d?.name)?d.name:"UNCLASSIFIED";
 const debug=typeof d?.debug_id==="string"&&/^[a-fA-F0-9]{8,40}$/.test(d.debug_id)?d.debug_id:null;
 const err=new Error("Sandbox provider HTTP "+status+" ("+name+"). Detail: "+(details.length?details.join(", "):"not supplied")+(debug?". Debug ID: "+debug:"")+".");
 err.qaProvider=true;err.issue=details[0]||name;return err;
}
async function paypal(path,token,method="GET",body,requestId){
 const h={Authorization:"Bearer "+token,Accept:"application/json"};
 if(method==="POST"){h["Content-Type"]="application/json";h.Prefer="return=representation";h["PayPal-Request-Id"]=requestId;}
 const r=await fetch(base+path,{method,headers:h,...(body!==undefined?{body:JSON.stringify(body)}:{}),redirect:"error",signal:AbortSignal.timeout(12000)});
 if(!r.ok){
  let d={};try{d=await r.json();}catch{}
  throw providerError(r.status,d);
 }
 return r.json();
}
async function auth(){
 const id=process.env.PAYPAL_CLIENT_ID,secret=process.env.PAYPAL_CLIENT_SECRET;
 if(!id||!secret||["off","disabled"].includes(id.toLowerCase())||["off","disabled"].includes(secret.toLowerCase()))throw Error("Sandbox credentials unavailable.");
 const r=await fetch(base+"/v1/oauth2/token",{method:"POST",headers:{Authorization:"Basic "+Buffer.from(id+":"+secret).toString("base64"),"Content-Type":"application/x-www-form-urlencoded"},body:"grant_type=client_credentials",redirect:"error",signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error("Sandbox authentication failed.");
 const d=await r.json();if(typeof d.access_token!=="string"||!d.access_token)throw Error("Sandbox authentication failed.");
 return d.access_token;
}
function verifyCapture(d,id){
 const u=Array.isArray(d.purchase_units)&&d.purchase_units.length===1?d.purchase_units[0]:null;
 const c=u&&Array.isArray(u.payments?.captures)&&u.payments.captures.length===1?u.payments.captures[0]:null;
 return d.id===id&&d.status==="COMPLETED"&&u?.reference_id==="VAVE-QA-SAMPLE"&&c&&validId(c.id)&&c.status==="COMPLETED"&&sameAmount(c.amount)&&c.final_capture===true;
}
exports.handler=async event=>{
 if(event.httpMethod!=="POST")return json(405,{ok:false,message:"POST required."});
 if(process.env.PAYPAL_ENV!=="sandbox"||(process.env.CONTEXT&&process.env.CONTEXT!=="deploy-preview"))return json(403,{ok:false,message:"Sandbox preview only."});
 let origin;try{origin=new URL(event.rawUrl).origin;}catch{return json(403,{ok:false,message:"Invalid preview origin."});}
 if(origin!==preview)return json(403,{ok:false,message:"Use the isolated deploy preview."});
 const key=process.env.VAVE_QA_ACCESS_TOKEN;
 if(typeof key!=="string"||key.length<32)return json(503,{ok:false,message:"Set a private QA access token in Netlify preview settings first."});
 const supplied=Object.entries(event.headers||{}).find(([k])=>k.toLowerCase()==="x-vave-qa-token")?.[1];
 if(!eq(supplied,key))return json(403,{ok:false,message:"Test access denied."});
 if(typeof event.body!=="string"||event.body.length>2048)return json(400,{ok:false,message:"Invalid request."});
 let b;try{b=JSON.parse(event.body);}catch{return json(400,{ok:false,message:"Invalid request."});}
 if(!b||typeof b!=="object"||Array.isArray(b))return json(400,{ok:false,message:"Invalid request."});
 try{
  if(b.action==="create"&&Object.keys(b).every(k=>k==="action")){
   const token=await auth();
   const d=await paypal("/v2/checkout/orders",token,"POST",{intent:"CAPTURE",purchase_units:[{reference_id:"VAVE-QA-SAMPLE",description:"Fictional Vave QA sample - no product",amount:{currency_code:"USD",value:"1.00"}}],payment_source:{paypal:{experience_context:{shipping_preference:"NO_SHIPPING",user_action:"PAY_NOW",return_url:preview+"/staging-payment-test.html?result=approved",cancel_url:preview+"/staging-payment-test.html?result=cancelled"}}}},crypto.randomUUID());
   if(!validId(d.id))throw Error("Unexpected order identifier.");
   // Inspect the seller on this fictional order; never expose full account identifiers.
   let sellerType="not_reported";
   try{
    const details=await paypal("/v2/checkout/orders/"+d.id,token);
    if(details.id===d.id&&Array.isArray(details.purchase_units)&&details.purchase_units.length===1&&sameUnit(details.purchase_units[0])){
     const email=details.purchase_units[0].payee?.email_address;
     if(typeof email==="string"){const domain=email.toLowerCase().split("@").pop();sellerType=domain==="business.example.com"?"business sandbox":domain==="personal.example.com"?"personal sandbox":"other account domain";}
    }
   }catch{}

   const link=d.links?.find(l=>l.rel==="approve"||l.rel==="payer-action");
   const u=new URL(link?.href||"");
   if(u.origin!=="https://www.sandbox.paypal.com"||u.username||u.password||u.searchParams.get("token")!==d.id)throw Error("Unexpected sandbox approval destination.");
   const expires=Date.now()+30*60*1000;
   return json(200,{ok:true,mode:"sandbox_created",id:d.id,expires,proof:sign(d.id,expires,key),approval_url:u.href,message:"Fictional $1 sandbox order created. No money charged. PayPal-reported seller type: "+sellerType+"."});
  }
  if(b.action==="capture"&&Object.keys(b).every(k=>["action","id","expires","proof"].includes(k))){
   if(!validId(b.id)||!Number.isSafeInteger(b.expires)||b.expires<Date.now()||b.expires>Date.now()+30*60*1000||!eq(b.proof,sign(b.id,b.expires,key)))return json(403,{ok:false,message:"Invalid or expired test order proof."});
   const token=await auth();
   const order=await paypal("/v2/checkout/orders/"+b.id,token);
   if(order.id!==b.id||order.intent!=="CAPTURE"||!Array.isArray(order.purchase_units)||order.purchase_units.length!==1||!sameUnit(order.purchase_units[0]))return json(409,{ok:false,message:"Order does not match the fictional sample."});
   if(order.status==="COMPLETED"&&verifyCapture(order,b.id))return json(200,{ok:true,mode:"sandbox_captured",message:"Existing $1 sandbox capture verified. No customer order or download created."});
   if(order.status!=="APPROVED")return json(409,{ok:false,message:"Approve the sandbox order using the fictional buyer first."});
   let d;
   try{d=await paypal("/v2/checkout/orders/"+b.id+"/capture",token,"POST",{},"vaveqa-"+b.id);}
   catch(err){
    // A failed response may have followed a successful capture. Read back the same order.
    try{const latest=await paypal("/v2/checkout/orders/"+b.id,token);if(verifyCapture(latest,b.id))return json(200,{ok:true,mode:"sandbox_captured",message:"Existing $1 sandbox capture verified after provider response error. No real money or product delivery."});}catch{}
    return json(502,{ok:false,message:err.qaProvider?"Capture: "+err.message+" No verified capture yet.": "Capture response unavailable; same order remains unverified."});
   }
   if(!verifyCapture(d,b.id))return json(409,{ok:false,message:"Capture did not meet the completed USD 1.00 sample checks."});
   return json(200,{ok:true,mode:"sandbox_captured",message:"$1.00 sandbox capture verified. No real money, customer order or product download involved."});
  }
  return json(400,{ok:false,message:"Unknown test action."});
 }catch(err){return json(502,{ok:false,message:err?.qaProvider?err.message:"Sandbox provider test unavailable or returned unexpected data."});}
};
