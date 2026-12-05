# Digital Market: Supabase and Paystack verification

This procedure targets a dedicated, empty Supabase TEST project and Paystack TEST mode. Do not point these workflows at production.

## 1. Create the isolated Supabase test project

1. Create a new Supabase project named digital-market-security-test in the Supabase Dashboard.
2. Use a unique database password. Do not reuse the production password.
3. Do not import production customer, trader, order, or payment data.
4. Copy a PostgreSQL connection URI from the project's database connection settings. Prefer a supported pooler URI if the GitHub runner cannot reach the direct IPv6 database endpoint. Require TLS (sslmode=require).
5. In the GitHub repository, add the Actions secret SUPABASE_TEST_DB_URL containing that URI. Never put it in a committed .env file or workflow log.

The database workflow is manual. Its default apply_migrations=false mode only previews pending migrations and does not change the database.

## 2. Apply and audit the schema

1. Open GitHub Actions → Supabase Test Database Verification → Run workflow.
2. Keep apply_migrations disabled for the first run. Review the dry-run output and confirm that it targets the new empty test project and lists migrations 202612050001 through 202612050009.
3. Run the workflow again with apply_migrations=true only after confirming the target is the dedicated disposable test database. This applies the repository migrations to that database.
4. The workflow then checks migration history, runs the read-only supabase/verification/security-audit.sql, Supabase database advisors, and SQL lint.
5. Save the workflow run URL and its logs as the database verification evidence.

The audit fails if required tables or trusted RPCs are missing, RLS is disabled, client roles can write protected payment/order records, privileged RPCs are executable by client roles, a SECURITY DEFINER function has no pinned search path, the product image bucket is public, or key tenant-isolation policies are missing.

The audit is a schema/grant/policy inventory, not a substitute for authenticated multi-tenant integration tests. Before release, also test with at least two trader identities and one Super Admin identity:
- Trader A cannot select or mutate Trader B's private products, images, subscription, payment rows, or order items.
- Trader A cannot change their profile role or shop ownership.
- A trader with an expired subscription cannot create products, upload product images, or publish.
- An authenticated customer/trader cannot directly insert or alter payment, order, webhook, or audit records.
- Guest order lookup fails with a wrong token and does not reveal another guest's order.
- A trader can see only their own order lines and cannot advance another trader's line.
- Super Admin access is available only to the super_admin profile role.

## 3. Paystack test-mode API smoke test

1. In Paystack Dashboard, switch to Test Mode.
2. Create/copy a test secret key beginning sk_test_.
3. Add it to GitHub Actions as PAYSTACK_TEST_SECRET_KEY.
4. Open GitHub Actions → Paystack Sandbox Verification → Run workflow → choose initialize.
5. The run creates a low-value GHS test transaction and prints the Paystack authorization URL and reference. Open the URL and complete the test checkout.
6. Run the workflow again with action verify, the exact reference, and expected amount 1000 (or the amount used at initialization). It must report status=success, currency=GHS, the same reference, and the exact amount in pesewas.

The smoke script refuses any key that does not begin with sk_test_. It does not use the application database and does not mark any Digital Market order paid.

## 4. End-to-end application checkout and webhook test

To test the real application path, deploy the branch to a protected staging deployment connected only to the dedicated Supabase test project. Set staging server environment variables to the Supabase test URL/anon key/service-role key, Paystack test secret key, and the test webhook signing secret. Do not expose either Paystack secret in NEXT_PUBLIC variables.

In Paystack Test Mode:
1. Generate a webhook signing secret beginning whsec_ and store it as PAYSTACK_WEBHOOK_SECRET in staging.
2. Configure the test webhook URL as https://<staging-host>/api/paystack/webhook.
3. Confirm the webhook request includes Paystack-Signature. The handler verifies its timestamp (±300 seconds), raw body, signing secret, and HMAC-SHA512 before parsing or processing the event. The legacy X-Paystack-Signature is supported only when the modern header is absent.
4. Create a test trader, confirm the individual three-month trial, create a shop and publish a test product.
5. Complete a guest checkout using a test card or the Ghana test Mobile Money details in Paystack's official test-payment guide.
6. Confirm the webhook returns HTTP 200, the order payment state changes only after server-side verification, stock remains reserved, and the trader can fulfil only their own order items.
7. Resend the same webhook event and confirm the second delivery does not apply payment or fulfilment twice.
8. Test a declined transaction, invalid signature, mismatched amount/currency, unknown reference, expired reservation, and late successful payment. A late success after stock release must enter payment_review, not trader fulfilment.
9. Repeat with a second trader and confirm tenant isolation across all views and APIs.

Paystack's test cards and Ghana Mobile Money test details are listed in its official guide: https://paystack.com/docs/v2/gh/developer-tools/integration/test-payments. Use test details only while the Paystack Dashboard is in Test Mode.

## 5. Evidence required before production

Do not merge or switch to live keys until all of the following are recorded:
- Supabase test migration history is complete through 202612050009.
- The read-only SQL security audit passes.
- Supabase database advisors and SQL lint have been reviewed with no unresolved critical errors.
- Two-trader and Super Admin RLS/API tests pass.
- Paystack test initialization and successful verification pass.
- A real test-mode charge.success webhook is received, signature-verified, processed idempotently, and safely retried.
- Failed, duplicate, mismatched, and late-payment scenarios pass.
- Staging deployment uses only test Supabase and Paystack credentials.
- A separate production migration plan and backup/rollback procedure are approved.

No workflow in this repository deploys migrations to production or changes Paystack to live mode.
