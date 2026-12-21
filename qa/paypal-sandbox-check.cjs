// Build-time check for the isolated payment preview. No order or payment is created.
// Never emit credentials, tokens or raw provider errors.
'use strict';

// Short-lived, read-only regression check. Never publish transaction or account data.
async function checkSample(token) {
  const base = 'https://api-m.sandbox.paypal.com';
  const get = async path => {
    const r = await fetch(base + path, {method:'GET', headers:{Authorization:'Bearer '+token},
      redirect:'error', signal:AbortSignal.timeout(10000)});
    return r.ok ? r.json() : null;
  };
  const start = '2026-12-20T20:47:00Z', end = '2026-12-20T20:49:00Z';
  const valid = id => typeof id === 'string' && /^[A-Z0-9]{8,36}$/.test(id);
  const dollar = a => a?.currency_code === 'USD' && a.value === '1.00';
  const windowOK = t => Date.parse(t) >= Date.parse(start) && Date.parse(t) <= Date.parse(end);
  const tx = await get('/v1/reporting/transactions?start_date='+start+'&end_date='+end+'&fields=transaction_info&page_size=100');
  let ids = (tx?.transaction_details || []).map(x=>x.transaction_info)
    .filter(x=>x?.transaction_status==='S' && dollar(x.transaction_amount) && windowOK(x.transaction_initiation_date))
    .map(x=>x.transaction_id);
  if(!ids.length) {
    const ev = await get('/v1/notifications/webhooks-events?start_time='+start+'&end_time='+end+'&event_type=PAYMENT.CAPTURE.COMPLETED');
    ids = (ev?.events || []).filter(x=>x.event_type==='PAYMENT.CAPTURE.COMPLETED' && windowOK(x.create_time)
      && dollar(x.resource?.amount)).map(x=>x.resource.id);
  }
  ids = [...new Set(ids)];
  if(ids.length!==1 || !valid(ids[0])) return false;
  const c = await get('/v2/payments/captures/'+ids[0]);
  if(!c || c.id!==ids[0] || !dollar(c.amount) || c.final_capture!==true || !windowOK(c.create_time)) return false;
  const up = c.links?.find(x=>x.rel==='up')?.href;
  const prefix = base+'/v2/checkout/orders/';
  const id = c.supplementary_data?.related_ids?.order_id || (up?.startsWith(prefix) && up.slice(prefix.length));
  if(!valid(id)) return false;
  const order = await get('/v2/checkout/orders/'+id);
  const u = order?.purchase_units?.length===1 && order.purchase_units[0];
  if(order?.id!==id || order.intent!=='CAPTURE' || order.status!=='COMPLETED' || u?.reference_id!=='VAVE-QA-SAMPLE'
    || u.description!=='Fictional Vave QA sample - no product' || !dollar(u.amount)
    || u.payments?.captures?.length!==1 || u.payments.captures[0].id!==c.id) return false;
  return c.status==='REFUNDED' ? 'reversed' : c.status==='COMPLETED' && 'verified';
}

async function check() {
  const env = process.env;
  if (env.CONTEXT !== 'deploy-preview' || env.REVIEW_ID !== '5') return;
  if (env.DEPLOY_PRIME_URL !== 'https://deploy-preview-5--vaveworkflows.netlify.app')
    return 'Sandbox check skipped outside the designated preview URL.';
  if (env.PAYPAL_ENV !== 'sandbox') return 'Sandbox mode is not enabled on this preview.';
  const id = env.PAYPAL_CLIENT_ID, secret = env.PAYPAL_CLIENT_SECRET;
  if (!id || !secret) return 'Sandbox settings were unavailable at build time. Check the preview configuration.';
  const res = await fetch('https://api-m.sandbox.paypal.com/v1/oauth2/token', {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + Buffer.from(id + ':' + secret).toString('base64'),
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: 'grant_type=client_credentials',
    redirect: 'error',
    signal: AbortSignal.timeout(12000)
  });
  if (res.status === 401 || res.status === 400)
    return 'PayPal Sandbox rejected authentication. Recheck the Client ID and Secret from the same sandbox app.';
  if (!res.ok) return 'PayPal Sandbox did not accept the build check. Retry in the protected test below.';
  const data = await res.json();
  if (typeof data.access_token !== 'string' || !data.access_token.length)
    throw new Error('Missing token.');
  if (Date.now() < Date.parse('2026-12-22T02:00:00Z')) {
    // A non-authenticated health check can wake the preview database. No table access.
    const url = env.SUPABASE_URL;
    if (/^https:\/\/[a-z]{20}\.supabase\.co\/?$/.test(url || '')) {
      await fetch(new URL('/auth/v1/health', url), {redirect:'error',signal:AbortSignal.timeout(8000)}).catch(()=>{});
    }
    const result = await checkSample(data.access_token).catch(()=>false);
    if(result==='reversed') return 'Fictional sample refund verified in PayPal Sandbox.';
    if(result==='verified') return 'Fictional sample capture verified in PayPal Sandbox.';
  }
  return 'PayPal Sandbox authentication passed. Sample lookup needs merchant confirmation.';
}

// Publish only a fixed test status on the sandbox page, never a provider response.
// A build-network outage should not prevent a protected runtime test.
check().catch(() => 'The build could not reach PayPal Sandbox. Retry in the protected test below.')
  .then(status => {
    if (!status) return;
    const fs = require('node:fs');
    const page = 'storefront/staging-payment-test.html';
    const html = fs.readFileSync(page, 'utf8');
    fs.writeFileSync(page, html.replace('</h1>', '</h1><p role="status">' + status + '</p>'));
  });
