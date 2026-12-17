# Affiliate payout operations — proposed defaults
This is a release-candidate operations runbook, not an active payout system. No real balances or payments exist.
 
## Commission calculation
- The established rate is 60% on a qualifying attributed sale. Current staging ledger uses gross product price in USD cents (before any applicable adjustments). Use the final captured product amount after discounts, excluding taxes if separately charged, once the owner has confirmed that basis.
- Round to nearest cent per order, then sum the integer cent amounts. Do not calculate commissions from click counts or pending/cancelled captures.
- Create exactly one commission per verified completed capture and one uniquely approved affiliate. Refunded and invalid sales are ineligible. Record full reversals; partial refunds and post-payout adjustments need explicit implementation and test before activation.
- Keep pending, approved, reversed and paid amounts distinct. A pending commission is not available cash.
 
## Proposed payout cadence for review
- No store minimum. Include every positive eligible balance. No blanket 30-day hold.
- Recommended schedule for review is every 14 days. Monthly remains an option. Neither schedule is active.
- Reserve the 60% commission as soon as a qualifying sale is captured. Keep it separate from money available for reinvestment. Deduct fees and allow for reversals before budgeting the store share.
- Include only cleared, undisputed amounts. Track any provider hold separately and recheck it for the next batch. Do not release the reserved commission for spending.
- Reconcile captures, refunds and order totals against the dashboard. Verify payout destinations, exclude duplicates and group eligible amounts by affiliate and currency.
- If PayPal enables Payouts, prepare one batch for owner approval via the API or a file upload. Confirm available funding covers the batch and provider fees. If access is unavailable, leave unsent amounts pending for manual review.
- Test a $0.01 eligible balance, repeated runs, held funds clearing, duplicate events and partial batch failure. Reconcile uncertain transfers before retrying any recipient.
- Show the exact total and currency to the owner before any transfer. Pay only using the eligible supported provider account, never manually bypass a provider restriction.
- Store payout provider references and timestamps, not credentials or complete payment details. Avoid duplicate payouts using a unique batch and recipient key. After payment, independently verify provider status before marking paid. 
- For a later refund after payout: retain original ledger, record a separate negative adjustment; do not silently modify prior transfer records. Pause unsettled amounts during disputes.
 
## Release tests still required
Two authenticated partner reports passed staging isolation on 16 Dec. The seven SKU 60% calculations and full synthetic refund reversals passed previously in staging. Before production enablement, test actual captured orders, partial refunds, post-payout adjustments, payout failures/retries and dashboard reconciliation. No production enrollment or referral links should be issued before verified production attribution.
