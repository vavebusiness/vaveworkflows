// Test-only endpoint. No live API endpoint, orders, captures, or file delivery.
const headers={"Content-Type":"application/json","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"};
const json=(status,body)=>({statusCode:status,headers,body:JSON.stringify(body)});
exports.handler=async(event)=>{
 if(event.httpMethod!=="POST")return json(405,{ok:false,message:"POST required."});
 if(process.env.PAYPAL_ENV!=="sandbox")return json(403,{ok:false,message:"Checkout tests disabled for this deploy."});
 if(typeof event.body!=="string"||event.body.length>2048)return json(400,{ok:false,message:"Invalid request."});
 let body;
 try{body=JSON.parse(event.body);}catch{return json(400,{ok:false,message:"Invalid request."});}
 if(!body||typeof body!=="object"||Array.isArray(body)||typeof body.action!=="string"||Object.keys(body).some(k=>k!=="action"))return json(400,{ok:false,message:"Invalid request."});
 if(body.action==="simulate"){
   return json(200,{ok:true,mode:"simulation",product:"Vave Content Repurposer",amount_cents:1999,currency:"USD",affiliate_commission_cents:1199,message:"Simulated order only. No money was charged, no order was stored, and no file was released."});
 }
 if(body.action==="database"){
  const url=process.env.SUPABASE_URL, key=process.env.SUPABASE_SECRET_KEY;
  if(url!=="https://xxtltssqvjssollekzxq.supabase.co"||!key||!key.startsWith("sb_secret_"))return json(503,{ok:false,message:"Database test credentials unavailable or invalid."});
  const expected={"viral-hook-lab":999,"carousel-reel-kit":1499,"content-repurposer":1999,"ai-youtube-studio":2499,"ai-lead-magnet-builder":2999,"ai-ugc-ad-studio":3499,"ai-lead-reply-assistant":3999};
  try{
   const response=await fetch(url+"/rest/v1/products?select=slug,price_cents,currency,status&order=price_cents.asc&limit=100",{
    headers:{apikey:key,Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(10000)
   });
   if(!response.ok)return json(502,{ok:false,message:"Database connection failed. Verify the Supabase preview settings."});
   const rows=await response.json();
   const matches=Array.isArray(rows)&&rows.length===7&&new Set(rows.map(row=>row.slug)).size===7&&rows.every(row=>Object.hasOwn(expected,row.slug)&&row.price_cents===expected[row.slug]&&row.status==="draft"&&row.currency==="USD");
   if(!matches)return json(409,{ok:false,message:"Database reached, but the seven draft catalog records did not match the test."});
   return json(200,{ok:true,mode:"database",message:"Supabase authenticated. All seven draft products, USD prices and statuses verified. No payment, order or download created.",verified_products:7});
  }catch{return json(502,{ok:false,message:"Database test connection unavailable."});}
 }
 // Only the fixed, harmless QA archive may be signed. No user-selected file paths.
 if(body.action==="delivery"){
  const url=process.env.SUPABASE_URL, key=process.env.SUPABASE_SECRET_KEY;
  const file="products/vave-delivery-test.zip";
  if(url!=="https://xxtltssqvjssollekzxq.supabase.co"||!key||!key.startsWith("sb_secret_"))return json(503,{ok:false,message:"Database test credentials unavailable or invalid."});
  try{
   const publicCheck=await fetch(url+"/storage/v1/object/public/"+file,{redirect:"error",signal:AbortSignal.timeout(8000)});
   if(![400,401,403,404].includes(publicCheck.status))return json(409,{ok:false,message:"Private storage check did not pass."});
   const sample=await fetch(url+"/storage/v1/object/authenticated/"+file,{headers:{apikey:key},redirect:"error",signal:AbortSignal.timeout(8000)});
   if(!sample.ok)return json(502,{ok:false,message:"Unable to retrieve the QA sample."});
   const bytes=Buffer.from(await sample.arrayBuffer());
   const hash=require("node:crypto").createHash("sha256").update(bytes).digest("hex");
   if(bytes.length!==251||hash!=="33210bf74861a1ec0737cc70f2d6a7e5651a4d8897f6286f91082de34a968d07")return json(409,{ok:false,message:"QA sample contents do not match. No download issued."});
   const response=await fetch(url+"/storage/v1/object/sign/"+file,{method:"POST",headers:{apikey:key,"Content-Type":"application/json"},body:JSON.stringify({expiresIn:120}),redirect:"error",signal:AbortSignal.timeout(8000)});
   if(!response.ok)return json(502,{ok:false,message:"Could not create a temporary sample download."});
   const data=await response.json();
   if(typeof data.signedURL!=="string")return json(502,{ok:false,message:"No signed sample URL received."});
   const link=new URL(data.signedURL.startsWith("/object/sign/")?"/storage/v1"+data.signedURL:data.signedURL,url);
   if(link.origin!==url||link.pathname!=="/storage/v1/object/sign/"+file||!link.searchParams.get("token"))return json(502,{ok:false,message:"Invalid sample URL."});
   link.searchParams.set("download","vave-delivery-test.zip");
   const proof=await fetch(link,{redirect:"error",signal:AbortSignal.timeout(8000)});
   if(!proof.ok)return json(502,{ok:false,message:"Signed sample retrieval failed."});
   const verified=Buffer.from(await proof.arrayBuffer());
   if(verified.length!==251||require("node:crypto").createHash("sha256").update(verified).digest("hex")!==hash)return json(409,{ok:false,message:"Signed sample did not match."});
   return json(200,{ok:true,mode:"delivery",message:"Private sample verified. Temporary download created. No paid product or real order involved.",download_url:link.toString(),expires_in:120});
  }catch{return json(502,{ok:false,message:"Sample delivery test unavailable."});}
 }
 if(body.action!=="check")return json(400,{ok:false,message:"Unknown test action."});
 const id=process.env.PAYPAL_CLIENT_ID, secret=process.env.PAYPAL_CLIENT_SECRET;
 if(!id||!secret||id==="disabled"||secret==="disabled")return json(503,{ok:false,message:"Sandbox credentials unavailable in this deploy."});
 try{
  const response=await fetch("https://api-m.sandbox.paypal.com/v1/oauth2/token",{
    method:"POST",
    headers:{"Authorization":"Basic "+Buffer.from(id+":"+secret).toString("base64"),"Content-Type":"application/x-www-form-urlencoded","Accept":"application/json"},
    body:"grant_type=client_credentials",signal:AbortSignal.timeout(10000)
  });
  if(!response.ok)return json(502,{ok:false,message:"Sandbox credential check failed. Confirm the test values in Netlify."});
  const result=await response.json();
  if(typeof result.access_token!=="string"||!result.access_token)return json(502,{ok:false,message:"Sandbox did not return a valid token."});
  return json(200,{ok:true,mode:"sandbox",message:"Sandbox credentials authenticated. No payment or order created."});
 }catch{return json(502,{ok:false,message:"Sandbox connection unavailable. Retry later."});}
};
