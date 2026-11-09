# Billing go-live checklist

The billing code is complete and deployed: geo-routed checkout (Safepay for Pakistan, Polar for everyone else, Lemon Squeezy as fallback), signed webhooks, receipts, and a pricing page that shows "launching soon" until at least one provider is configured. Turning the business on is only account setup plus environment variables. Work through this list top to bottom; every step has a "how to know it worked".

## 1. Polar (primary, USD, Merchant of Record)

Setup walkthrough with screenshots-level detail: [POLAR-SETUP.md](POLAR-SETUP.md).

- [ ] Create the products: polar.sh → your org → Products → **Cortex Pro Monthly** ($5/mo) and **Cortex Pro Annual** ($50/yr). Copy both product ids.
- [ ] Create the API token (Settings → API), scope includes `checkouts:write`.
- [ ] Add the webhook (Settings → Webhooks → Add endpoint):
      URL `https://cortex.scrutinies.dev/api/billing/webhook/polar`, format **Raw**, events: order created / paid / refunded, subscription created / active / updated / canceled / revoked. Copy the secret (shown once).
- [ ] Set in Vercel (Production environment): `POLAR_ACCESS_TOKEN`, `POLAR_PRODUCT_ID_MONTHLY`, `POLAR_PRODUCT_ID_ANNUAL`, `POLAR_MODE=live`, `POLAR_WEBHOOK_SECRET`.
- [ ] **How to know it worked:** redeploy, open the pricing page from a non-PK IP (or a VPN), Buy Pro → Polar checkout opens with the right price → complete with a real card → the workspace shows Pro (`/api/billing/status` returns `plan: "pro"`) → the receipt email arrives → Polar dashboard shows the subscription → refund yourself from the dashboard and confirm the account drops back to free (this also tests the webhook's revoke path).

## 2. Safepay (Pakistan, PKR: cards, JazzCash, Easypaisa)

- [ ] Business account approved on getsafepay.com (live mode requires their KYC; sandbox works immediately).
- [ ] Dashboard → Developers → copy the **secret key** (`ss_pk_…`) and configure the webhook: URL `https://cortex.scrutinies.dev/api/billing/webhook/safepay`, copy the webhook secret.
- [ ] Set in Vercel: `SAFEPAY_SECRET_KEY`, `SAFEPAY_MODE=live` (start `sandbox`, flip to `live` when approved), `SAFEPAY_WEBHOOK_SECRET`.
- [ ] **How to know it worked:** pricing page from a Pakistani IP → Buy Pro → Safepay tracker with JazzCash/Easypaisa/card options at PKR 1,500/mo (PKR 15,000/yr annual) → pay with a real JazzCash account → webhook flips the account to Pro within a minute → refund from the Safepay dashboard and confirm the downgrade.

## 3. Lemon Squeezy (fallback, only if you still want it)

The store application was rejected once; Polar covers the same ground. Only do this step if the store ever gets approved. Setup: [LEMON-SQUEEZY-SETUP.md](LEMON-SQUEEZY-SETUP.md). Skip freely: the geo routing treats a missing LS config as "not configured" and falls through cleanly.

## 4. Final checks before announcing

- [ ] `GET /api/ops/health` shows every billing provider section as configured/expected (booleans only, safe to share).
- [ ] One **real** transaction end to end per active provider, refunded afterwards. This exercises webhook signature verification with production secrets, which sandbox never quite proves.
- [ ] The pricing page's "launching soon" state is gone for both geos you care about.
- [ ] `BILLING_TEST_MODE` is **not** set anywhere in production (it returns fake checkout URLs on purpose).
- [ ] Email receipts arrive (the mail chain already works for briefing mail, receipts ride the same chain).

## Pricing constants worth knowing

- Monthly $5, annual $50 (two months free), students 50% off via the student verification flow on the pricing page.
- Safepay prices are set in code, not the dashboard: PKR 1,500/mo and PKR 15,000/yr in `src/app/api/billing/checkout/route.ts` (kept in sync with the pricing page on purpose, one place to change both).
- The free plan stays permanently free and unlimited for the core workspace; only metered AI limits differ (`src/lib/entitlements.ts`).
