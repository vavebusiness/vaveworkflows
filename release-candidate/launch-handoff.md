# Vave Workflow Store — final launch handoff

Updated 2027-01-02. Target public launch: Tuesday, 2027-01-05 (Europe/Belgrade), after supervised production verification. Owner confirmed USD, provided merchant ID privately, reported completing Live PayPal and Netlify setup, and approved a production deployment with sales disabled and preparation of a $19.99 Content Repurposer live checkout test. No charge or public sales activation approved by this deployment decision. No activation or creator outreach is implied by this document. Live credentials and provider behavior are not independently verified yet.

## Owner tasks (one session)

- Owner reports configuring production PayPal and these production-only Netlify values for the Live app: `VAVE_LIVE_PAYPAL_CLIENT_ID`, `VAVE_LIVE_PAYPAL_CLIENT_SECRET`, `VAVE_LIVE_PAYPAL_MERCHANT`, `VAVE_LIVE_PAYPAL_WEBHOOK_ID`. Verify the account is eligible for real payments and the registered country and business information are correct.
- USD confirmed for launch on 2027-01-02. All seven priced packages and checkout QA use USD; no currency change is required.
- Owner confirms all seven launch candidates completed QA; previous Make connection inspection issues resolved. Do not repeat the two development-scenario checks merely because recent execution records were absent.
- Confirm buyer-facing support, refund policy, privacy/consent, legal requirements, and affiliate conditions. Confirm receipt sending identity and payout procedure.
- Approve public release, live checkout, affiliate applications and newsletter separately; authorize the exact live test charge before it is made.

## Deployment sequence (owner approval required)

2027-01-02 recheck: seven package checksums verified, zero orders and partners, merchant configured and verified against the owner-provided ID, sales and partner gates closed. Latest preview deployment ready. The remaining launch work is live readiness verification and supervised activation, not repeated sandbox QA.

1. Verify checkout candidate commit and deploy, database grants and checksums, all seven customer package versions, and Make QA evidence. Keep `new_sales=false`, `partner_applications=false` and products disabled.
2. Verify server-only production variables already exist or securely configure them in Netlify: PayPal above plus `VAVE_LIVE_BREVO_KEY`, `VAVE_LIVE_RECEIPT_SENDER`, `VAVE_LIVE_SUPABASE_URL` and `VAVE_LIVE_SUPABASE_KEY`; for partner portal `VAVE_AUTH_PUBLISHABLE_KEY`. Never place secrets in GitHub, chat, or storefront.
3. Verify production webhook registered against `https://vaveworkflows.netlify.app/.netlify/functions/vave-payment-webhook` for CHECKOUT.ORDER.APPROVED, PAYMENT.CAPTURE.COMPLETED, PAYMENT.CAPTURE.REFUNDED, PAYMENT.CAPTURE.REVERSED and CUSTOMER.DISPUTE.CREATED. Review provider verification results; use actual provider facts only.
4. After explicit disabled-deploy approval (received 2027-01-02), enable the approved build with `VAVE_RELEASE_BUILD_APPROVED=YES` and deploy the candidate. Keep database sales closed. Verify production routes and no public package or partner report access. Set checkout runtime enable only through authorized release procedure; credential values are frozen per deploy, so redeploy after setting them.
5. Set the verified merchant in the private gate and enable **only the selected test product**, with new sales opened for an explicitly authorized supervised live purchase. Do not advertise until payment capture, receipt, ZIP download and order ledger are confirmed. If testing a refund, independently verify the refund and revocation before further rollout.
6. On successful supervised test, enable the remaining approved packages. Check final pricing, mobile checkout, order return and support paths. Enable partner applications and one invited/approved test account only after owner approval; verify its own-only report and consent-based attribution. Newsletter welcome automation currently targets a QA list: review the actual live list, double/explicit consent and unsubscribe behavior before enabling. Newsletter and creator promotion are not required for the first sale.
7. Announce only after the above is confirmed. Start with creators who specifically asked to be notified or review a product; no mass campaign or unapproved claims. Confirm the public URL, correct product, recipient and personal context. Never send the customer archive as a general public link.

## Rollback / operating rules

- If checkout or receipt fails, close the database new-sales gate and disable product purchasing. Keep existing order retrieval/webhooks available where safe; do not automatically disable their runtime if it would strand paid buyers. Never repeat a payment before verifying the original order.
- For pending checkout, resume the same PayPal order. Browser cancellation is not proof of a void; only verified provider VOIDED can close it. Ambiguous payment stays pending/review, with support handling.
- The owner console is at `release-candidate/operator-console.html` (outside the storefront). Download/open it locally and use the authenticated Supabase SQL Editor to run reviewed queries. It generates no payment requests; SQL and identity/transfer checks remain owner-controlled.
- Receipt recovery: verify buyer and provider email status, queue replacement via owner action, then recheck the original order or resend its original signed completion event from PayPal. Never send a private ZIP in an unverified support email.
- Partner payout: every two weeks, no minimum; the verified approved balance is the basis. Prepare ledger, review destination and balance, make manual authorized transfer in PayPal, then record only the independently verified reference. Hold ambiguous transfers under review. Refunds invalidate or adjust balances. Automated payouts are not enabled.

## Creator onboarding drafts — do not send before approval

### A. Creator already waiting to review
Subject: Vave Workflow Store is live — your workflow preview

Hi [First name],

Vave Workflow Store is now live. I wanted to follow up because you mentioned you would be interested in checking out our workflows.

Based on your audience, I think [specific workflow] could be a good fit. It helps [verified use case] and comes with a Make blueprint, setup instructions, and sample inputs.

You can take a look here: [verified product page URL].

If you'd like to review it for your audience, let me know. Our affiliate program offers a 60% commission on eligible attributed sales, and I can help you get set up with your own referral link.

Thanks,
Lazar
Vave Workflow Store

### B. Creator who asked about the partner program
Subject: Your Vave affiliate access

Hi [First name],

Our store is live, and we're opening the affiliate program for creators who want to recommend workflows relevant to their audience.

You earn 60% on eligible, attributed sales. Your own referral link and reporting are available once your account has been approved. Eligible balances are reviewed on a biweekly schedule, with no minimum payout.

Apply here: [verified live partner portal URL].

If you tell me which workflow fits your audience best, I'll help you prepare a suitable demonstration.

Thanks,
Lazar
Vave Workflow Store

### C. Newsletter launch (only confirmed subscribers; approved sender, unsubscribe link)
Subject: Vave Workflow Store is live

We've launched Vave Workflow Store — a collection of seven ready-made Make workflows for creators and small teams.

Explore content repurposing, hook writing, carousel planning, YouTube publishing drafts, ad concepts, lead magnets and lead replies. Each package comes with an importable blueprint and practical instructions. Outputs are drafts that need human review; paid service accounts and API usage are separate.

Explore the workflows: [verified live store URL]

Thanks for being here,
Vave Workflow Store

[Provider-managed unsubscribe link]

## Evidence requirements

Keep a record of the confirmed production deploy, provider transaction ID and result, receipt provider status, download checksum, commission/refund state where applicable, gate switches and approved audience. Keep secrets out of the record. No campaign is activated and no real transaction occurs as a result of these drafts.
