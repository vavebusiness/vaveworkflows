"use strict";
const crypto=require("node:crypto");
const base="https://xxtltssqvjssollekzxq.supabase.co";
const preview="https://deploy-preview-5--vaveworkflows.netlify.app";
const file="products/vave-delivery-test.zip";
const digest="33210bf74861a1ec0737cc70f2d6a7e5651a4d8897f6286f91082de34a968d07";
const checks=["wrong_order_denied","wrong_token_denied","valid_grant_consumed","replay_denied","refund_revoked","fixtures_rolled_back"];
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
 if(event.body!=='{"action":"verify"}')return json(400,{ok:false,message:"Invalid request."});
 const key=process.env.SUPABASE_SECRET_KEY;
 if(process.env.SUPABASE_URL!==base||!key||!key.startsWith("sb_secret_"))return json(503,{ok:false,message:"Database credentials unavailable."});
 let stage="synthetic authorization";
 try{
  const rpc=await fetch(base+"/rest/v1/rpc/vave_qa_delivery_probe",{method:"POST",headers:{apikey:key,"Content-Type":"application/json",Accept:"application/json"},body:"{}",redirect:"error",signal:AbortSignal.timeout(7000)});
  if(!rpc.ok)return json(502,{ok:false,message:"Synthetic authorization probe returned HTTP "+rpc.status+". No file retrieved."});
  const d=await rpc.json();
  if(d?.ok!==true||d.mode!=="synthetic_only"||JSON.stringify(d.checks)!==JSON.stringify(checks))return json(409,{ok:false,message:"Authorization proof incomplete. No file retrieved."});
  stage="private storage";
  const pub=await fetch(base+"/storage/v1/object/public/"+file,{redirect:"error",signal:AbortSignal.timeout(5000)});
  if(pub.body)await pub.body.cancel();
  if(![400,401,403,404].includes(pub.status))return json(409,{ok:false,message:"Private storage check failed. No file returned."});
  stage="sample integrity";
  const sample=await fetch(base+"/storage/v1/object/authenticated/"+file,{headers:{apikey:key},redirect:"error",signal:AbortSignal.timeout(7000)});
  if(!sample.ok)return json(502,{ok:false,message:"Sample retrieval failed (HTTP "+sample.status+")."});
  const bytes=Buffer.from(await sample.arrayBuffer());
  if(bytes.length!==251||crypto.createHash("sha256").update(bytes).digest("hex")!==digest)return json(409,{ok:false,message:"Sample integrity mismatch. No file returned."});
  return json(200,{ok:true,checks:[...checks,"public_storage_denied","private_sample_checksum_verified"],sample_base64:bytes.toString("base64"),message:"Synthetic authorization and private sample retrieval passed. No paid file or real payment involved."});
 }catch{return json(502,{ok:false,message:"Test unavailable during "+stage+". No paid file released."});}
};