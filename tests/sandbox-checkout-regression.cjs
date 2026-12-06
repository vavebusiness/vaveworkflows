"use strict";
const fs=require("node:fs");
const path=require("node:path");
function regressionCases(){
 const env={PAYPAL_ENV:"sandbox",SUPABASE_URL:"https://xxtltssqvjssollekzxq.supabase.co",SUPABASE_SECRET_KEY:"sb_secret_mock",PAYPAL_CLIENT_ID:"disabled",PAYPAL_CLIENT_SECRET:"disabled"};
 const rows=Object.entries({"viral-hook-lab":999,"carousel-reel-kit":1499,"content-repurposer":1999,"ai-youtube-studio":2499,"ai-lead-magnet-builder":2999,"ai-ugc-ad-studio":3499,"ai-lead-reply-assistant":3999}).map(([slug,price_cents])=>({slug,price_cents,currency:"USD",status:"draft"}));
 const request=action=>({httpMethod:"POST",body:JSON.stringify({action})});
 return [
 ["production gate",{...env,PAYPAL_ENV:"disabled"},request("database"),null,403,0],
 ["missing environment",{...env,PAYPAL_ENV:undefined},request("simulate"),null,403,0],
 ["GET rejected",env,{httpMethod:"GET"},null,405,0],
 ["malformed JSON",env,{httpMethod:"POST",body:"{"},null,400,0],
 ["null JSON",env,{httpMethod:"POST",body:"null"},null,400,0],
 ["array JSON",env,{httpMethod:"POST",body:"[]"},null,400,0],
 ["oversized body",env,{httpMethod:"POST",body:"x".repeat(2049)},null,400,0],
 ["unknown action",env,request("unrecognized"),null,400,0],
 ["arbitrary file path rejected",env,{httpMethod:"POST",body:JSON.stringify({action:"delivery",path:"private.zip"})},null,400,0],
 ["missing sandbox credentials",env,request("check"),null,503,0],
 ["invalid database host",{...env,SUPABASE_URL:"https://example.invalid"},request("database"),null,503,0],
 ["invalid database key",{...env,SUPABASE_SECRET_KEY:"invalid"},request("delivery"),null,503,0],
 ["seven draft records",env,request("database"),rows,200,1],
 ["wrong price",env,request("database"),rows.map((x,i)=>i?x:{...x,price_cents:1}),409,1],
 ["wrong currency",env,request("database"),rows.map((x,i)=>i?x:{...x,currency:"EUR"}),409,1],
 ["wrong state",env,request("database"),rows.map((x,i)=>i?x:{...x,status:"archived"}),409,1],
 ["missing record",env,request("database"),rows.slice(1),409,1],
 ["duplicated record",env,request("database"),[...rows.slice(1),rows[1]],409,1],
 ["provider unavailable",env,request("database"),"failed",502,1],
 ["simulation never calls provider",env,request("simulate"),null,200,0]
 ];
}
async function runRegression(source){
 const results=[];
 for(const [name,env,event,reply,expected,callsExpected] of regressionCases()){
  let calls=0;const fakeFetch=async(url,options)=>{calls++;if(!url.startsWith("https://xxtltssqvjssollekzxq.supabase.co/rest/v1/products?")||options.headers.apikey!=="sb_secret_mock")throw Error("Unexpected network destination");return {ok:reply!=="failed",json:async()=>reply};};
  const exports={};const mockAbort={timeout:()=>undefined};
  const build=new Function("exports","process","fetch","AbortSignal","require","Buffer",source);
  build(exports,{env},fakeFetch,mockAbort,()=>{throw Error("Unexpected dependency")},undefined);
  const response=await exports.handler(event);const data=JSON.parse(response.body);
  const passed=response.statusCode===expected&&calls===callsExpected&&(name!=="seven draft records"||data.verified_products===7)&&(name!=="simulation never calls provider"||data.mode==="simulation");
  results.push({name,passed,status:response.statusCode,calls});
 }
 return results;
}
(async()=>{const source=fs.readFileSync(path.join(__dirname,"../netlify/functions/sandbox-checkout.js"),"utf8");const results=await runRegression(source);for(const r of results)console.log((r.passed?"PASS ":"FAIL ")+r.name+" ("+r.status+")");console.log(results.filter(r=>r.passed).length+"/"+results.length+" passed");if(results.some(r=>!r.passed))process.exitCode=1;})().catch(e=>{console.error(e);process.exitCode=1;});
