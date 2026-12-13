"use strict";
const crypto=require("node:crypto");
const origin="https://deploy-preview-5--vaveworkflows.netlify.app";
const base="https://xxtltssqvjssollekzxq.supabase.co";
const headers={"Content-Type":"application/json","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"};
const out=(statusCode,body)=>({statusCode,headers,body:JSON.stringify(body)});
const eq=(a,b)=>typeof a==="string"&&typeof b==="string"&&crypto.timingSafeEqual(crypto.createHash("sha256").update(a).digest(),crypto.createHash("sha256").update(b).digest());
const expected={"viral-hook-lab":999,"carousel-reel-kit":1499,"content-repurposer":1999,"ai-youtube-studio":2499,"ai-lead-magnet-builder":2999,"ai-ugc-ad-studio":3499,"ai-lead-reply-assistant":3999};
async function get(path,key,extra={}){
 const r=await fetch(base+path,{headers:{apikey:key,Accept:"application/json",...extra},redirect:"error",signal:AbortSignal.timeout(8000)});
 if(!r.ok)throw Error("Database read unavailable");
 return r;
}
async function count(path,key){const r=await get(path,key,{Prefer:"count=exact",Range:"0-0"});const m=/\/(\d+)$/.exec(r.headers.get("content-range")||"");if(r.body)await r.body.cancel();if(!m)throw Error("Count unavailable");const n=Number(m[1]);if(!Number.isSafeInteger(n)||n<0)throw Error("Invalid count");return n;}
exports.handler=async event=>{
 if(event.httpMethod!=="POST")return out(405,{ok:false});
 if(process.env.PAYPAL_ENV!=="sandbox"||(process.env.CONTEXT&&process.env.CONTEXT!=="deploy-preview"))return out(403,{ok:false,message:"Preview only."});
 try{if(new URL(event.rawUrl).origin!==origin)return out(403,{ok:false,message:"Preview only."});}catch{return out(403,{ok:false,message:"Preview only."});}
 const access=process.env.VAVE_QA_ACCESS_TOKEN;
 if(typeof access!=="string"||access.length<32)return out(503,{ok:false,message:"QA access unavailable."});
 const supplied=Object.entries(event.headers||{}).find(([k])=>k.toLowerCase()==="x-vave-qa-token")?.[1];
 if(!eq(access,supplied))return out(403,{ok:false,message:"Test access denied."});
 if(event.body!=='{"action":"status"}')return out(400,{ok:false,message:"Invalid test request."});
 const key=process.env.SUPABASE_SECRET_KEY;
 if(process.env.SUPABASE_URL!==base||!key||!key.startsWith("sb_secret_"))return out(503,{ok:false,message:"Database credentials unavailable."});
 try{
 const [res,orders,partners]=await Promise.all([get("/rest/v1/products?select=slug,price_cents,currency,status,storage_path&limit=8",key),count("/rest/v1/orders?select=id&provider_order_id=like.qa-*",key),count("/rest/v1/affiliates?select=id&referral_code=like.qa-*",key)]);
 const rows=await res.json();if(!Array.isArray(rows)||rows.length!==7||new Set(rows.map(x=>x.slug)).size!==7||rows.some(x=>!Object.hasOwn(expected,x.slug)||x.price_cents!==expected[x.slug]||x.currency!=="USD"||x.status!=="draft"||x.storage_path!=="qa-release/"+x.slug+".zip"))return out(409,{ok:false,message:"Catalog does not match verified draft configuration."});
 return out(200,{ok:true,checked_at:new Date().toISOString(),products:rows.sort((a,b)=>a.price_cents-b.price_cents).map(x=>({slug:x.slug,price_cents:x.price_cents,status:x.status,package_mapped:true})),synthetic_orders:orders,synthetic_partners:partners,mode:"read_only_qa"});
 }catch{return out(502,{ok:false,message:"Read-only database check unavailable."});}
};