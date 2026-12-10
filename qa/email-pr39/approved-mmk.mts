import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { getStore } from '@netlify/blobs';
import type { Context, Config } from '@netlify/functions';
import { settings, dispatch, renderMail } from './_shared/qa39-mail-implementation.mts';
import { CB_PAY_KEY, readDestination, signQuote } from './_shared/payment-quote.mts';
import fixtureSchema from './_shared/qa39-fixture-schema.mjs';

const site = '4e0617aa-6b7e-4c8a-b0ca-601122c2b852';
const recipientHash = '273c14909f33c7b4fcc43cfd64c2580e1958d65ee2c965c4c885ef6e78d594c7';
const requestId = '39121001';
const userId = 'qa39-synthetic-mmk';
const starts = '2026-12-10T00:00:00.000Z';
const expires = '2027-01-09T00:00:00.000Z';
const gmailSend = 'https://gmail.googleapis.com/gmail/v1/users/studyingwithyekun%40gmail.com/messages/send';

export default async (_req: Request, context: Context) => {
  const s = settings(context);
  if (context.site.id !== site || context.account.id !== '6aa8d37fdbe7b7e1b2cd4e0a' ||
      !s || s.siteId !== site || s.mode !== 'qa' ||
      createHash('sha256').update(s.qaTo).digest('hex') !== recipientHash ||
      Date.now() < Date.parse(starts) || Date.now() >= Date.parse('2026-12-10T15:00:00Z')) {
    return Response.json({ disabled: true });
  }

  const store = getStore({ name: 'qa39-mmk-one-shot', consistency: 'strong' });
  const claimKey = 'approved-' + requestId;
  if (await store.get(claimKey) !== null) return Response.json({ alreadyAttempted: true });
  // No site database client, connection string, payment API or receipt storage.
  const db = new PGlite();
  try {
    for (const sql of fixtureSchema) await db.exec(sql);
    const destination = readDestination(JSON.stringify({
      holder: 'Synthetic QA only', phone: '09000000000', number: '0000-0000-0000-0000'
    }));
    assert.ok(destination);
    const { quote } = signQuote(userId, 'month', destination, randomBytes(32).toString('hex'));
    assert.equal(quote.amountMMK, 60000);
    assert.equal(Date.parse(expires) - Date.parse(starts), 30 * 86400000);
    await db.transaction(async tx => {
      await tx.query(`INSERT INTO exam_payment_requests
        (id,user_id,user_email,payer_name,plan_code,amount_yen,bank_key,payment_quote,receipt_blob_key,status,approved_at)
        VALUES ($1,$2,$3,'Synthetic QA only','month',$4,$5,$6::jsonb,'synthetic-no-receipt','approved',$7)`,
        [requestId,userId,s.qaTo,quote.amountYen,CB_PAY_KEY,JSON.stringify(quote),starts]);
      await tx.query(`INSERT INTO exam_paid_access (user_id,payment_request_id,starts_at,expires_at)
        VALUES ($1,$2,$3,$4)`, [userId,requestId,starts,expires]);
    });
    const expected = renderMail(s, {
      payment_id:requestId, kind:'approved', user_email:s.qaTo, plan_code:'month',
      amount_yen:quote.amountYen, bank_key:CB_PAY_KEY, payment_quote:quote, starts_at:starts, expires_at:expires
    });
    assert.deepEqual(expected?.to, [s.qaTo]);
    for (const value of ['60,000 MMK', '1 Month Plan', '10 Dec 2026, 09:00 JST', '9 Jan 2027, 09:00 JST']) {
      assert.ok(expected.text.includes(value) && expected.html.includes(value));
    }
    // Claim before calling the provider, including across concurrent invocations
    // and redeploys. An uncertain provider result must never be replayed.
    const sendOnce: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url === 'https://oauth2.googleapis.com/token') return fetch(input, init);
      assert.equal(url, gmailSend);
      const { modified } = await store.set(claimKey, 'attempted', { onlyIfNew: true });
      if (!modified) throw new Error('Test already attempted');
      return fetch(input, init);
    };
    const result = await dispatch(db, s, { paymentId:requestId, kind:'approved', limit:1, send:sendOnce });
    const {rows} = await db.query('SELECT state,last_result,attempts FROM exam_customer_email_events WHERE payment_id=$1 AND kind=$2', [requestId,'approved']);
    console.log('QA39 MMK synthetic delivery', JSON.stringify({ result, ledger:rows[0] }));
    return Response.json(result);
  } catch (e) {
    // Only log the stage/error class. Never log credentials or rendered payloads.
    console.error('QA39 synthetic test failed', e instanceof Error ? e.name : 'error');
    return Response.json({ error:'fixture_failed' }, { status:503 });
  } finally {
    await db.close();
  }
};

// Netlify control-plane invocation only. The calendar date is outside the
// allowed test window, so the function only executes when the operator runs it.
export const config: Config = { schedule:'0 0 1 1 *' };
