// Build-time check for the isolated payment preview. No order or payment is created.
// Never emit credentials, tokens or raw provider errors.
'use strict';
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
  return 'PayPal Sandbox authentication passed at build time. A buyer test is still needed.';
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
