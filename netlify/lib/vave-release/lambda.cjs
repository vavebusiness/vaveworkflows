'use strict';
const context=require('./context.cjs'),{release}=require('./checkout.cjs');
const origin='https://vaveworkflows.netlify.app',dbOrigin='https://xxtltssqvjssollekzxq.supabase.co';
const fail=()=>({statusCode:503,headers:{'Content-Type':'application/json','Cache-Control':'no-store'},body:'{"error":"Checkout remains disabled"}'});
module.exports=path=>async event=>{
 if(context!=='production'||process.env.VAVE_LIVE_CHECKOUT!=='enabled')return fail();
 try{
  const headers=new Headers(event.headers||{});
  const url=event.rawUrl?new URL(event.rawUrl):new URL('https://'+headers.get('host')+path);
  if(url.origin!==origin||url.pathname!==path||url.search||event.httpMethod!=='POST')return fail();
  if(process.env.VAVE_LIVE_SUPABASE_URL!==dbOrigin||!process.env.VAVE_LIVE_SUPABASE_KEY?.startsWith('sb_secret_'))return fail();
  const rpc=async(action,d={})=>{
   const r=await fetch(dbOrigin+'/rest/v1/rpc/vave_release_rpc',{method:'POST',headers:{apikey:process.env.VAVE_LIVE_SUPABASE_KEY,'Content-Type':'application/json'},body:JSON.stringify({action,d}),redirect:'error',signal:AbortSignal.timeout(10000)});
   if(!r.ok)throw Error('Database unavailable');return r.json();
  };
  const body=event.isBase64Encoded?Buffer.from(event.body||'','base64'):event.body||'';
  const res=await release({env:{...process.env,VAVE_DEPLOY_CONTEXT:context},origin,rpc})(new Request(url,{method:'POST',headers,body}));
  const binary=res.headers.get('content-type')==='application/zip';
  return {statusCode:res.status,headers:Object.fromEntries(res.headers),body:binary?Buffer.from(await res.arrayBuffer()).toString('base64'):await res.text(),isBase64Encoded:binary};
 }catch{return fail()}
};
