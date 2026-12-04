# Turning on ALLINONE Pro ($10/month)

Payments go through **Stripe**. ALLINONE never sees anyone's card. Do this once with the Stripe account owner.

## 1. Try it with fake money first (test mode)
1. Log in to **dashboard.stripe.com**. Turn on **Test mode** (switch at the top right).
2. **Product catalog → Add product**
   - Name: `ALLINONE Pro`
   - Price: `10.00 USD`, **Recurring**, **Monthly**
   - Save. Open the price and copy its **Price ID** (starts with `price_`).
3. **Developers → API keys**: copy the **Secret key** (starts with `sk_test_`). Keep it secret. Never put it in GitHub or send it in chat.
4. **Settings → Billing → Customer portal**: click **Save** once (this turns on the "Manage or cancel subscription" page). Turn on "Customers can cancel subscriptions".

## 2. Put the keys in Vercel (not in GitHub)
Vercel → your ALLINONE project → **Settings → Environment Variables**. Add:

| Name | Value |
|---|---|
| `STRIPE_SECRET_KEY` | the `sk_test_…` key |
| `STRIPE_PRICE_ID` | the `price_…` ID |
| `SITE_URL` | your site, e.g. `https://allinone.vercel.app` (optional) |

Then **Deployments → ⋯ → Redeploy** so the new settings are used.

## 3. Test it
Open the site → sidebar → **Get Pro** → pay with the test card `4242 4242 4242 4242`, any future date, any CVC, any ZIP. You should come back to **Welcome to Pro!**

## 4. Go live (real money)
Turn **Test mode off** in Stripe and repeat steps 1–2 with the live versions (product, `price_…`, and the `sk_live_…` key). Stripe will ask for business and bank details to send payouts. Replace the two Vercel settings and redeploy.

## How it works
- **Get Pro** opens Stripe's own checkout page. After paying, the app gets a **Pro code** (the Stripe customer ID, `cus_…`). People can type it on their other devices to use Pro there.
- The app checks with Stripe about twice a day. If someone cancels, Pro turns off when the paid month ends. Offline, Pro keeps working for up to a week.
- **ONE-1 Pro**: upload the bigger ONE-1 (Full training) to `models/one-1-pro/` (same 3 files as `models/one-1/`). It shows up for everyone with a **Pro** tag and only Pro members can pick it.
- Early access: in code, wrap new features in `if (ALLINONE.pro.early()) { … }`.

Note: the website's files are public, so a very techy person could dig out the ONE-1 Pro files or turn on a theme by hand. That's normal for apps with no accounts; the payment itself is fully safe.
