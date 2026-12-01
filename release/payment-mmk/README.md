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
  secret. Quote validity: 30 minutes. Rate age <= 120 minutes (two hourly publication intervals; server cache 5 minutes). If already paid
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

## 2026-12-01 follow-up — real PostgreSQL handler integration

- Owner reported actual phone UI check passed (static QA, sample money only).
- Local test `tests/payment-mmk-real-db.test.mjs` invokes the actual payment
  handlers and shared auth/config with a disposable PGlite PostgreSQL database;
  identity, provider and blob/notification transports are synthetic. 12 checks
  cover migration readiness, JPY compatibility, four quotes, tamper and
  stale/outage rejection, duplicate receipts, user history, admin approval,
  duration and late receipts. Test surfaced a real JSONB null bug in mixed
  legacy JPY/MMK payment history (PostgreSQL 22023); fixed with an object-type
  guard and verified 12/12 PASS. No customer DB or email access.
- Reuse existing private `yekun-ui-private-preview` site only. Its empty
  isolated Netlify Database was provisioned; no migrations or real credentials
  were applied there. Repository linking requires GitHub sign-in; hosted
  payment functions, identity and live rate remain unverified. Keep the MMK
  source and activation flags OFF until all gates pass.
- To rerun the new test, use a disposable PGlite install as above and run
  `node --experimental-strip-types tests/payment-mmk-real-db.test.mjs`.

### SBI read-only source follow-up

- At 15:46 JST (Dec 1), the official method-specific reference table was
  observed to show Myanmar 1 JPY = 28.656300 MMK for bank transfer (口座宛),
  versus 28.790025 for cash pickup. The chart selector displayed 28.6563 MMK
  with `2026-12-01 14:05:52` as its last update. A separate read-only HTTP POST
  returned HTTP 200 and matching JSON. This confirms the bank-rate mapping
  in the observed sample, not a guarantee of future source availability.
- Official page states hourly updates; previous 15-minute freshness rejected
  otherwise valid published rates. Candidate now accepts at most 120 minutes
  (one delayed publication interval, 5-minute cache), rejects future/stale
  data and preserves the original signed 30-minute quote. New boundary test
  covers 16/60/105/120 minutes and expiry. Source timestamp was consistent
  with JST but timezone semantics and ongoing automated reuse still lack an
  explicit stable feed contract. No live recurring requests were activated.
- No real payment details, production database access or messages to SBI.

## 2026-12-01 hosted QA — existing private site

- Existing Netlify project `yekun-ui-private-preview` is linked to
  `qa/mobile-exam-ui-20261201` (not main), private Team SSO only, in the
  separate `yekun-qa-isolated` team. Deploy
  `6b0e709b7f62b3260cdd8e73` published candidate `c24b406`, 25 functions,
  14 baseline database migrations. No site or team-level application env
  variables were present. No production site/DB, YKCR or real bank transfer.
- Temporary SHA `60af8fd`, deploy `6b0e71e834635398a83be52e`: a site-ID,
  team-ID, SSO-user and origin guarded tool ran the exact candidate payment
  handlers, with actual Netlify Database and Blob, synthetic app Identity
  roles/origin/FX transport, no email. It proved the QA database was empty,
  exercised the staged additive MMK migration (including reapplication),
  legacy JPY before and after, four plan quotes, rejection of forged quotes
  and receipts, duplicate prevention, stored receipt read-back, sanitized
  member history, exact manual admin approval and 30-day access, replay
  rejection, late receipt, and scoped cleanup. 14/14 core checks PASS.
  All synthetic rows and receipts cleaned; additive QA schema retained.
  The public payment bank-details handler also returned Unauthorized without
  an app session. Real Netlify Identity student/admin sessions, real
  notification integrations and real transfers have not been tested and
  must not be claimed as passing.
- One hosted live read failed freshness. Independent read-only test returned
  HTTP 200 in 5.65s; adjusted fetch timeout from 5s to 12s without relaxing the
  120-minute freshness policy. Unit suite 11/11 PASS. A second, read-only
  diagnostic (deploy `6b0e72ad08c5ac0d09cf0731`, commit `2fdbc95`) confirmed
  HTTP 200 in 512ms, recognized schema, published sample 28.656300 MMK/JPY,
  source timestamp 2026-12-01 14:05:52 at about 16:10 JST. It was correctly
  rejected as stale. Not a usable customer quote. No recurring production
  requests activated.
- Remove temporary QA diagnostic function and its handler fixture module
  from branch head before the clean follow-up deploy. Keep source flags and
  MMK activation OFF. A fresh, provenance-verified rate and real isolated
  app Identity checkout/approval are still needed before release. No real
  recipient configured; no production merge or payment migration.

### Real Identity follow-up (16:22 JST)

- Isolated QA site's Identity enabled, Invite-only registration and email
  confirmation required. Existing QA site/branch reused. No customer accounts
  or real payment details were accessed. No email sent.
- Temporary `9c6ac12` / deploy `6b0e758d24d7020db9d6249c`: guarded
  real Identity/HTTP diagnostic verified unauthenticated bank API returns 401.
  Setup stopped at Identity settings request with HTTP 502 before creating any
  synthetic user or accessing payment data. Dashboard confirmed Identity
  enabled, correct endpoint and zero registered users. One retry returned
  the same 502. Actual student/admin session, receipt submission and approval
  through actual Identity cookies therefore remain NOT VERIFIED. The prior
  14/14 hosted exact-handler fixture tests remain separate evidence.
- One read-only SBI follow-up returned HTTP 200 but the same last update
  2026-12-01 14:05:52 (over 120 minutes old). Rejected as stale; no rate quote
  issued. Neither source verification nor live CB Pay activation is enabled.
- Temporary synthetic bank variable and signing-secret variable deleted from
  the isolated QA project; remove diagnostic from branch head and redeploy
  clean candidate. Keep QA Identity invite-only for future retest. No new QA
  project/branch, no real transfers, and no main/production release.
