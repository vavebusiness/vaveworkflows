'use strict';
const origin='https://vaveworkflows.netlify.app',db='https://xxtltssqvjssollekzxq.supabase.co';
const response=(status,data)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
function partner({env,context,transport=fetch}){
 return async req=>{
  if(context!=='production'||env.VAVE_LIVE_PARTNERS!=='enabled'||env.VAVE_LIVE_SUPABASE_URL!==db||!env.VAVE_LIVE_SUPABASE_KEY?.startsWith('sb_secret_'))return response(503,{error:'Partner portal unavailable'});
  try{
   const u=new URL(req.url),auth=req.headers.get('Authorization')||'';
   if(u.origin!==origin||u.pathname!=='/.netlify/functions/vave-release-partner'||u.search||req.method!=='POST'||req.headers.get('Origin')!==origin)return response(403,{error:'Access denied'});
   if(!/^Bearer [A-Za-z0-9_.-]{20,8000}$/.test(auth))return response(401,{error:'Sign in required'});
   const body=await req.text();if(body.length>2048)return response(413,{error:'Request too large'});
   const input=JSON.parse(body);if(!['apply','report'].includes(input.action))return response(400,{error:'Invalid action'});
   // Ask Auth to validate the session; never trust a subject or role supplied by the browser.
   const userRes=await transport(db+'/auth/v1/user',{headers:{apikey:env.VAVE_LIVE_SUPABASE_KEY,Authorization:auth},redirect:'error',signal:AbortSignal.timeout(10000)});
   if(!userRes.ok)return response(401,{error:'Sign in required'});
   const user=await userRes.json();
   if(user.role!=='authenticated'||!user.email_confirmed_at||typeof user.id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(user.id))return response(403,{error:'Confirmed account required'});
   const r=await transport(db+'/rest/v1/rpc/vave_release_partner_rpc',{method:'POST',headers:{apikey:env.VAVE_LIVE_SUPABASE_KEY,'Content-Type':'application/json'},body:JSON.stringify({p_subject:user.id,p_action:input.action,p_data:input.action==='apply'?{name:input.name,email:user.email}:{}}),redirect:'error',signal:AbortSignal.timeout(10000)});
   if(!r.ok)return response(503,{error:'Partner portal unavailable'});return response(200,{partner:await r.json()});
  }catch{return response(409,{error:'Unable to verify account'})}
 };
}
module.exports={partner};
