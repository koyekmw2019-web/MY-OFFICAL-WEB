# YKOC Japan + Myanmar CB Pay — QA candidate

Base: main `568c450da684bb156fcea205ddfa6021e5b50c24`.
Scope: exam subscription checkout and payment review/history only.
No exam content, access grant rules, student/YKCR, production database or
Netlify production changes. Existing QA branch is reused; no new site.

## Payment contract

- JPY plan prices remain 1000/2000/3000/5000. Legacy bank configuration and
  receipt approval remain operational without MMK configuration or migration.
- CB Pay is local MMK transfer, not a remittance through SBI. Quote uses SBI
  bank-transfer JPY/MMK reference rate, integer kyat rounded up, no SBI fee.
- Server signs user/plan/rate/amount/destination snapshots with a dedicated
  secret. Quote validity: 30 minutes. Rate age <= 15 minutes. If already paid
  before expiry, original receipt can be submitted up to 24 hours after expiry,
  flagged for manual verification; never auto-reprice or auto-approve.
- Submitted quote is saved with payment history; unique quote ID prevents
  duplicate submission. Admin must type the actual received MMK amount and
  review the original receipt before approval.
- Login required. No rate/amount/recipient accepted from browser except a
  server-signed quote. CB Pay details are not stored in the public repo.

## Activation gates (NOT done)

The official user-provided SBI exchange page exposes a public, read-only
currency selector. On a manual research request, POST fields
currency=MMK, base=JPY, mode=1week returned JSON (rate, last_update, rates).
Observed response: rate 28.656300, last_update 2026-12-01 14:05:52
(source timestamp as displayed, timezone not confirmed; NOT a current quote).
The Nov 24 history matched a previously published bank reference value,
but bank/cash mapping, timestamp timezone and ongoing automated reuse
permission remain unverified. The source-specific adapter now handles that
response; the feature remains gated and must not use this sample for payments.
The separate approved HTTPS structured feed contract (source, direction,
method, rate, updatedAt) is also supported. If the provider is unavailable,
disabled, stale or unexpected, fail closed. JPY is unchanged.

After separate approval, configure the existing *isolated* Netlify QA site
only, verify QA DB fingerprint/isolation, and apply the staged migration
there; it lives outside auto-applied migrations. The owner-provided recipient
must be verified and configured in runtime environment rather than committed
to the public repository. Required runtime settings:

- EXAM_CB_PAY_JSON: { "holder": "...", "phone": "...", "number": "....-....-....-...." }
- EXAM_SBI_RATE_FEED_URL: approved official source URL; the observed public exchange page requires the next gate
- EXAM_SBI_PUBLIC_FEED_VERIFIED: true only if ongoing reuse, rate method and JST semantics have been explicitly confirmed
- EXAM_PAYMENT_QUOTE_SECRET: random secret >= 32 characters, secret-scoped
- EXAM_MMK_ENABLED: true only after the earlier gates pass

Do not activate in Production before owner approval and hosted real-device QA.
Admin-editable bank settings are a separate security/data-management update,
not part of this initial checkout candidate.

## QA evidence (local, synthetic)

- npm test with clean dist: PASS; full npm run build: PASS;
  npm run verify:v7890: PASS (24 node tests and dashboard targeted tests).
- payment-mmk.test.mjs: 10/10 tests (amount, freshness, bank method, signature,
  tamper, user, plan, idempotence, JPY and manual admin approval).
- payment-mmk-browser.py: 6/6 offline Chromium (320/390/768/1280, MY/EN/JA,
  dark/light, four plans, fallback, switching, mock upload and copy).
- payment-mmk-sql.mjs: disposable PostgreSQL WASM PASS; no hosted connection.
- 5 payment functions compile with esbuild. Receipt/email not sent externally.
- One read-only official selector response observed; no production feed permissions, Netlify-hosted integration, real phone or real
  transfer has been verified. Do not describe this candidate as production
  stable. No new site or automatic deploy.

For repeat tests: run npm test before npm run build (legacy source-stage tests
expect original menu IDs when dist exists). After build, verify:v7890 and
payment-mmk-browser.py (Playwright + Chromium, optional CHROMIUM_EXECUTABLE).
SQL rehearse using a temporary PGlite package and PGLITE_MODULE as documented
in the test. Never connect these tests to a hosted DB.
