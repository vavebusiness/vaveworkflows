"use strict";
const crypto=require("node:crypto");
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
 const check=event.body==='{"action":"check"}';
 const test=event.body==='{"action":"test_inbox"}';
 if(!check&&!test)return json(400,{ok:false,message:"Invalid request."});
 const key=process.env.BREVO_API_KEY;
 if(typeof key!=="string"||key.length<20||key==="disabled")return json(503,{ok:false,message:"Brevo API key is not configured for this preview."});
 if(test){
  const address="vaveworkflows@gmail.com";
  const payload={sender:{name:"Vave Workflows",email:address},to:[{email:address}],replyTo:{email:address},subject:"[QA] Vave email delivery test",textContent:"This is a controlled technical test for the Vave Workflow Store. No subscription, order or payment was created."};
  async function send(sandbox){
   const body=sandbox?{...payload,headers:{"X-Sib-Sandbox":"drop"}}:payload;
   const res=await fetch("https://api.brevo.com/v3/smtp/email",{method:"POST",headers:{"api-key":key,Accept:"application/json","Content-Type":"application/json"},body:JSON.stringify(body),redirect:"error",signal:AbortSignal.timeout(10000)});
   let data=null;try{data=await res.json();}catch{}
   return {accepted:res.status===201&&typeof data?.messageId==="string"&&data.messageId.length>0,status:res.status};
  }
  let dry;
  try{dry=await send(true);}catch{return json(502,{ok:false,message:"Sandbox request unavailable; actual email was not attempted."});}
  if(!dry.accepted)return json(502,{ok:false,message:"Brevo sandbox request not verified (HTTP "+dry.status+"); actual email was not attempted."});
  try{
   const real=await send(false);
   if(!real.accepted)return json(502,{ok:false,message:"Sandbox request passed. Actual delivery request not verified (HTTP "+real.status+"). Check Brevo logs before retrying."});
   return json(200,{ok:true,message:"Sandbox request passed. One test email accepted for vaveworkflows@gmail.com. Check inbox or spam to verify delivery. No campaign or subscription created."});
  }catch{return json(502,{ok:false,message:"Sandbox request passed; actual email response uncertain. Check inbox and Brevo logs before retrying."});}
 }
 try{
  const r=await fetch("https://api.brevo.com/v3/account",{method:"GET",headers:{"api-key":key,Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(10000)});
  if(!r.ok){if(r.body)await r.body.cancel();return json(502,{ok:false,message:"Brevo account check returned HTTP "+r.status+". No email sent."});}
  if(r.body)await r.body.cancel();
  return json(200,{ok:true,message:"Brevo account authentication verified. No emails sent, contacts created, or campaigns activated."});
 }catch{return json(502,{ok:false,message:"Brevo connection unavailable. No emails sent."});}
};