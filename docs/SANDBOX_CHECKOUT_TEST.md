# Vave checkout sandbox foundation

This branch contains a development-only connectivity check and simulated order.
It cannot create or capture real orders; it never stores orders or releases paid files.
The function refuses all requests unless PAYPAL_ENV is exactly sandbox.
The only provider URL is api-m.sandbox.paypal.com.
No credentials are stored in source. Never paste them in chat or GitHub.

Deploy as a separate Netlify preview, not the live app. Open /checkout-test.html.
Test connection first, then simulate an order. A passing simulation is not a real provider payment test.
The Netlify live-app values must remain disabled. Do not merge or activate production checkout.
Live merchant setup, account eligibility, required verification and actual payment integration
must be handled by an eligible adult seller account holder before any real transactions.
