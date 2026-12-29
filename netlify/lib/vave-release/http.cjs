'use strict';
const context=require('./context.cjs'),{release}=require('./checkout.cjs');
const origin='https://vaveworkflows.netlify.app',dbOrigin='https://xxtltssqvjssollekzxq.supabase.co';
const fail=()=>Response.json({error:'Checkout remains disabled'},{status:503,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
module.exports=path=>async req=>{
 if(context!=='production'||process.env.VAVE_LIVE_CHECKOUT!=='enabled')return fail();
 try{
  const url=new URL(req.url);
  if(url.origin!==origin||url.pathname!==path||url.search||req.method!=='POST')return fail();
  if(process.env.VAVE_LIVE_SUPABASE_URL!==dbOrigin||!process.env.VAVE_LIVE_SUPABASE_KEY?.startsWith('sb_secret_'))return fail();
  const rpc=async(action,d={})=>{
   const r=await fetch(dbOrigin+'/rest/v1/rpc/vave_release_rpc',{method:'POST',headers:{apikey:process.env.VAVE_LIVE_SUPABASE_KEY,'Content-Type':'application/json'},body:JSON.stringify({action,d}),redirect:'error',signal:AbortSignal.timeout(10000)});
   if(!r.ok)throw Error('Database unavailable');return r.json();
  };
  return await release({env:{...process.env,VAVE_DEPLOY_CONTEXT:context},origin,rpc})(req);
 }catch{return fail()}
};
