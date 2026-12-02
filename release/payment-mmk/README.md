# YKOC Japan + Myanmar CB Pay — QA candidate

Base: main `568c450da684bb156fcea205ddfa6021e5b50c24`.
Scope: exam subscription checkout and payment review/history only.
No exam content, access grant rules, student/YKCR, production database or
Netlify production changes. Existing QA branch is reused; no new site.

## Current payment contract (owner-approved fixed MMK prices, 2026-12-01)

| Plan | JPY | MMK (CB Pay) |
|---|---:|---:|
| Week | 1,000 | 30,000 |
| Month | 2,000 | 60,000 |
| 3 months | 3,000 | 90,000 |
| Year | 5,000 | 150,000 |

- MMK prices are fixed, server-owned and versioned in
  `netlify/functions/_shared/payment-quote.mts`. No SBI API, rate fetch,
  exchange-rate source flag, or external FX dependency remains for new quotes.
- Japan Bank, original plan durations, receipt submission and manual approval
  are unchanged. The authenticated bank-details response displays all four
  server-owned MMK prices only when the payment configuration and migration
  are ready. Checkout shows the selected fixed amount, not an FX rate.
- The existing HMAC quote still binds account, plan, price, recipient, issue
  time and 30-minute payment-details validity. An already transferred receipt
  can be submitted for up to 24 hours after expiry, marked for manual review.
  Old valid signed quotes and stored MMK records retain their original amount;
  historical SBI records are supported entirely offline, never refetched.
- Admin must match the actual MMK receipt to the locked amount before approval.
  No automatic access grant, no duplicate quote IDs, no client-supplied amount.
- No new migration or database schema change for fixed prices. The previously
  staged additive MMK migration remains required before activating CB Pay.
- Paid prices are held fixed in the server table. A future Admin price-editor
  is a separate scoped feature; no new write endpoint or dashboard added.

## Activation gates (NOT completed)

- EXAM_CB_PAY_JSON: verified owner-provided recipient, runtime only.
- EXAM_PAYMENT_QUOTE_SECRET: random secret >= 32 characters, secret-scoped.
- EXAM_MMK_ENABLED: true only after QA and explicit release approval.
- Existing additive staged migration must be present. Existing QA schema was
  applied only to the isolated QA DB. No production migration or secrets.
- Real Student/Admin Identity sessions remain blocked by the private QA
  Identity HTTP 502 reported earlier. Do not claim hosted end-to-end approval
  until verified. Confirm actual mobile UI before main.
- Reuse existing private `yekun-ui-private-preview` site and
  `qa/mobile-exam-ui-20261201`. No new site, no Main release.
- All SBI-source research below is historical and superseded by the owner's
  fixed-price decision. No current rate/permission gate is needed.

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

## Fixed MMK candidate local QA

- Owner approved 30,000 / 60,000 / 90,000 / 150,000 MMK.
- Fixed pricing unit/handler suite 9/9, real disposable PostgreSQL handler
  checks 12/12, full npm test/build and verify:v7890 PASS. Tests include
  immutable historical amounts, tampered price, invalid plan/identity,
  duplicate receipt, JPY and exact approval. Local Chromium executable
  unavailable and browser download denied; updated six-case Chromium
  regression retained for environments with browser installed.
- Test fixtures contain no real customer accounts, receipt, bank destination,
  live rate, or notification credentials. No external FX requests.

- Existing private QA site deploy `6b0e7a514cc28d7cd9f2a609` of
  `f82a2e3`: opened exact generated Exam Center through temporary
  QA-only site/team/SSO guarded fixture. Browser rendered MY instructions,
  all four plan cards with both prices, individual CB Pay checkouts with
  30,000 / 60,000 / 90,000 / 150,000 MMK, no SBI rate copy; one-month
  Japan Bank switch restored ¥2,000. Three additional checkout modal
  horizontal-overflow checks passed in the browser's current viewport.
  Fixture API responses, identity, bank details and transfer actions only
  simulated; no hosted DB writes, real receipt, email or real payment.
  Not actual mobile-device or actual Identity checkout QA.
- Remove all temporary fixture files/build hook; final QA deploy must
  have 25 functions only. Keep activation disabled and main unchanged.

## 2026-12-02 — actual hosted QA and Main integration checkpoint

- Current Main baseline: 1e30f2791bb06002f365d96ef656a6189e89fc4b.
  Isolated QA head: 0cd5e0707b0a10ac2420ca6afbae4679f4e0205f,
  published private QA deploy 6b0faabaa7a356c7bd6cd50e (25 functions).
  This supersedes the earlier Identity-502 blocker above. Actual QA member
  checkout and signed quotes for all four plans passed; QA synthetic payment
  request #4 (60,000 MMK/month) was submitted, viewed as Admin, rejected for
  mismatched amount then approved at the exact amount. Server verified 30 days
  (2026-12-02 to 2027-01-01 JST). No actual transfer. Temporary QA admin role
  was removed and browser logged out. Member paid UI after re-login not checked.
  Hosted endpoint counts after auth fix: 19 HTTP 200, expected 401 and 403,
  zero 5xx for exam-admin-payments, exam-admin-receipt, exam-status.
- Integration candidate is based on the current Main tree and includes the
  26 payment/auth/test/build/documentation paths of the QA diff only.
  The already published JLPT and global logo/header releases are retained.
  Hide the MMK offer copy and prices until authenticated bank-details confirms
  MMK is available, including the feature-off/pre-migration state.
- Local source test suite, full public build, verify:v7890, JLPT and unified
  header release contracts, fixed-price unit (10/10), disposable PostgreSQL
  handler integration (13/13) and migration rehearsal all passed. Offline
  Chromium checkout (8/8): all four MMK prices, 3 JPY-only language/viewport
  cases (no MMK offer, price or button and no new quote calls), unavailable
  quote recovery, MMK/JPY switching, receipt submit fixture, overflow.
  Production baseline and candidate public build comparison: 352 -> 355
  files, 3 new payment assets, 20 affected route/asset files, 0 removed.
  Identity bundle differs only in local dependency directory comments.
  All question-bank/answer-key data and existing migration paths unchanged.
- This is a local integration candidate, not a production release. The
  additional disabled-state UI guard has not yet been deployed to hosted QA.
  No real bank account or secret is committed. Keep EXAM_MMK_ENABLED off for
  any initial Main/Production release, leave the additive SQL staged, and
  separately authorize exact hosted QA commit/deploy, Main integration,
  production publication, live migration/recipient verification/config and
  CB Pay activation. The actual production email transport has not been
  exercised by this test.
