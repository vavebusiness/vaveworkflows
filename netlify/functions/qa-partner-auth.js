"use strict";
const crypto=require("node:crypto");
const base="https://xxtltssqvjssollekzxq.supabase.co";
const preview="https://deploy-preview-5--vaveworkflows.netlify.app";
const pub="sb_publishable_r2jv6I-MhWWufT4nRlG9hA_cJs6qvlM";
const json=(statusCode,body)=>({statusCode,headers:{"Content-Type":"application/json","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"},body:JSON.stringify(body)});
const equal=(a,b)=>typeof a==="string"&&typeof b==="string"&&crypto.timingSafeEqual(crypto.createHash("sha256").update(a).digest(),crypto.createHash("sha256").update(b).digest());
const uuid=x=>typeof x==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
exports.handler=async event=>{
 if(event.httpMethod!=="POST")return json(405,{ok:false,message:"POST required"});
 if(process.env.PAYPAL_ENV!=="sandbox"||(process.env.CONTEXT&&process.env.CONTEXT!=="deploy-preview"))return json(403,{ok:false,message:"Preview only"});
 try{if(new URL(event.rawUrl).origin!==preview)return json(403,{ok:false,message:"Preview only"});}catch{return json(403,{ok:false,message:"Preview only"});}
 const gate=process.env.VAVE_QA_ACCESS_TOKEN;
 if(typeof gate!=="string"||gate.length<32)return json(503,{ok:false,message:"QA access unavailable"});
 const supplied=Object.entries(event.headers||{}).find(([k])=>k.toLowerCase()==="x-vave-qa-token")?.[1];
 if(!equal(gate,supplied))return json(403,{ok:false,message:"Test access denied"});
 if(event.body!=='{"action":"verify"}')return json(400,{ok:false,message:"Invalid request"});
 const secret=process.env.SUPABASE_SECRET_KEY;
 if(process.env.SUPABASE_URL!==base||typeof secret!=="string"||!secret.startsWith("sb_secret_"))return json(503,{ok:false,message:"Database credentials unavailable"});
 const tag=crypto.randomBytes(12).toString("hex");
 const email="vave-qa-"+tag+"@example.invalid";
 const password=crypto.randomBytes(32).toString("hex")+"!Aa1";
 const own=crypto.randomUUID(),other=crypto.randomUUID();
 let userId=null,token=null,stage="initialize",cleanupOk=true;const checks=[];
 async function req(path,method="GET",body,auth=secret,bearer=null,prefer=null){
  const h={apikey:auth,Accept:"application/json"};
  if(bearer)h.Authorization="Bearer "+bearer;
  if(body!==undefined)h["Content-Type"]="application/json";
  if(prefer)h.Prefer=prefer;
  const r=await fetch(base+path,{method,headers:h,...(body!==undefined?{body:JSON.stringify(body)}:{}),redirect:"error",signal:AbortSignal.timeout(4000)});
  let d=null;try{d=await r.json()}catch{}
  return {ok:r.ok,status:r.status,data:d};
 }
 function requireOk(r){if(!r.ok)throw Error("Provider HTTP "+r.status);}
 try{
  stage="synthetic account";
  const u=await req("/auth/v1/admin/users","POST",{email,password,email_confirm:true,app_metadata:{vave_qa:true}});requireOk(u);
  const id=u.data?.id||u.data?.user?.id;if(!uuid(id))throw Error("Unexpected synthetic identity");userId=id;checks.push("Synthetic account created");
  stage="fixture rows";
  const a=await req("/rest/v1/affiliates","POST",[{id:own,referral_code:"qa-auth-"+tag+"-a",display_name:"Synthetic partner A",status:"sandbox_approved",commission_bps:6000},{id:other,referral_code:"qa-auth-"+tag+"-b",display_name:"Synthetic partner B",status:"sandbox_approved",commission_bps:6000}],secret,null,"return=minimal");requireOk(a);
  const m=await req("/rest/v1/vave_staging_partner_access","POST",{user_id:userId,affiliate_id:own,enabled:true},secret,null,"return=minimal");requireOk(m);
  stage="password authentication";
  const s=await req("/auth/v1/token?grant_type=password","POST",{email,password},pub);requireOk(s);
  if(typeof s.data?.access_token!=="string"||s.data?.user?.id!==userId)throw Error("Unexpected session");token=s.data.access_token;checks.push("Synthetic password login verified");
  stage="partner report isolation";
  const report="/rest/v1/vave_staging_partner_report?select=affiliate_id,referral_code,commission_bps,qualifying_test_orders,pending_test_cents,approved_test_cents,void_test_orders";
  const [mine,cross,anon,buyers]=await Promise.all([
   req(report,"GET",undefined,pub,token),
   req(report+"&affiliate_id=eq."+other,"GET",undefined,pub,token),
   req(report,"GET",undefined,pub),
   req("/rest/v1/orders?select=buyer_email&limit=1","GET",undefined,pub,token)
  ]);
  requireOk(mine);if(!Array.isArray(mine.data)||mine.data.length!==1||mine.data[0].affiliate_id!==own||Number(mine.data[0].commission_bps)!==6000||Number(mine.data[0].qualifying_test_orders)!==0)throw Error("Own report mismatch");checks.push("Own synthetic report visible");
  requireOk(cross);if(!Array.isArray(cross.data)||cross.data.length!==0)throw Error("Cross-account report leaked");checks.push("Other partner hidden");
  if(anon.ok)throw Error("Anonymous report permitted");checks.push("Anonymous report denied");
  if(buyers.ok)throw Error("Buyer data access permitted");checks.push("Buyer data denied");
  stage="revocation";
  const revoke=await req("/rest/v1/vave_staging_partner_access?user_id=eq."+userId,"PATCH",{enabled:false},secret,null,"return=minimal");requireOk(revoke);
  const after=await req(report,"GET",undefined,pub,token);requireOk(after);if(!Array.isArray(after.data)||after.data.length!==0)throw Error("Revoked access still visible");checks.push("Revocation blocks existing session");
  stage="complete";
 }catch{}
 finally{
  // Only delete fixtures generated by this invocation. Never delete existing users or orders.
  if(userId){try{const r=await req("/auth/v1/admin/users/"+userId,"DELETE");if(!r.ok&&r.status!==404)cleanupOk=false;}catch{cleanupOk=false;}}
  else cleanupOk=false;
  try{const r=await req("/rest/v1/affiliates?id=in.("+own+","+other+")","DELETE",undefined,secret,null,"return=minimal");if(!r.ok)cleanupOk=false;}catch{cleanupOk=false;}
 }
 if(cleanupOk)checks.push("Fixture cleanup accepted");
 return json(stage==="complete"&&cleanupOk?200:409,{ok:stage==="complete"&&cleanupOk,checks,failed_stage:stage==="complete"?null:stage,cleanup:cleanupOk?"accepted":"requires database review",message:stage==="complete"&&cleanupOk?"Synthetic partner sign-in and isolation checks passed. No real accounts, orders or emails.":"Test incomplete; report the failed stage. Do not repeatedly retry until cleanup is reviewed."});
};