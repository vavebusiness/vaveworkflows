"use strict";
const crypto=require("node:crypto");
const base="https://xxtltssqvjssollekzxq.supabase.co";
const preview="https://deploy-preview-5--vaveworkflows.netlify.app";
const json=(statusCode,body)=>({statusCode,headers:{"Content-Type":"application/json","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"},body:JSON.stringify(body)});
const equal=(a,b)=>typeof a==="string"&&typeof b==="string"&&crypto.timingSafeEqual(crypto.createHash("sha256").update(a).digest(),crypto.createHash("sha256").update(b).digest());
exports.handler=async event=>{
 if(event.httpMethod!=="POST")return json(405,{ok:false,message:"POST required."});
 if(process.env.PAYPAL_ENV!=="sandbox"||(process.env.CONTEXT&&process.env.CONTEXT!=="deploy-preview"))return json(403,{ok:false,message:"Preview only."});
 try{if(new URL(event.rawUrl).origin!==preview)return json(403,{ok:false,message:"Preview only."});}catch{return json(403,{ok:false,message:"Preview only."});}
 const gate=process.env.VAVE_QA_ACCESS_TOKEN;
 if(typeof gate!=="string"||gate.length<32)return json(503,{ok:false,message:"QA access unavailable."});
 const supplied=Object.entries(event.headers||{}).find(([k])=>k.toLowerCase()==="x-vave-qa-token")?.[1];
 if(!equal(gate,supplied))return json(403,{ok:false,message:"Test access denied."});
 if(typeof event.body!=="string"||event.body.length>256)return json(400,{ok:false,message:"Invalid request."});
 let b;try{b=JSON.parse(event.body);}catch{return json(400,{ok:false,message:"Invalid request."});}
 if(!b||typeof b!=="object"||Array.isArray(b)||Object.keys(b).length!==1||b.action!=="verify")return json(400,{ok:false,message:"Invalid request."});
 const key=process.env.SUPABASE_SECRET_KEY;
 if(process.env.SUPABASE_URL!==base||!key||!key.startsWith("sb_secret_"))return json(503,{ok:false,message:"Database credentials unavailable."});
 try{
 const modes=[[true,true],[true,false],[false,true],[false,false]];
 const results=await Promise.all(modes.map(async ([referral,newsletter])=>{
 const r=await fetch(base+"/rest/v1/rpc/vave_qa_consent_probe",{method:"POST",headers:{apikey:key,"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify({p_referral:referral,p_newsletter:newsletter}),redirect:"error",signal:AbortSignal.timeout(8000)});
 if(!r.ok)throw Error("Database QA returned HTTP "+r.status);
 const d=await r.json();
 const expected=[referral?"Referral consent honored":"No attribution without consent",referral?"Synthetic 60% commission calculated":"No commission for unattributed order","Purchase does not subscribe buyer",...(newsletter?["Unconfirmed subscriber blocked","One-time confirmation honored","Unsubscribe suppresses queued test email"]:["Newsletter decline respected"]),"All fixtures rolled back"];
 if(d?.ok!==true||d.mode!=="synthetic_only"||d.commission_cents!==(referral?1199:0)||d.newsletter_confirmed!==newsletter||d.newsletter_suppressed!==newsletter||JSON.stringify(d.checks)!==JSON.stringify(expected))throw Error("Unexpected consent proof");
 return {referral,newsletter,commission_cents:d.commission_cents,checks:expected};
 }));
 return json(200,{ok:true,results,message:"All four fictional consent scenarios passed. No actual purchases, emails or subscriptions."});
 }catch{return json(502,{ok:false,message:"Consent integration proof incomplete. No external email or payment was attempted."});}
};