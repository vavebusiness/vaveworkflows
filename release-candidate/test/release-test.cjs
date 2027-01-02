'use strict';
const fs=require('node:fs'),{Pool}=require('pg'),assert=require('node:assert/strict'),{createHash,randomBytes}=require('node:crypto');
const {release}=require('../../netlify/lib/vave-release/checkout.cjs');
const catalog=require('../catalog.json'),checksums=require('../../netlify/lib/vave-release/checksums.json');
const sha=x=>createHash('sha256').update(x).digest('hex');const token=()=>randomBytes(32).toString('base64url');
assert.ok(process.env.VAVE_PRIVATE_PACKAGE_DIR,'Set the private ZIP directory');assert.equal(process.env.PGHOST,'127.0.0.1');assert.match(process.env.PGDATA,/^\/tmp\/vave-qa-\w{8}\/cluster$/);
const root=new Pool({max:1}),service=new Pool({options:'-c role=service_role -c statement_timeout=6000',max:8});
const read=p=>fs.readFileSync(p,'utf8');
const rpc=async(action,d={})=>(await service.query('select public.vave_release_rpc($1,$2::jsonb) as result',[action,JSON.stringify(d)])).rows[0].result;
const origin='https://vaveworkflows.netlify.app',seller='MERCHANT0001';
const env={VAVE_LIVE_CHECKOUT:'enabled',VAVE_DEPLOY_CONTEXT:'production',VAVE_LIVE_PAYPAL_MERCHANT:seller,VAVE_LIVE_PAYPAL_CLIENT_ID:'fixture',VAVE_LIVE_PAYPAL_CLIENT_SECRET:'fixture',VAVE_LIVE_PAYPAL_WEBHOOK_ID:'fixture',VAVE_LIVE_BREVO_KEY:'fixture',VAVE_LIVE_RECEIPT_SENDER:'store@example.invalid'};
const orders=new Map(),captures=new Map(),sessions=new Map(),emails=[];let n=100,signature='SUCCESS',mailStatus=201,authCalls=0;
async function transport(url,opts){
 const u=new URL(url),out=(d,status=200)=>Response.json(d,{status});
 if(u.origin==='https://api.brevo.com'){
  emails.push(JSON.parse(opts.body));return out({messageId:'email-'+emails.length},mailStatus);
 }
 assert.equal(u.origin,'https://api-m.paypal.com');
 if(u.pathname==='/v1/oauth2/token'){authCalls++;return out({access_token:'fixture'})}
 if(u.pathname==='/v1/notifications/verify-webhook-signature')return out({verification_status:signature});
 if(u.pathname==='/v2/checkout/orders'){
  const o=JSON.parse(opts.body);o.id='ORDER'+(++n);o.status='CREATED';o.purchase_units[0].payee={merchant_id:seller};
  o.links=[{rel:'approve',href:'https://www.paypal.com/checkoutnow?token='+o.id}];orders.set(o.id,o);return out(o);
 }
 const a=u.pathname.split('/'),key=a[4];
 if(a[2]==='payments')return out(captures.get(key));
 const o=orders.get(key);if(a[5]==='capture'){
  assert.ok(opts.headers['PayPal-Request-Id'].length<=38);
  const u=o.purchase_units[0],c={id:'CAP'+o.id,amount:{...u.amount},final_capture:true,status:'COMPLETED'};
  u.payments={captures:[c]};captures.set(c.id,c);o.status='COMPLETED';o.payment_source.paypal.email_address='buyer@example.invalid';
  // Provider may complete a capture even if the network response is lost.
  throw Error('Lost capture response');
 }
 return out(o);
}
async function setup(){
 await root.query(read('fixture.sql'));await root.query(read('stage-files.sql'));
 for(const p of catalog){
  const {id}=(await root.query('insert into public.products(slug,title,price_cents) values($1,$2,$3) returning id',[p.slug,p.title,p.price_cents])).rows[0];
  const zip=fs.readFileSync(require('node:path').join(process.env.VAVE_PRIVATE_PACKAGE_DIR,p.slug+'.zip'));assert.equal(sha(zip),checksums[p.slug]);
  await root.query('insert into vave_qa.customer_packages(version_key,product_id,slug,archive,checksum) values($1,$2,$3,$4,$5)',['customer-20261217',id,p.slug,zip,sha(zip)]);
 }
 await root.query(read('../release.sql'));await root.query(read('../operator.sql'));await root.query(read('../partners.sql'));await root.query(read('../cancellation.sql'));
}
async function main(){
 await setup();
 assert.throws(()=>release({env:{...env,VAVE_DEPLOY_CONTEXT:'deploy-preview'},origin,rpc,transport}));
 assert.throws(()=>release({env:{...env,VAVE_LIVE_CHECKOUT:'disabled'},origin,rpc,transport}));
 assert.throws(()=>release({env,origin:'https://other.invalid',rpc,transport}));
 assert.equal((await rpc('catalog')).enabled,false);
 for(const role of ['anon','authenticated']){
  assert.equal((await root.query("select has_function_privilege($1,'public.vave_release_rpc(text,jsonb)','execute') as v",[role])).rows[0].v,false);
 }
 assert.equal((await root.query("select has_table_privilege('service_role','vave_release.gate','update') as v")).rows[0].v,false);
 const route=release({env,origin,rpc,transport}),endpoint='/.netlify/functions/vave-release-checkout';
 const post=(obj,session='',ref='')=>route(new Request(origin+endpoint,{method:'POST',headers:{Origin:origin,Cookie:'vave_checkout='+session+'; vave_ref='+ref},body:JSON.stringify(obj)}));
 const dl=t=>route(new Request(origin+'/.netlify/functions/vave-release-download',{method:'POST',headers:{Origin:origin},body:t}));
 const event=(e)=>route(new Request(origin+'/.netlify/functions/vave-payment-webhook',{method:'POST',headers:{'paypal-auth-algo':'SHA256withRSA','paypal-cert-url':'https://api.paypal.com/v1/notifications/certs/TEST','paypal-transmission-id':'fixture','paypal-transmission-sig':'fixture','paypal-transmission-time':'fixture'},body:JSON.stringify(e)}));
 assert.equal((await post({action:'create',slug:'content-repurposer'},token())).status,409);assert.equal(authCalls,0);
 // LOCAL ONLY: enable fixture merchant, catalog + one fictional partner.
 await root.query("update vave_release.gate set new_sales=true,merchant='MERCHANT0001';update vave_release.packages set enabled=true;insert into vave_release.partners(subject,display_name,code,payout_email,enabled,status) values('11111111-1111-4111-8111-111111111111','QA Partner','qa-partner','partner@example.invalid',true,'approved')");
 console.log('PASS disabled release, seven checksum-pinned archives, service-role permissions and preview/live separation');
 const referral=await post({action:'referral',code:'qa-partner',consent:true});
 const ref=/vave_ref=([\w-]{43})/.exec(referral.headers.get('set-cookie'))[1];
 let last;
 for(const p of catalog){
  const s=token();const created=await (await post({action:'create',slug:p.slug,referralConsent:true},s,ref)).json();
  assert.ok(created.id,JSON.stringify(created));const o=orders.get(created.id);sessions.set(o.id,s);
  assert.equal(o.purchase_units[0].amount.value,(p.price_cents/100).toFixed(2));
  const repeat=await (await post({action:'create',slug:p.slug,referralConsent:true},s,ref)).json();assert.equal(repeat.id,created.id);
  assert.equal((await post({action:'status',id:o.id},token())).status,409);
  assert.equal((await (await post({action:'status',id:o.id},s)).json()).payment,'pending');
  o.status='APPROVED';const u=o.purchase_units[0];u.payee.merchant_id='WRONGSELLER';assert.equal((await post({action:'status',id:o.id},s)).status,409);u.payee.merchant_id=seller;
  const v=u.amount.value;u.amount.value='1.00';assert.equal((await post({action:'status',id:o.id},s)).status,409);u.amount.value=v;
  const r=await (await post({action:'status',id:o.id},s)).json();assert.equal(r.payment,'paid',JSON.stringify(r));assert.equal(r.receipt,'sent');
  const before=emails.length;await post({action:'status',id:o.id},s);assert.equal(emails.length,before);
  assert.deepEqual(emails.at(-1).to,[{email:'buyer@example.invalid'}]);
  const t=emails.at(-1).textContent.match(/#token=([\w-]{43})/)[1];
  const ds=await Promise.all([dl(t),dl(t)]);assert.equal(ds.filter(x=>x.ok).length,1);
  assert.equal(sha(Buffer.from(await ds.find(x=>x.ok).arrayBuffer())),checksums[p.slug]);
  const {cents}= (await root.query('select c.cents from vave_release.commissions c join vave_release.orders o on o.id=c.oid where o.provider_order=$1',[o.id])).rows[0];
  assert.equal(cents,Math.round(p.price_cents*.6));last={o,s};
 }
 console.log('PASS all seven checkout selections, seller/price/session validation, one receipt, affiliate 60%, exact one-use ZIPs');
 const {o,s}=last,cap=captures.get('CAP'+o.id),e={id:'REFUND0001',event_type:'PAYMENT.CAPTURE.REFUNDED',resource:{supplementary_data:{related_ids:{capture_id:cap.id}}}};
 cap.status='REFUNDED';signature='FAILURE';assert.equal((await event(e)).status,503);
 assert.equal((await rpc('lookup',{order:o.id})).state,'paid');
 signature='SUCCESS';assert.equal((await event(e)).status,200);assert.equal((await event(e)).status,200);
 assert.equal((await rpc('lookup',{order:o.id})).state,'refunded');
 assert.equal((await root.query('select c.state from vave_release.commissions c join vave_release.orders o on o.id=c.oid where o.provider_order=$1',[o.id])).rows[0].state,'void');
 // Checkout without referral, approved webhook, ambiguous Brevo, refund before redemption.
 const session=token();const newOrder=await (await post({action:'create',slug:'content-repurposer',referralConsent:false},session,ref)).json();
 orders.get(newOrder.id).status='APPROVED';mailStatus=503;
 const approved={id:'APPROVED0002',event_type:'CHECKOUT.ORDER.APPROVED',resource:{id:newOrder.id}};
 assert.equal((await event(approved)).status,200);assert.equal((await rpc('status',{order:newOrder.id,session:sha(session)})).receipt,'review');
 const before=emails.length;await event(approved);assert.equal(emails.length,before);
 assert.equal((await root.query('select count(*)::int n from vave_release.commissions c join vave_release.orders o on o.id=c.oid where o.provider_order=$1',[newOrder.id])).rows[0].n,0);
 const newCap=captures.get('CAP'+newOrder.id);newCap.status='PARTIALLY_REFUNDED';
 assert.equal((await event({id:'PARTIAL0001',event_type:'PAYMENT.CAPTURE.REFUNDED',resource:{supplementary_data:{related_ids:{capture_id:newCap.id}}}})).status,200);
 const link=emails.at(-1).textContent.match(/#token=([\w-]{43})/)[1];assert.equal((await dl(link)).ok,false);
 console.log('PASS signed webhook, duplicate refund, approval recovery, no-consent commission absent, partial-refund hold and ambiguous email no resend');
 
 const first=[...orders.values()][0],oldOrder=(await root.query('select id from vave_release.orders where provider_order=$1',[first.id])).rows[0].id;
 assert.equal((await root.query("select has_function_privilege('service_role','vave_release.operator_reissue(uuid,text)','execute') as yes")).rows[0].yes,false);
 assert.equal((await root.query("select vave_release.operator_reissue($1,'Verified customer request for a replacement link') as yes",[oldOrder])).rows[0].yes,true);
 mailStatus=201; // Reconciliation is still required; no mail is sent by the operator action itself.
 const beforeManual=emails.length;await root.query("select vave_release.operator_approve_commission($1,'Verified sale and approved referral attribution')",[oldOrder]);
 assert.equal(emails.length,beforeManual);
 const retried=await (await post({action:'status',id:first.id},sessions.get(first.id))).json();assert.equal(retried.receipt,'sent');assert.equal(emails.length,beforeManual+1);
 const replacement=emails.at(-1).textContent.match(/#token=([\w-]{43})/)[1];assert.equal(sha(Buffer.from(await (await dl(replacement)).arrayBuffer())),checksums[catalog[0].slug]);
 assert.equal((await dl(replacement)).ok,false);
 // Simulated earlier verified sale in disposable DB only. Manual payout ledger, no provider transfer.
 await root.query("update vave_release.orders set verified=vave_release.operator_cutoff()-interval '1 day' where id=$1",[oldOrder]);
 const prepared=(await root.query("select vave_release.operator_prepare('Reviewed biweekly eligible balances') as n")).rows[0].n;
 assert.equal(prepared,1);
 const payout=(await root.query('select id,cents,partner,cutoff from vave_release.payouts')).rows[0];
 assert.equal(payout.cents,String(Math.round(catalog[0].price_cents*.6)));
 assert.equal((await root.query("select vave_release.operator_prepare('Reviewed biweekly eligible balances') as n")).rows[0].n,0);
 assert.equal((await root.query("select vave_release.operator_payout($1,'review',null,'Checked destination and current amount') as result",[payout.id])).rows[0].result,'review');
 assert.equal((await root.query("select vave_release.operator_payout($1,'paid','TESTTX000001','Verified fictional provider transfer record') as result",[payout.id])).rows[0].result,'paid');
 assert.equal((await root.query("select vave_release.operator_payout($1,'paid','TESTTX000001','Verified fictional provider transfer record') as result",[payout.id])).rows[0].result,'duplicate');
 const firstCap=captures.get('CAP'+first.id);firstCap.status='REFUNDED';
 assert.equal((await event({id:'POSTPAYOUT0001',event_type:'PAYMENT.CAPTURE.REFUNDED',resource:{supplementary_data:{related_ids:{capture_id:firstCap.id}}}})).status,200);
 assert.equal((await root.query('select vave_release.operator_due($1,$2) as due',[payout.partner,payout.cutoff])).rows[0].due,String(-Number(payout.cents)));
 console.log('PASS operator-only receipt recovery, biweekly no-minimum payout ledger, duplicate prevention and negative refund adjustment (simulated only)');

 
 const {partner}=require('../../netlify/lib/vave-release/partner.cjs');
 const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222';
 const keyA='fixture.partner.A.invalid',keyB='fixture.partner.B.invalid';
 const pEnv={VAVE_LIVE_PARTNERS:'enabled',VAVE_LIVE_SUPABASE_URL:'https://xxtltssqvjssollekzxq.supabase.co',VAVE_LIVE_SUPABASE_KEY:'sb_secret_fixture'};
 const transportPartner=async(url,opts)=>{
  if(url.endsWith('/auth/v1/user')){
   const k=opts.headers.Authorization;const sub=k==='Bearer '+keyA?A:k==='Bearer '+keyB?B:null;
   return sub?Response.json({id:sub,email:'partner'+sub[0]+'@example.invalid',email_confirmed_at:'2026-12-28',role:'authenticated'}):Response.json({},{status:401});
  }
  const v=JSON.parse(opts.body);const r=await service.query('select public.vave_release_partner_rpc($1,$2,$3) as data',[v.p_subject,v.p_action,JSON.stringify(v.p_data)]);return Response.json(r.rows[0].data);
 };
 const pRoute=partner({env:pEnv,context:'production',transport:transportPartner});
 const report=(k,body)=>pRoute(new Request(origin+'/.netlify/functions/vave-release-partner',{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+k},body:JSON.stringify(body)}));
 assert.equal((await report('bad-token',{action:'report'})).status,401);
 let b=(await (await report(keyB,{action:'apply',name:'Partner B',subject:A})).json()).partner;assert.equal(b,null);
 await root.query('update vave_release.gate set partner_applications=true');
 b=(await (await report(keyB,{action:'apply',name:'Partner B',subject:A,email:'wrong@example.invalid'})).json()).partner;assert.deepEqual(b,{status:'pending'});
 const a=(await (await report(keyA,{action:'report'})).json()).partner;assert.ok(a.sales.length>0);assert.equal(a.code,'qa-partner');assert.ok(!JSON.stringify(a).includes('buyer@example.invalid'));
 const bp=(await root.query('select id,payout_email from vave_release.partners where subject=$1',[B])).rows[0];assert.equal(bp.payout_email,'partner2@example.invalid');
 assert.equal((await root.query("select vave_release.operator_partner($1,'approve','Verified fictional partner and payout destination') as ok",[bp.id])).rows[0].ok,true);
 b=(await (await report(keyB,{action:'report',subject:A})).json()).partner;assert.deepEqual(b.sales,[]);assert.deepEqual(b.payouts,[]);assert.notEqual(b.code,a.code);
 await root.query("select vave_release.operator_partner($1,'suspend','Testing existing session revocation')",[bp.id]);
 assert.deepEqual((await (await report(keyB,{action:'report'})).json()).partner,{status:'suspended'});
 assert.equal((await root.query("select has_function_privilege('authenticated','public.vave_release_partner_rpc(uuid,text,jsonb)','execute') as allowed")).rows[0].allowed,false);
 console.log('PASS partner applications disabled by default, verified identity binding, private reports, no cross-partner or buyer data, owner approval and revocation');


 // New cancellation/recovery checks using only mocked provider facts.
 const cancelSession=token(),cancelOrder=await (await post({action:'create',slug:'content-repurposer'},cancelSession)).json();
 const pending=orders.get(cancelOrder.id);
 assert.equal((await post({action:'resume',id:pending.id},token())).status,409);
 const resumed=await (await post({action:'resume',id:pending.id},cancelSession)).json();assert.equal(resumed.id,pending.id);
 const inspected=await (await post({action:'inspect',id:pending.id},cancelSession)).json();assert.equal(inspected.payment,'pending');assert.equal(inspected.canResume,true);
 const sameCookie=(await post({action:'session',newOrder:true},cancelSession)).headers.get('set-cookie');assert.ok(sameCookie.includes(cancelSession));
 pending.status='APPROVED';
 const beforeInspect=captures.size;await post({action:'inspect',id:pending.id},cancelSession);assert.equal(captures.size,beforeInspect);
 pending.status='VOIDED';
 const voided=await (await post({action:'inspect',id:pending.id},cancelSession)).json();assert.equal(voided.payment,'cancelled');assert.equal(voided.canResume,false);
 assert.equal((await post({action:'resume',id:pending.id},cancelSession)).status,409);
 assert.equal((await post({action:'status',id:pending.id},cancelSession)).status,200);
 assert.ok(!(await post({action:'session',newOrder:true},cancelSession)).headers.get('set-cookie').includes(cancelSession));
 assert.equal((await root.query('select count(*)::int n from vave_release.jobs j join vave_release.orders o on o.id=j.oid where o.provider_order=$1',[pending.id])).rows[0].n,0);
 assert.equal((await root.query('select count(*)::int n from vave_release.commissions c join vave_release.orders o on o.id=c.oid where o.provider_order=$1',[pending.id])).rows[0].n,0);
 assert.ok((await post({action:'session',newOrder:true},session)).headers.get('set-cookie').includes(session));
 const retry=token();await rpc('stage',{session:sha(retry),slug:'viral-hook-lab',merchant:seller});
 assert.equal((await (await post({action:'catalog'},retry)).json()).prior.order,null);
 const restored=await (await post({action:'create',slug:'viral-hook-lab'},retry)).json();assert.ok(restored.id);
 assert.equal((await (await post({action:'create',slug:'viral-hook-lab'},retry)).json()).id,restored.id);
 console.log('PASS cancel-return inspect does not capture, same-order resume, verified void closes order, no receipt/commission, review blocks new session, unattached-order recovery');
 assert.equal((await root.query('select count(*)::int n from public.orders')).rows[0].n,0);
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>Promise.all([root.end(),service.end()]));
