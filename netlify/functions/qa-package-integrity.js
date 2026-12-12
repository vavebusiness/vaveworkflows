"use strict";
// Read-only, fixed release-candidate integrity test. No purchase, signed URL,
// arbitrary file lookup, credentials, file bytes or database writes in response.
const manifest=[["content-repurposer",8035,"df915b18cc96aa7bca4fdc1eba19ea03e4220c34f7b35778106f420a5d8d30a5"],["viral-hook-lab",8260,"d75e4a72b9a5cbc4fcbbd74871bdea661f2b6ab4fb94f20a4fa6870c8c0e6261"],["carousel-reel-kit",7140,"f5106b6e17f8f05808c13a58e858653bb73a7b8b72d90461f080e6ba1f15a8cc"],["ai-youtube-studio",7606,"577970c27b600e4dad1195d3b765c718d920854648e76a3c4dbda892652d9abc"],["ai-ugc-ad-studio",8534,"d5f7e41e215f06384c8e02fc481c659e94963ff36d39061e91ccbb44945cff29"],["ai-lead-magnet-builder",7369,"484ca75571cca5f34a16b95e953b240bbaabc5ac9e6c2f8b64a24d759605e09c"],["ai-lead-reply-assistant",8420,"0ea2418527580bc57beca876658194e80526e93552d010aa113e8f2007c3520c"]];
const base="https://xxtltssqvjssollekzxq.supabase.co";
const headers={"Content-Type":"application/json","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"};
const json=(statusCode,body)=>({statusCode,headers,body:JSON.stringify(body)});
async function checkOne([slug,size,hash],key){
 const path="products/qa-release/"+slug+".zip";
 try{
  const publicCheck=await fetch(base+"/storage/v1/object/public/"+path,{redirect:"error",signal:AbortSignal.timeout(7000)});
  if(publicCheck.body)await publicCheck.body.cancel();
  if(![400,401,403,404].includes(publicCheck.status))return {slug,status:"privacy_unverified"};
  const response=await fetch(base+"/storage/v1/object/authenticated/"+path,{headers:{apikey:key},redirect:"error",signal:AbortSignal.timeout(7000)});
  if(!response.ok||!response.body){if(response.body)await response.body.cancel();return {slug,status:"private_read_failed"};}
  const reader=response.body.getReader();let total=0;const digest=require("node:crypto").createHash("sha256");
  try{while(true){const {value,done}=await reader.read();if(done)break;total+=value.byteLength;if(total>size){await reader.cancel();return {slug,status:"size_mismatch"};}digest.update(value);}}
  finally{reader.releaseLock();}
  if(total!==size)return {slug,status:"size_mismatch"};
  if(digest.digest("hex")!==hash)return {slug,status:"checksum_mismatch"};
  return {slug,status:"verified"};
 }catch{return {slug,status:"check_unavailable"};}
}
exports.handler=async(event)=>{
 if(event.httpMethod!=="POST")return json(405,{ok:false});
 if(process.env.PAYPAL_ENV!=="sandbox"||(process.env.CONTEXT&&process.env.CONTEXT!=="deploy-preview"))return json(403,{ok:false,message:"Preview only."});
 if(event.body!=='{"action":"verify"}')return json(400,{ok:false,message:"Invalid test request."});
 const key=process.env.SUPABASE_SECRET_KEY;
 if(process.env.SUPABASE_URL!==base||!key||!key.startsWith("sb_secret_"))return json(503,{ok:false,message:"Preview database credentials unavailable."});
 const results=await Promise.all(manifest.map(row=>checkOne(row,key)));
 const verified=results.filter(row=>row.status==="verified").length;
 return json(verified===manifest.length?200:409,{ok:verified===manifest.length,verified,total:manifest.length,results});
};
