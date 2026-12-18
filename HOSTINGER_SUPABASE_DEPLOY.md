# Hostinger Unlimited Web Hosting + Supabase Deployment Runbook

Architecture Decision: **Option A — Static Multi-Portal Subdomains on Hostinger Unlimited Web Hosting + Managed Supabase (London `eu-west-2`)**.

Your Hostinger AI Builder site (`forestgreen-kingfisher-builder-qmviedsatcyy7qqe.hostingersite.com`) remains **completely untouched**.

---

## 0. Staging Review Gate (Run First Before Production)

Always build and inspect all 6 subdomains in staging first (`noindex, nofollow` + `X-Robots-Tag` enforced on every staging portal):

```bash
npm run build:staging
```

This generates `dist-staging/{www,book,staff,diary,operations,admin}/` with portable `./` paths and staging metadata (`staging-manifest` generated in `dist-staging/manifest.json`):
- Review all 6 compiled bundles together in the **Staging Review Hub** (`/staging` or `/?portal=staging`).
- Launch each individual compiled bundle live against the staging backend at:
  - `/staging/www/`
  - `/staging/book/`
  - `/staging/staff/`
  - `/staging/diary/`
  - `/staging/operations/`
  - `/staging/admin/`
- Or upload `dist-staging/<portal>/` to Hostinger staging subdomains (`staging.ignitedrivingacademy.com`, `staging-book.`, `staging-staff.`, `staging-diary.`, `staging-operations.`, `staging-admin.`) prior to production promotion.

---

## 1. Subdomain & Production Deployment Layout

Once staging review is signed off, build all 6 production applications into `dist-portals/<portal>/`:

```bash
export VITE_API_BASE_URL="https://YOUR_PROJECT_REF.supabase.co/functions/v1"
export VITE_SUPABASE_URL="https://YOUR_PROJECT_REF.supabase.co"
export VITE_SUPABASE_ANON_KEY="YOUR_SUPABASE_PUBLIC_ANON_KEY"
npm run build:portals
```

Upload each folder's contents (including `.htaccess`) to its matching Hostinger subdomain `public_html` root:

| Subdomain | Build Folder | Search Indexing | Auth / Role |
|---|---|---|---|
| `https://www.ignitedrivingacademy.com` | `dist-portals/www/` | `index, follow` | Public website |
| `https://book.ignitedrivingacademy.com` | `dist-portals/book/` | `index, follow` | Customer account + optional 2FA |
| `https://staff.ignitedrivingacademy.com` | `dist-portals/staff/` | `noindex, nofollow` + `X-Robots-Tag` | `instructor` / `admin` / `owner` |
| `https://diary.ignitedrivingacademy.com` | `dist-portals/diary/` | `noindex, nofollow` + `X-Robots-Tag` | `instructor` / `admin` / `owner` |
| `https://operations.ignitedrivingacademy.com` | `dist-portals/operations/` | `noindex, nofollow` + `X-Robots-Tag` | `admin` / `owner` |
| `https://admin.ignitedrivingacademy.com` | `dist-portals/admin/` | `noindex, nofollow` + `X-Robots-Tag` | `owner` + mandatory TOTP MFA |

> **Important:** Because Hostinger Unlimited Web Hosting is Apache/LiteSpeed shared hosting without a long-running Node process manager, keep Node/Express disabled on shared hosting — point subdomains at Supabase Edge Functions (`VITE_API_BASE_URL`) or host the Node API separately on Cloud Run / VPS if you want Express/SQLite mode remotely.

---

## 2. Managed Supabase Setup (`eu-west-2` London)

1. Create a Supabase project in **London (`eu-west-2`)**.
2. Install the Supabase CLI and link your project:
   ```bash
   npx supabase login
   npx supabase link --project-ref YOUR_PROJECT_REF
   ```
3. Apply the relational schema, exclusion constraints (`btree_gist`), RLS policies, and private/public storage buckets:
   ```bash
   npx supabase db push
   ```
   (Runs `/supabase/migrations/202612130001_enterprise_schema.sql`.)
4. Set server-side Edge Function secrets (never expose in frontend files):
   ```bash
   npx supabase secrets set \
     STRIPE_SECRET_KEY=sk_live_... \
     STRIPE_WEBHOOK_SECRET=whsec_... \
     GEMINI_API_KEY=...
   ```
5. Deploy the 6 backend Edge Functions cleanly:
   ```bash
   npx supabase functions deploy public-cms
   npx supabase functions deploy create-booking-checkout
   npx supabase functions deploy stripe-webhook --no-verify-jwt
   npx supabase functions deploy cms-publish
   npx supabase functions deploy diary-slots
   npx supabase functions deploy media-signed-url
   ```
6. Configure Stripe Webhook URL to:
   `https://YOUR_PROJECT_REF.supabase.co/functions/v1/stripe-webhook`
   Events: `checkout.session.completed`, `checkout.session.expired`.
7. In **Supabase Authentication → URL Configuration**, add all 6 HTTPS domains above to **Redirect URLs**, and ensure **TOTP MFA** is enabled.
8. For production SLA compliance, enable **Supabase Pro + Point-in-Time Recovery (PITR)** and verify monthly restore drills.

---

## 3. Hostinger DNS, SSL & Go-Live Checklist

1. In Hostinger **Websites → Domains → Subdomains**, create `book`, `staff`, `diary`, `operations`, `admin`.
2. Ensure **SSL Certificates** are active (`Force HTTPS` ON) on the apex domain and every subdomain.
3. Verify each uploaded subdomain serves `index.html` and `.htaccess` headers cleanly:
   ```bash
   curl -I https://www.ignitedrivingacademy.com
   curl -I https://admin.ignitedrivingacademy.com
   ```
   Confirm `Strict-Transport-Security`, `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, and `X-Robots-Tag: noindex, nofollow` on private portals.
4. Submit `https://www.ignitedrivingacademy.com/sitemap.xml` inside Google Search Console and verify `https://www.ignitedrivingacademy.com/ai-info.json` and `/llms.txt` resolve with HTTP `200`.
