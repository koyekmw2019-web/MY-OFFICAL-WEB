import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, readFileSync, renameSync, writeFileSync } from 'node:fs';

assert.equal(process.env.NETLIFY, 'true');
assert.equal(process.env.SITE_ID, '4e0617aa-6b7e-4c8a-b0ca-601122c2b852');
assert.equal(process.env.BRANCH, 'qa-customer-email-gmail-20261206');
assert.equal(process.env.CONTEXT, 'production');
execFileSync('npm', ['run', 'build'], { stdio: 'inherit' });

const stage = 'netlify/qa39-functions';
cpSync('netlify/functions', stage, { recursive: true });
const shared = stage + '/_shared/';
renameSync(shared + 'customer-email.mts', shared + 'qa39-mail-implementation.mts');
// Keep regular scheduled reconciliation and payment-hook emails in their
// existing OFF state while the isolated test uses the real QA mail switch.
writeFileSync(shared + 'customer-email.mts', [
  "export { KINDS, dispatch } from './qa39-mail-implementation.mts';",
  "export const settings = () => null;",
  "export function afterPaymentCommit() {}",
  ""
].join('\n'));
const migrations = [
  '20261021131500_exam_backend.sql',
  '20261031090000_payment_soft_delete.sql',
  '20261201090000_payment_mmk_quotes.sql',
  '20261206120000_customer_email_events.sql'
].map(name => readFileSync('netlify/database/migrations/' + name, 'utf8'));
writeFileSync(shared + 'qa39-fixture-schema.mjs', 'export default ' + JSON.stringify(migrations));
cpSync('qa/email-pr39/approved-mmk.mts', stage + '/qa39-approved-mmk.mts');
