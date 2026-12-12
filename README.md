# Collector's Binder: cloud edition

A full-stack, installable web app for cataloguing Pokémon TCG cards. Users sign up, keep a private binder that
syncs across devices, and can pay to unlock Pro.

| | Free | Pro (monthly or lifetime) |
|---|---|---|
| Binder UI, photos, notes, values, PSA prices | ✓ | ✓ |
| Cloud sync on every device | ✓ | ✓ |
| Cards | up to 15 | unlimited |
| Live TCGplayer market prices + price history | | ✓ |
| CSV and JSON exports | | ✓ |

Visitors who aren't signed in can browse a read-only sample binder.

**Stack:** Vite + React (PWA) · Supabase (Postgres, Auth, Storage, Row-Level Security) ·
Stripe Checkout + Customer Portal + webhooks · Vercel serverless functions (`/api`).

```
api/                         Vercel serverless functions
  create-checkout-session.js   start Stripe Checkout (monthly or lifetime)
  create-portal-session.js     Stripe customer portal (cancel, card, invoices)
  stripe-webhook.js            verified webhook → updates profiles.is_pro
  plans.js                     reads both prices from Stripe for the upgrade screen
  export.js                    CSV / JSON export (Pro only, checked on the server)
  refresh-prices.js            live TCGplayer prices via pokemontcg.io (Pro only)
  delete-account.js            cancels billing, deletes photos, cards and login
  _lib/                        shared server code (not exposed as routes)
supabase/schema.sql          tables, RLS policies, free-limit trigger, storage bucket
src/                         the React app
tests/                       webhook/billing tests and a mock for UI testing
```

### How it's secured

- **Row-Level Security** on every table: a signed-in user can read and write only rows where `user_id` is their
  own id. Anonymous visitors can't read any table. Photos live in a **private** bucket, one folder per user, and
  are shown through short-lived signed links.
- **Users can't make themselves Pro.** Billing columns on `profiles` can be written only by the server
  (service-role key) from the Stripe webhook. Signed-in users may update only their `currency`.
- **The 15-card limit is enforced by a database trigger**, so it can't be bypassed from the browser.
- **The webhook verifies Stripe's signature** and records each event id so retries are processed once. Every
  handler re-fetches the Checkout Session or Subscription from Stripe instead of trusting the event payload,
  so late, duplicate or out-of-order events can't leave stale Pro status. Lifetime purchases are checked
  against the lifetime price before unlocking, and events that arrive before a profile exists return 503 so
  Stripe retries them.
- **Stripe calls use idempotency keys** where a retry could otherwise duplicate work (customer creation,
  cancelling a monthly plan after a lifetime purchase).
- **Pro features are checked on the server** (`/api/export`, `/api/refresh-prices`), not just hidden in the UI.

`supabase/schema.sql` was tested against PostgreSQL 16 with a mock of Supabase's `auth` and `storage` schemas:
cross-user reads/writes, self-upgrades, owner changes and the free limit are all refused.

---

## Deploy it: step by step

You'll need free accounts at **Supabase**, **Stripe**, **Vercel** and **GitHub**, plus a **Google Cloud** account
for "Continue with Google". Budget about an hour the first time. Work in **Stripe test mode** first, then switch
to live keys at the end (step 7).

### 1. Supabase (database, login, photo storage)

1. Go to <https://supabase.com/dashboard> → **New project**. Pick a name, a strong database password and the
   region closest to your users. Wait for it to finish setting up.
2. **SQL Editor → New query**. Paste the whole of `supabase/schema.sql` and click **Run**. You should see
   "Success. No rows returned".
3. **Project Settings → API** (or **API Keys**). Copy:
   - **Project URL** → `VITE_SUPABASE_URL` and `SUPABASE_URL`
   - **anon / publishable key** → `VITE_SUPABASE_ANON_KEY`
   - **service_role / secret key** → `SUPABASE_SERVICE_ROLE_KEY` (server only, never share it)
4. **Authentication → Sign In / Providers → Email**: leave it on, with **Confirm email** on.
5. **Authentication → URL Configuration** (fill in your Vercel address once you have it in step 4):
   - **Site URL:** `https://your-app.vercel.app`
   - **Redirect URLs:** add `https://your-app.vercel.app/**` and `http://localhost:5173/**`

### 2. Google sign-in

1. <https://console.cloud.google.com> → create a project → **APIs & Services → OAuth consent screen**:
   choose **External**, add your app name, support email and the links to your site, then publish it.
2. **Credentials → Create credentials → OAuth client ID → Web application**.
   - **Authorized JavaScript origins:** `https://your-app.vercel.app`
   - **Authorized redirect URIs:** `https://<your-project-ref>.supabase.co/auth/v1/callback`
     (Supabase shows this exact address on its Google provider page.)
