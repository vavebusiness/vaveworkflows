'use strict';
const {createHash,randomBytes}=require('node:crypto');
const {renderPurchaseConfirmation}=require('./receipt.cjs');
const hash=x=>createHash('sha256').update(x).digest('hex');
const id=x=>typeof x==='string'&&/^[A-Z0-9]{8,36}$/.test(x);
const token=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{43}$/.test(x);
const email=x=>typeof x==='string'&&x.length<=254&&/^[^\s@,;<>]+@[^\s@,;<>]+$/.test(x);
const cents=x=>Number.isInteger(x)&&x>0&&x<=1000000;
const money=(m,n)=>cents(n)&&m?.currency_code==='USD'&&m?.value===(n/100).toFixed(2);
const sha=x=>hash(x);
const check=(condition,msg='Verification failed')=>{if(!condition)throw Error(msg)};
const live='https://api-m.paypal.com';
const canonical='https://vaveworkflows.netlify.app';
const payable='https://www.paypal.com';
const random=()=>randomBytes(32).toString('base64url');
const response=(status,data,headers={})=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers}});
const slugValid=s=>Object.hasOwn(require('./checksums.json'),s);
function release({env,origin,rpc,transport=fetch}){
 const E=env;
 check(E.VAVE_LIVE_CHECKOUT==='enabled'&&E.VAVE_DEPLOY_CONTEXT==='production'&&origin===canonical&&id(E.VAVE_LIVE_PAYPAL_MERCHANT)&&E.VAVE_LIVE_PAYPAL_CLIENT_ID&&E.VAVE_LIVE_PAYPAL_CLIENT_SECRET&&E.VAVE_LIVE_PAYPAL_WEBHOOK_ID&&E.VAVE_LIVE_BREVO_KEY&&email(E.VAVE_LIVE_RECEIPT_SENDER),'Live checkout disabled');
 const merchant=E.VAVE_LIVE_PAYPAL_MERCHANT;
 const fetchSafe=(url,options={})=>transport(url,{...options,redirect:'error',signal:AbortSignal.timeout(12000)});
 async function auth(){
  const r=await fetchSafe(live+'/v1/oauth2/token',{method:'POST',headers:{Authorization:'Basic '+Buffer.from(E.VAVE_LIVE_PAYPAL_CLIENT_ID+':'+E.VAVE_LIVE_PAYPAL_CLIENT_SECRET).toString('base64'),'Content-Type':'application/x-www-form-urlencoded'},body:'grant_type=client_credentials'});
  check(r.ok);const access=(await r.json()).access_token;check(typeof access==='string'&&access.length>0);
  return async(path,data,requestId)=>{
   const headers={Authorization:'Bearer '+access,Accept:'application/json'};
   if(data!==undefined){headers['Content-Type']='application/json';headers.Prefer='return=representation';if(requestId)headers['PayPal-Request-Id']=requestId}
   const r=await fetchSafe(live+path,{method:data===undefined?'GET':'POST',headers,body:data===undefined?undefined:JSON.stringify(data)});
   check(r.ok);return r.json();
  }
 }
 function unit(order,ref,providerId){
  check(order?.id===providerId&&order.intent==='CAPTURE'&&order.purchase_units?.length===1);
  const u=order.purchase_units[0];
  check(u.reference_id===ref.slug&&u.custom_id===ref.id&&u.payee?.merchant_id===merchant&&ref.merchant===merchant&&money(u.amount,ref.cents),'Order identity mismatch');return u;
 }
 function approval(order){
  const url=new URL(order.links?.find(x=>['approve','payer-action'].includes(x.rel))?.href);
  check(url.origin===payable&&!url.username&&!url.password&&url.searchParams.get('token')===order.id&&/^\/(checkoutnow|webscr)$/.test(url.pathname));
  return url.href;
 }
 async function create(s,slug,referral){
  check(slugValid(slug));
  const info=await rpc('stage',{session:hash(s),slug,merchant,referral:token(referral)?hash(referral):null});
  check(info&&info.state==='pending'&&info.merchant===merchant&&info.slug===slug&&cents(info.cents),'Item unavailable');
  const api=await auth();
  if(info.providerOrder){
   const o=await api('/v2/checkout/orders/'+info.providerOrder);unit(o,info,info.providerOrder);
   return {id:o.id,approval:approval(o)};
  }
  const made=await api('/v2/checkout/orders',{intent:'CAPTURE',purchase_units:[{reference_id:slug,custom_id:info.id,description:'Vave '+slug.replace(/-/g,' '),amount:{currency_code:'USD',value:(info.cents/100).toFixed(2)}}],payment_source:{paypal:{experience_context:{shipping_preference:'NO_SHIPPING',user_action:'PAY_NOW',return_url:origin+'/checkout-return.html',cancel_url:origin+'/checkout-return.html?cancelled=1'}}}},info.id);
  check(id(made.id));const o=await api('/v2/checkout/orders/'+made.id);unit(o,info,made.id);
  check(await rpc('attach',{id:info.id,session:hash(s),order:made.id})===true);
  return {id:made.id,approval:approval(made)};
 }
 async function receipt(order){
  const key=random();const j=await rpc('claim',{order,hash:hash(key)});
  if(!j)return;
  let message=null;
  try{
   check(email(j.buyer)&&slugValid(j.slug)&&cents(j.amountCents));
   const mail=renderPurchaseConfirmation({...j,downloadUrl:origin+'/download.html#token='+key},origin);
   const r=await fetchSafe('https://api.brevo.com/v3/smtp/email',{method:'POST',headers:{'api-key':E.VAVE_LIVE_BREVO_KEY,'Content-Type':'application/json'},body:JSON.stringify({sender:{name:'Vave Workflow Store',email:E.VAVE_LIVE_RECEIPT_SENDER},to:[{email:j.buyer}],subject:mail.subject,textContent:mail.textContent,htmlContent:mail.htmlContent,headers:{idempotencyKey:j.orderRef}})});
   if(r.status===201){const m=(await r.json()).messageId;if(typeof m==='string'&&m)message=m}
  }catch{}
  await rpc('finish',{order,lease:j.lease,outcome:message?'sent':'review',message});
 }
 async function reconcile(order,session,mayCapture,api){
  check(id(order));
  const ref=await rpc('lookup',{order,...(session?{session:hash(session)}:{})});check(ref,'Unknown order');
  if(['refunded','review','cancelled'].includes(ref.state))return;
  if(!api)api=await auth();
  const path='/v2/checkout/orders/'+order;let o=await api(path),u=unit(o,ref,order);
  if(o.status==='APPROVED'&&mayCapture&&ref.state==='pending'){
   try{await api(path+'/capture',{},hash('capture:'+ref.id).slice(0,32))}catch{}
   o=await api(path);u=unit(o,ref,order);
  }
  if(o.status==='VOIDED'&&ref.state==='pending'&&!ref.capture&&!u.payments?.captures?.length){
   check(await rpc('cancel',{order,merchant,slug:ref.slug,cents:ref.cents})===true,'Cancellation not verified');
   return {providerState:'VOIDED',canResume:false};
  }
  if(o.status!=='COMPLETED'||u.payments?.captures?.length!==1)return {providerState:o.status,canResume:ref.state==='pending'&&['CREATED','SAVED','PAYER_ACTION_REQUIRED'].includes(o.status)};
  const c=u.payments.captures[0];
  check(id(c.id)&&money(c.amount,ref.cents)&&c.final_capture===true&&(!ref.capture||ref.capture===c.id));
  const d=await api('/v2/payments/captures/'+c.id);
  check(d.id===c.id&&money(d.amount,ref.cents)&&d.final_capture===true&&(!d.supplementary_data?.related_ids?.order_id||d.supplementary_data.related_ids.order_id===order));
  if(ref.capture&&['REFUNDED','PARTIALLY_REFUNDED'].includes(d.status)){
   await rpc('adverse',{order,capture:c.id,event:'reconcile-'+c.id+'-'+d.status,kind:d.status==='REFUNDED'?'full_refund':'partial_refund'});return;
  }
  if(d.status!=='COMPLETED'||c.status!=='COMPLETED'||u.payments.refunds?.length)return;
  const buyer=o.payment_source?.paypal?.email_address||o.payer?.email_address;check(email(buyer),'Verified receipt address unavailable');
  const verdict=await rpc('paid',{order,capture:c.id,merchant,slug:ref.slug,cents:ref.cents,currency:'USD',buyer});
  if(['paid','duplicate'].includes(verdict))await receipt(order);
 }
 async function webhook(req,body){
  const e=JSON.parse(body);check(typeof e.id==='string'&&e.id.length<=100&&typeof e.event_type==='string');
  const signature={auth_algo:req.headers.get('paypal-auth-algo'),cert_url:req.headers.get('paypal-cert-url'),transmission_id:req.headers.get('paypal-transmission-id'),transmission_sig:req.headers.get('paypal-transmission-sig'),transmission_time:req.headers.get('paypal-transmission-time')};
  check(Object.values(signature).every(x=>typeof x==='string'&&x.length>0&&x.length<=1000));
  const cert=new URL(signature.cert_url);check(cert.protocol==='https:'&&['api.paypal.com','api-m.paypal.com'].includes(cert.hostname)&&!cert.username&&!cert.password&&!cert.port);
  const api=await auth();
  const verified=await api('/v1/notifications/verify-webhook-signature',{...signature,webhook_id:E.VAVE_LIVE_PAYPAL_WEBHOOK_ID,webhook_event:e});check(verified.verification_status==='SUCCESS');
  const v=e.resource||{},type=e.event_type;
  if(type==='CHECKOUT.ORDER.APPROVED'&&id(v.id)){await reconcile(v.id,null,true,api);return}
  if(type==='PAYMENT.CAPTURE.COMPLETED'){
   const o=v.supplementary_data?.related_ids?.order_id;check(id(o));await reconcile(o,null,false,api);return;
  }
  if(['PAYMENT.CAPTURE.REFUNDED','PAYMENT.CAPTURE.REVERSED','CUSTOMER.DISPUTE.CREATED'].includes(type)){
   let cap=v.supplementary_data?.related_ids?.capture_id;
   if(type==='PAYMENT.CAPTURE.REVERSED')cap=cap||v.id;
   if(type==='PAYMENT.CAPTURE.REFUNDED'&&!id(cap)){
    const link=v.links?.find(l=>l.rel==='up')?.href;
    if(link){const url=new URL(link);if(url.origin===live||url.origin==='https://api.paypal.com')cap=/^\/v2\/payments\/captures\/([A-Z0-9]{8,36})$/.exec(url.pathname)?.[1]}
   }
   if(type==='CUSTOMER.DISPUTE.CREATED'){
    const tx=v.disputed_transactions;
    check(Array.isArray(tx)&&tx.length===1);cap=tx[0].seller_transaction_id;
   }
   check(id(cap));const ref=await rpc('lookup_capture',{capture:cap});
   if(!ref){throw Error('Capture unavailable for reconciliation')}
   const d=await api('/v2/payments/captures/'+cap);check(d.id===cap);
   const kind=d.status==='REFUNDED'?'full_refund':d.status==='PARTIALLY_REFUNDED'?'partial_refund':type==='PAYMENT.CAPTURE.REFUNDED'?null:'dispute';check(kind,'Refund not yet verified');
   await rpc('adverse',{order:ref.order,capture:cap,event:e.id,kind});return;
  }
 }
 function cookie(req,name){const match=(req.headers.get('cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(name+'='));return match?.slice(name.length+1)}
 return async(req)=>{
  try{
   const u=new URL(req.url);check(u.origin===origin&&!u.search&&req.method==='POST');const body=await req.text();
   if(body.length>131072)return response(413,{error:'Request too large'});
   if(u.pathname==='/.netlify/functions/vave-payment-webhook'){await webhook(req,body);return response(200,{received:true})}
   check(req.headers.get('Origin')===origin);
   if(u.pathname==='/.netlify/functions/vave-release-download'){
    check(token(body));const z=await rpc('redeem',{hash:sha(body)});check(z?.filename&&/^[a-z0-9-]+\.zip$/.test(z.filename));
    const buf=Buffer.from(z.base64,'base64');check(hash(buf)===z.checksum&&require('./checksums.json')[z.filename.slice(0,-4)]===z.checksum);
    return new Response(buf,{headers:{'Content-Type':'application/zip','Content-Disposition':'attachment; filename="'+z.filename+'"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
   }
   check(u.pathname==='/.netlify/functions/vave-release-checkout'&&body.length<=4096);
   const data=JSON.parse(body),s=cookie(req,'vave_checkout');
   if(data.action==='catalog'){
    const r=await rpc('catalog');check(!r.enabled||r.merchant===merchant);const prior=token(s)?await rpc('session_state',{session:sha(s)}):null;return response(200,{enabled:r.enabled,products:r.products,prior});
   }
   if(data.action==='referral'&&data.consent===true){
    const r=random(),ok=await rpc('referral',{hash:sha(r),code:data.code,consent:true});
    return response(200,{accepted:ok===true},ok?{'Set-Cookie':'vave_ref='+r+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=2592000'}:{});
   }
   if(data.action==='session'){
    const prior=token(s)?await rpc('session_state',{session:sha(s)}):null;
    const session=token(s)&&!(data.newOrder===true&&prior&&['paid','refunded','cancelled'].includes(prior.state))?s:random();
    return response(200,{ready:true},{'Set-Cookie':'vave_checkout='+session+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=86400'});
   }
   if(data.action==='create'&&token(s)){
    const session=s;
    const result=await create(session,data.slug,data.referralConsent===true?cookie(req,'vave_ref'):null);
    return response(200,result,{'Set-Cookie':'vave_checkout='+session+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=86400'});
   }
   if(['status','inspect'].includes(data.action)&&token(s)&&id(data.id)){
    const provider=await reconcile(data.id,s,data.action==='status');const r=await rpc('status',{order:data.id,session:sha(s)});check(r);return response(200,{...r,canResume:r.payment==='pending'&&provider?.canResume===true});
   }
   if(data.action==='resume'&&token(s)&&id(data.id)){
    const ref=await rpc('lookup',{order:data.id,session:sha(s)});check(ref?.state==='pending');
    const api=await auth(),o=await api('/v2/checkout/orders/'+data.id);unit(o,ref,data.id);
    check(['CREATED','SAVED','PAYER_ACTION_REQUIRED'].includes(o.status));
    return response(200,{id:o.id,approval:approval(o)});
   }
   return response(400,{error:'Invalid request'});
  }catch{return response(req.url.endsWith('/.netlify/functions/vave-payment-webhook')?503:409,{error:'Unable to verify. Do not repeat payment before checking the original order.'})}
 };
}
module.exports={release};
