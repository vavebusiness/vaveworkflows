'use strict';
const {createHash,randomUUID,randomBytes,timingSafeEqual}=require('node:crypto');
const {renderPurchaseConfirmation}=require('./purchase-confirmation');
const hash=x=>createHash('sha256').update(x).digest('hex');
const base='https://api-m.sandbox.paypal.com',supabase='https://xxtltssqvjssollekzxq.supabase.co';
const mailbox='vaveworkflows@gmail.com', item='VAVE-QA-REPURPOSER', price={currency_code:'USD',value:'19.99'};
const valid=id=>typeof id==='string'&&/^[A-Z0-9]{8,36}$/.test(id);
const money=a=>a?.currency_code==='USD'&&a?.value==='19.99';
const must=(x,msg)=>{if(!x)throw Error(msg||'Verification failed')};
const json=(n,x)=>new Response(JSON.stringify(x),{status:n,headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
function integrated({env,origin,rpc,transport=fetch}){
 const {VAVE_QA_ACCESS_TOKEN:gate,PAYPAL_CLIENT_ID:id,PAYPAL_CLIENT_SECRET:secret,BREVO_API_KEY:key}=env;
 must(/^https:\/\/deploy-preview-[1-9][0-9]*--vaveworkflows\.netlify\.app$/.test(origin)&&env.PAYPAL_ENV==='sandbox'&&gate?.length>=32&&id&&secret&&key,'Preview configuration unavailable');
 const request=(url,options)=>transport(url,{...options,redirect:'error',signal:AbortSignal.timeout(10000)});
 if(!rpc){
  must(env.SUPABASE_URL===supabase&&env.SUPABASE_SECRET_KEY?.startsWith('sb_secret_'),'Supabase configuration unavailable');
  rpc=async(action,data={})=>{
   const r=await request(supabase+'/rest/v1/rpc/vave_qa_integrated_checkout',{method:'POST',headers:{apikey:env.SUPABASE_SECRET_KEY,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({p_action:action,p_data:data})});
   must(r.ok,'Database verification unavailable');return r.json();
  };
 }
 async function authorize(){
  const r=await request(base+'/v1/oauth2/token',{method:'POST',headers:{Authorization:'Basic '+Buffer.from(id+':'+secret).toString('base64'),'Content-Type':'application/x-www-form-urlencoded'},body:'grant_type=client_credentials'});
  must(r.ok,'Sandbox authentication failed');const token=(await r.json()).access_token;must(typeof token==='string'&&token.length);
  return async(path,body,rid)=>{
   const headers={Authorization:'Bearer '+token,Accept:'application/json'};
   if(body)Object.assign(headers,{'PayPal-Request-Id':rid,'Content-Type':'application/json',Prefer:'return=representation'});
   const r=await request(base+path,{method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined});
   must(r.ok,'Sandbox request failed');return r.json();
  }
 }
 function unit(o,order,merchant){
  must(o?.id===order&&o.intent==='CAPTURE'&&o.purchase_units?.length===1);
  const u=o.purchase_units[0];
  must(u.reference_id===item&&money(u.amount)&&valid(u.payee?.merchant_id)&&(!merchant||u.payee.merchant_id===merchant),'Order amount or merchant mismatch');
  return u;
 }
 async function create(){
  must((await rpc('ready'))?.ready,'Catalog unavailable');
  const api=await authorize();
  const o=await api('/v2/checkout/orders',{intent:'CAPTURE',purchase_units:[{reference_id:item,description:'Vave Content Repurposer (sandbox test)',amount:price}],payment_source:{paypal:{experience_context:{
   shipping_preference:'NO_SHIPPING',user_action:'PAY_NOW',return_url:origin+'/sandbox-checkout-qa.html?approved=1',cancel_url:origin+'/sandbox-checkout-qa.html?cancelled=1'}}}},randomUUID());
  must(valid(o.id));const u=unit(await api('/v2/checkout/orders/'+o.id),o.id);
  const link=new URL(o.links?.find(l=>['approve','payer-action'].includes(l.rel))?.href);
  must(link.origin==='https://www.sandbox.paypal.com'&&!link.username&&!link.password&&link.searchParams.get('token')===o.id);
  must((await rpc('stage',{order:o.id,merchant:u.payee.merchant_id}))?.staged,'Test order could not be registered');
  return {id:o.id,approval:link.href};
 }
 async function receipt(order){
  const token=randomBytes(32).toString('base64url');
  const job=await rpc('claim',{order,hash:hash(token)});
  if(!job)return;
  let outcome='review',message=null;
  try{
   must(job.slug==='content-repurposer'&&job.amountCents===1999&&job.currency==='USD');
   const mail=renderPurchaseConfirmation({...job,downloadUrl:origin+'/sandbox-download.html#token='+token},origin);
   const r=await request('https://api.brevo.com/v3/smtp/email',{method:'POST',headers:{'api-key':key,'Content-Type':'application/json'},body:JSON.stringify({
    sender:{name:'Vave Workflow Store',email:mailbox},to:[{email:mailbox}],
    subject:'[SANDBOX] '+mail.subject,headers:{idempotencyKey:job.orderRef},
    textContent:'SANDBOX TEST. No money charged.\n'+mail.textContent,
    htmlContent:mail.htmlContent.replace('Your workflow is ready.','Sandbox purchase receipt').replace('Thank you for your purchase.','Sandbox test only. No money charged.')
   })});
   if(r.status===201){message=(await r.json()).messageId;if(typeof message==='string'&&message)outcome='sent'}
   else if(r.status===429)outcome='rejected';
  }catch{}
  await rpc('finish',{order,lease:job.lease,outcome,message});
 }
 async function verify(order){
  must(valid(order),'Invalid order');
  const state=await rpc('inspect',{order});must(state,'Unknown sandbox order');
  if(state.payment==='refunded')return rpc('status',{order});
  const api=await authorize(),path='/v2/checkout/orders/'+order;
  let o=await api(path),u=unit(o,order,state.merchant);
  if(o.status==='APPROVED'&&state.payment==='pending'){
   try{await api(path+'/capture',{},'vaveqa-'+order)}catch{}
   o=await api(path);u=unit(o,order,state.merchant);
  }
  must(o.status==='COMPLETED'&&u.payments?.captures?.length===1,'Buyer approval or capture pending');
  const c=u.payments.captures[0];must(valid(c.id)&&money(c.amount)&&c.final_capture===true&&(!state.capture||state.capture===c.id));
  const d=await api('/v2/payments/captures/'+c.id);
  must(d.id===c.id&&money(d.amount)&&d.final_capture===true&&(!d.supplementary_data?.related_ids?.order_id||d.supplementary_data.related_ids.order_id===order));
  if(d.status==='REFUNDED'&&state.capture===c.id){
   await rpc('refund',{order,capture:c.id});
   return rpc('status',{order});
  }
  must(d.status==='COMPLETED'&&c.status==='COMPLETED'&&!u.payments.refunds?.length,'Capture not fully paid');
  must(['queued','duplicate'].includes(await rpc('capture',{order,merchant:state.merchant,capture:c.id})),'Capture not recorded');
  await receipt(order);
  return rpc('status',{order});
 }
 return async function handle(req){
  const u=new URL(req.url);if(req.method!=='POST'||u.origin!==origin||req.headers.get('Origin')!==origin||u.search)return json(403,{error:'Preview only'});
  if(u.pathname==='/.netlify/functions/sandbox-checkout-download'){
   if(req.headers.get('content-type')!=='text/plain')return json(404,{});
   try{
    const token=await req.text();must(/^[\w-]{43}$/.test(token));
    const z=await rpc('redeem',{hash:hash(token)});must(z?.filename==='content-repurposer.zip');
    const body=Buffer.from(z.base64,'base64');must(hash(body)===require('./checksums.json')['content-repurposer']);
    return new Response(body,{headers:{'Content-Type':'application/zip','Content-Disposition':'attachment; filename="content-repurposer.zip"','Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}});
   }catch{return json(404,{error:'Download unavailable'})}
  }
  const supplied=req.headers.get('x-vave-qa-token')||'';
  if(u.pathname!=='/.netlify/functions/sandbox-checkout'||!timingSafeEqual(Buffer.from(hash(gate),'hex'),Buffer.from(hash(supplied),'hex')))return json(403,{error:'QA access denied'});
  try{
   const body=await req.text();if(body.length>256)return json(400,{});
   const x=JSON.parse(body);
   if(x.action==='ready'&&Object.keys(x).length===1){
    must((await rpc('ready'))?.ready,'Catalog unavailable');await authorize();
    const br=await request('https://api.brevo.com/v3/account',{headers:{'api-key':key}});
    must(br.ok,'Brevo authentication failed');
    return json(200,{ready:true,paypal:'sandbox',database:'ready',email:'authenticated',recipient:mailbox});
   }
   if(x.action==='create'&&Object.keys(x).length===1)return json(200,await create());
   if(x.action==='verify'&&Object.keys(x).length===2)return json(200,await verify(x.id));
   return json(400,{});
  }catch(e){return json(409,{error:['Catalog unavailable','Brevo authentication failed','Sandbox authentication failed','Database verification unavailable','Buyer approval or capture pending','Capture not fully paid','Unknown sandbox order','Order amount or merchant mismatch'].includes(e?.message)?e.message:'Unable to verify. Check the same order before retrying.'})}
 }
}
module.exports={integrated};
