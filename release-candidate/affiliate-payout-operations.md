# Affiliate payout operations — proposed defaults
This is a release-candidate operations runbook, not an active payout system. No real balances or payments exist.
 
## Commission calculation
- The established rate is 60% on a qualifying attributed sale. Current staging ledger uses gross product price in USD cents (before any applicable adjustments). Use the final captured product amount after discounts, excluding taxes if separately charged, once the owner has confirmed that basis.
- Round to nearest cent per order, then sum the integer cent amounts. Do not calculate commissions from click counts or pending/cancelled captures.
- Create exactly one commission per verified completed capture and one uniquely approved affiliate. Refunded and invalid sales are ineligible. Record full reversals; partial refunds and post-payout adjustments need explicit implementation and test before activation.
- Keep pending, approved, reversed and paid amounts distinct. A pending commission is not available cash.
 
## Proposed payout cadence for review
- Monthly payout batch, with a 30-day hold after verified capture to allow for reversals; suggested $25 minimum transferable balance. Carry smaller balances forward. These two timing/threshold settings are proposals, not active or promised.
- Before any batch: reconcile payment captures and refunds; compare order-level ledger totals to each dashboard; exclude disputed/refunded sales and duplicates; verify the recipient's own payout account through the provider.
- Show the exact total and currency to the owner before any transfer. Pay only using the eligible supported provider account, never manually bypass a provider restriction.
- Store payout provider references and timestamps, not credentials or complete payment details. Avoid duplicate payouts using a unique batch and recipient key. After payment, independently verify provider status before marking paid. 
- For a later refund after payout: retain original ledger, record a separate negative adjustment; do not silently modify prior transfer records. Pause unsettled amounts during disputes.
 
## Release tests still required
Two authenticated partner reports passed staging isolation on 16 Dec. The seven SKU 60% calculations and full synthetic refund reversals passed previously in staging. Before production enablement, test actual captured orders, partial refunds, post-payout adjustments, payout failures/retries and dashboard reconciliation. No production enrollment or referral links should be issued before verified production attribution.
