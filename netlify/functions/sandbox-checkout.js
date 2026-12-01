// Test-only endpoint. No live API endpoint, orders, captures, or file delivery.
const headers={"Content-Type":"application/json","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"};
const json=(status,body)=>({statusCode:status,headers,body:JSON.stringify(body)});
exports.handler=async(event)=>{
 if(event.httpMethod!=="POST")return json(405,{ok:false,message:"POST required."});
 if(process.env.PAYPAL_ENV!=="sandbox")return json(403,{ok:false,message:"Checkout tests disabled for this deploy."});
 let body;
 try{body=JSON.parse(event.body||"{}");}catch{return json(400,{ok:false,message:"Invalid request."});}
 if(body.action==="simulate"){
   return json(200,{ok:true,mode:"simulation",product:"Vave Content Repurposer",amount_cents:1999,currency:"USD",affiliate_commission_cents:1199,message:"Simulated order only. No money was charged, no order was stored, and no file was released."});
 }
 if(body.action==="database"){
  const url=process.env.SUPABASE_URL, key=process.env.SUPABASE_SECRET_KEY;
  if(url!=="https://xxtltssqvjssollekzxq.supabase.co"||!key||!key.startsWith("sb_secret_"))return json(503,{ok:false,message:"Database test credentials unavailable or invalid."});
  try{
   const response=await fetch(url+"/rest/v1/products?select=price_cents,status&slug=eq.content-repurposer&limit=1",{
    headers:{apikey:key,Accept:"application/json"},
    redirect:"error",signal:AbortSignal.timeout(10000)
   });
   if(!response.ok)return json(502,{ok:false,message:"Database connection failed. Verify the Supabase preview settings."});
   const rows=await response.json();
   if(!Array.isArray(rows)||rows.length!==1||rows[0].price_cents!==1999||rows[0].status!=="draft")return json(409,{ok:false,message:"Database reached, but the draft product record did not match the test."});
   return json(200,{ok:true,mode:"database",message:"Supabase authenticated. Draft product verified at $19.99. No payment, order or download created."});
  }catch{return json(502,{ok:false,message:"Database test connection unavailable."});}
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