3. Copy the **Client ID** and **Client secret** into Supabase → **Authentication → Providers → Google**, turn it
   on and save.

Skipping Google for now? Set `VITE_GOOGLE_AUTH=false` and the button disappears.

### 3. Stripe (payments)

Make sure the **Test mode** switch in the Stripe dashboard is on.

1. **Product catalog → Add product**, name it e.g. "Binder Pro", and add **two prices** to it:
   - **Recurring**, monthly (e.g. $4.99) → copy its `price_...` id → `STRIPE_PRICE_MONTHLY`
   - **One-off** (e.g. $29.99) → copy its `price_...` id → `STRIPE_PRICE_LIFETIME`
2. **Developers → API keys** → copy the **Secret key** (`sk_test_...`) → `STRIPE_SECRET_KEY`.
3. **Settings → Billing → Customer portal** → turn it on and allow customers to cancel subscriptions and update
   payment methods. Save.
4. The webhook comes in step 5, once the site has an address.

### 4. Put the code on GitHub and deploy to Vercel

From this folder on your computer (needs [Node.js 20+](https://nodejs.org) and [Git](https://git-scm.com)):

```bash
npm install
npm test                      # billing/webhook tests should pass

git init
git add .
git commit -m "Collector's Binder cloud edition"
git branch -M main
git remote add origin https://github.com/<you>/<repo>.git
git push -u origin main
```

Then deploy with the Vercel CLI:

```bash
npm install -g vercel
vercel login
vercel link                   # create a new project when asked; accept the detected Vite settings

# Add every variable from .env.example to Production. Each command asks you to paste the value.
vercel env add VITE_SUPABASE_URL production
vercel env add VITE_SUPABASE_ANON_KEY production
vercel env add VITE_APP_NAME production
vercel env add VITE_BUSINESS_NAME production
vercel env add VITE_CONTACT_EMAIL production
vercel env add VITE_LEGAL_EFFECTIVE_DATE production
vercel env add VITE_GOVERNING_LAW production
vercel env add SUPABASE_URL production
vercel env add SUPABASE_SERVICE_ROLE_KEY production
vercel env add STRIPE_SECRET_KEY production
vercel env add STRIPE_PRICE_MONTHLY production
vercel env add STRIPE_PRICE_LIFETIME production
vercel env add APP_URL production          # https://your-app.vercel.app (no trailing slash)
vercel env add POKEMONTCG_API_KEY production   # optional, from https://dev.pokemontcg.io

vercel --prod
```

Prefer the website? At <https://vercel.com/new>, import the GitHub repo, open **Environment Variables**, paste
in every line from `.env.example` with your real values, and click **Deploy**.

Now go back to Supabase step 1.5 and Google step 2.2 and put in your real `https://...vercel.app` address.

> **Moving from GitHub Pages:** this version needs Vercel's server functions, so GitHub Pages can't run it. Once
> Vercel is live, turn off Pages in the repo's **Settings → Pages**, and send people the new link.

### 5. Connect the Stripe webhook

1. Stripe → **Developers → Webhooks → Add endpoint** (in newer dashboards: **Workbench → Webhooks → Create an
   event destination**, choose **Webhook endpoint**).
2. **Endpoint URL:** `https://your-app.vercel.app/api/stripe-webhook`
3. **Events:**
   `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`,
   `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`,
   `customer.subscription.paused`, `customer.subscription.resumed`,
   `invoice.paid`, `invoice.payment_failed`, `invoice.payment_action_required`, `charge.refunded`
4. Save, reveal the **Signing secret** (`whsec_...`) and add it to Vercel, then redeploy:

```bash
vercel env add STRIPE_WEBHOOK_SECRET production
vercel --prod
```

### 6. Test the whole thing (still in test mode)

1. Open your site, create an account, confirm the email, and sign in. Try Google too.
2. Add 15 cards; the 16th should open **Go Pro**.
3. Choose **Monthly** and pay with test card `4242 4242 4242 4242`, any future date, any CVC, any postcode.
   You'll come back to the app and Pro switches on within a few seconds.
4. In Stripe → **Webhooks**, the endpoint's deliveries should show `200`. In Supabase → **Table Editor →
   profiles**, `is_pro` should be `true`.
5. Try **Refresh market price** on an English card, and **Export spreadsheet (CSV)**.
6. **Account & Data → Manage subscription** → cancel. When the period ends (or cancel immediately in the Stripe
   dashboard), `is_pro` goes back to `false`.
7. With a second account, buy **Lifetime** and check it stays Pro.

### 7. Go live with real payments

Test and live mode are completely separate in Stripe, so repeat the Stripe setup in live mode:

1. Finish **Settings → Business details** and activate your Stripe account (bank account, identity check).
2. Switch the dashboard to **Live mode**. Create the product and two prices again, turn on the **Customer
   portal** again, and add the **webhook endpoint** again (step 5). Live mode gives you new ids and secrets.
3. Swap the four Stripe values in Vercel for the live ones, then redeploy:

```bash
vercel env rm STRIPE_SECRET_KEY production
vercel env add STRIPE_SECRET_KEY production         # sk_live_...
vercel env rm STRIPE_WEBHOOK_SECRET production
vercel env add STRIPE_WEBHOOK_SECRET production     # whsec_... from the LIVE endpoint
vercel env rm STRIPE_PRICE_MONTHLY production
vercel env add STRIPE_PRICE_MONTHLY production      # live price_...
vercel env rm STRIPE_PRICE_LIFETIME production
vercel env add STRIPE_PRICE_LIFETIME production     # live price_...
vercel --prod
```

4. Make one real purchase yourself and refund it from the Stripe dashboard to confirm everything end to end (a
   full refund of a lifetime purchase removes Pro automatically).
5. In Supabase → **Authentication → Emails → SMTP Settings**, connect your own email provider (e.g. Resend,
   Postmark, SendGrid). Supabase's built-in email sender is rate-limited and meant only for testing.

### 8. Give yourself Pro and bring your cards over

Sign up in the live app, then in Supabase → **SQL Editor** run (with your email):

```sql
update public.profiles
set is_pro = true, lifetime = true, pro_plan = 'lifetime'
where email = 'you@example.com';
```

Reload the app. Then either **Account & Data → Add sample collection** (your 55 cards with photos), or, if you
edited cards in the old offline app, export them there (**Data & Sharing → Export my binder**) and use
**Import JSON file… → Replace my binder** here.

---

## Local development

```bash
cp .env.example .env.local     # fill in test-mode values
npm install
npx vercel dev                 # runs the app and /api together on http://localhost:3000
```

To receive webhooks locally, install the [Stripe CLI](https://docs.stripe.com/stripe-cli) and run:

```bash
stripe login
stripe listen --forward-to localhost:3000/api/stripe-webhook   # prints a whsec_... for .env.local
```

`npm run dev` runs the frontend alone (sign-in and cards work; checkout, exports and prices need `/api`).

### Tests

```bash
npm test
```

Covers webhook signature checking, every billing transition (subscribe, payment fails, recovers, lifetime
upgrade cancels the subscription, cancellation keeps lifetime, async payment, refund revokes lifetime) and the
price-matching logic against a recorded API response.

---

## Things to know before you charge money

- **The name.** "Pokédex" and "Pokémon" are trademarks of Nintendo / The Pokémon Company. This edition is branded
  with `VITE_APP_NAME` (default "Collector's Binder"), and the footer and Terms say it isn't affiliated. Selling
  a product with "Pokédex" in its name could draw a trademark complaint, so pick your own name.
- **The sample collection.** The preview shows photos of real cards, which carry The Pokémon Company's artwork.
  That's common in collector apps, but if you'd rather avoid it, build with `VITE_BLANK_STARTER=true`
  (`npm run build:nosample`) and the sample is left out entirely.
- **Legal pages.** The Terms of Service and Privacy Policy in `src/components/Legal.jsx` are a sensible
  starting point built from the settings in `.env.example`, not legal advice. Have them reviewed for where you
  live and sell, especially for EU/UK customers (GDPR, VAT) and auto-renewal rules. Stripe Tax can handle
  sales-tax/VAT collection if you need it.
- **Live prices** come from the free [Pokémon TCG API](https://pokemontcg.io) (TCGplayer market prices in USD,
  English cards only, refreshed roughly daily). Its team is moving users toward their paid successor, Scrydex;
  if the free API ever stops, `api/_lib/prices.js` is the one file to change.
- **Exports.** A user's own cards are readable by that user through the database (that's how the binder
  loads), so a technical user could copy their own data without Pro. The paid export is the convenient,
  formatted file; nobody can ever read anyone else's data.
- **Costs.** Supabase, Vercel and Stripe all have free tiers that cover a small app; Stripe takes a fee per
  payment. Supabase pauses free projects after a week without activity, so upgrade before launch if you expect
  quiet weeks.

## Shareable binder links

Each user can turn on a public, read-only link (`/b/<code>`) from **Share my binder** on the cover or in Account & Data. They choose a display name and whether values are shown. Visitors never see private notes, can't edit anything, and get a "Start mine" sign-up button. Link previews (Open Graph tags) are rendered by `api/share-page.js`.

**One-time setup:** run `supabase/migrations/002_sharing.sql` in the Supabase SQL Editor. Until then, the share panel shows a message asking for it.
