# Digital Market

A multi-tenant marketplace for independent traders, built from scratch with Next.js, TypeScript, Supabase, and Paystack.

## Confirmed product rules

- Traders receive a three-calendar-month free grace period from their own registration timestamp.
- After the grace period, trader subscription is USD 20 per three-month renewal period.
- Subscription periods are trader-specific, not aligned to calendar quarters.
- Customers can browse and check out as guests; customer account creation is optional.
- A product is never public until its required publishing payment is verified server-side.
- Trader subscription and product-publishing charges are separate payment types.
- Only active, eligible traders may sell.
- Tenant-owned data must be isolated by Supabase Row Level Security (RLS).

## Stack

- Next.js App Router and TypeScript
- Supabase Auth, PostgreSQL, Storage, and Row Level Security
- Paystack for Visa/card and Ghana Mobile Money payments
- Tailwind CSS

## Payment notes for Ghana

Paystack documents Ghana Mobile Money support for MTN MoMo, Telecel Cash, and AirtelTigo Money. Mobile Money transactions use GHS. Visa is supported across Paystack markets. Paystack's published currency availability currently lists USD for Kenya and Nigeria, while GHS is available for Ghana. Therefore, the USD 20 subscription price must be converted to a GHS charge for a Ghana-based Paystack integration using an explicitly configured, auditable exchange rate unless Paystack confirms USD charging is enabled for this merchant account. Do not silently assume that a Ghana merchant account can charge USD.

Mobile Money is not reusable for automatic recurring debits. The initial implementation should use trader-initiated renewals every three months, with server-side payment verification. Card auto-renewal must not be enabled unless a reusable authorization is explicitly obtained and the trader consents.

## Getting started

1. Use Node.js 22 or later.
2. Copy `.env.example` to `.env.local`.
3. Create a dedicated Supabase test project first. Review and apply the ordered migrations only after the dry-run plan is confirmed.
4. Configure Supabase Auth redirect URLs and a private product image bucket.
5. Add Paystack test keys.
6. Install dependencies with `npm install`.
7. Start development with `npm run dev`.

## Environment variables

See `.env.example`. Configure `CRON_SECRET` for the protected `/api/cron/expire-orders` endpoint and schedule it to run at least every 5 minutes. Checkout also attempts to release expired reservations before creating a new order. Never expose `SUPABASE_SERVICE_ROLE_KEY` or `PAYSTACK_SECRET_KEY` to browser code.

## Current implementation status

Phases 1–5 are implemented on `codex/marketplace-foundation`. The security verification phase adds migration `202612050009_security_privilege_hardening.sql`, a read-only SQL audit, timestamped Paystack webhook signature verification (`Paystack-Signature`) with legacy fallback, signature unit tests, and manual GitHub Actions workflows for a dedicated Supabase test database and Paystack test-mode transactions. GitHub Actions is validating these latest changes. No hosted Supabase project has been provisioned or connected from this session, no migration has been applied to a database, and no Paystack test transaction or webhook has been executed. Follow `docs/SECURITY-AND-PAYSTACK-VERIFICATION.md`; do not merge or enable live payments until its evidence checklist is complete.
