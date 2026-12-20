// Build-time check for the isolated payment preview. No order or payment is created.
// Never emit credentials, tokens or raw provider errors.
'use strict';
async function check() {
  const env = process.env;
  if (env.CONTEXT !== 'deploy-preview' || env.REVIEW_ID !== '5') return;
  if (env.BRANCH !== 'qa-preview-recovery' || env.PAYPAL_ENV !== 'sandbox')
    throw new Error('Expected the sandbox preview configuration.');
  const id = env.PAYPAL_CLIENT_ID, secret = env.PAYPAL_CLIENT_SECRET;
  if (!id || !secret) throw new Error('Missing sandbox configuration.');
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
  if (!res.ok) throw new Error('Sandbox authentication unavailable.');
  const data = await res.json();
  if (typeof data.access_token !== 'string' || !data.access_token.length)
    throw new Error('Missing token.');
  console.log('PayPal sandbox authentication passed. No transaction attempted.');
}
check().catch(() => {
  console.error('PayPal sandbox preflight failed. Check preview settings or retry later.');
  process.exitCode = 1;
});
