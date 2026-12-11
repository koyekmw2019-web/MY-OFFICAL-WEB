import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { settings, renderMail, deliverGmail, dispatch } from '../netlify/functions/_shared/customer-email.mts';
import scheduledWorker from '../netlify/functions/exam-customer-email-dispatch.mts';
import { CB_PAY_KEY, signQuote } from '../netlify/functions/_shared/payment-quote.mts';
import { PLAN_PRICE, PLAN_DAYS } from '../netlify/functions/_shared/security.mts';

const site = 'synthetic-confirmation-qa';
const email = 'payer@example.invalid';
const clientId = 'fixture.apps.googleusercontent.com';
const scope = 'https://www.googleapis.com/auth/gmail.send';
const tokenUrl = 'https://oauth2.googleapis.com/token';
const infoUrl = 'https://oauth2.googleapis.com/tokeninfo';
const sendUrl = 'https://gmail.googleapis.com/gmail/v1/users/studyingwithyekun%40gmail.com/messages/send';
const context = {site: {id: site}, deploy: {context: 'production', published: true}};
const variables = {
  EXAM_CUSTOMER_EMAIL_ENABLED: 'true', EXAM_CUSTOMER_EMAIL_MODE: 'qa',
  EXAM_CUSTOMER_EMAIL_SITE_ID: site, EXAM_CUSTOMER_EMAIL_PROVIDER: 'gmail',
  EXAM_CUSTOMER_EMAIL_GMAIL_CLIENT_ID: clientId, EXAM_CUSTOMER_EMAIL_GMAIL_CLIENT_SECRET: 'fixture',
  EXAM_CUSTOMER_EMAIL_GMAIL_REFRESH_TOKEN: 'fixture', EXAM_CUSTOMER_EMAIL_QA_TO: email,
  EXAM_CUSTOMER_EMAIL_FROM: 'STUDYING WITH YE KUN <studyingwithyekun@gmail.com>',
  EXAM_CUSTOMER_EMAIL_REPLY_TO: 'studyingwithyekun@gmail.com',
  EXAM_CUSTOMER_EMAIL_START_AT: new Date(Date.now() - 60000).toISOString(),
};
const config = settings(context, name => variables[name]);
const destination = {bank: 'CB Pay', key: CB_PAY_KEY, type: 'Digital Account', currency: 'MMK',
  holder: 'Synthetic QA', phone: '09000000000', number: '0000-0000-0000-0000'};
const fixtureQuote = plan => signQuote('test-member', plan, destination, 'synthetic-local-signing-fixture-for-tests').quote;
function payment(plan = 'month') {
  const start = new Date('2026-12-01T00:00:00Z');
  return {payment_id: '1', kind: 'approved', user_email: email, plan_code: plan, amount_yen: PLAN_PRICE[plan],
    bank_key: null, payment_quote: null, starts_at: start.toISOString(),
    expires_at: new Date(start.getTime() + PLAN_DAYS[plan] * 86400000).toISOString()};
}

function google(overrides = {}) {
  const calls = [];
  const request = async (url, options) => {
    calls.push(url);
    assert.equal(options.method, 'POST');
    assert.equal(options.redirect, 'error');
    if (url === tokenUrl) {
      assert.equal(new URLSearchParams(options.body).get('grant_type'), 'refresh_token');
      return overrides.refresh?.() ?? Response.json({access_token: 'synthetic', expires_in: 3600, token_type: 'Bearer'});
    }
    assert.equal(options.headers.Authorization, 'Bearer synthetic');
    if (url === infoUrl) return overrides.info?.() ?? Response.json({scope, aud: clientId});
    assert.equal(url, sendUrl);
    return overrides.send?.(options) ?? Response.json({id: 'synthetic-delivery'});
  };
  return {request, calls};
}

test('approved confirmation uses the committed currency, amount, plan and JST access dates', () => {
  for (const [plan, mmk, jpy, label] of [
    ['week', '30,000', '1,000', '1 Week'], ['month', '60,000', '2,000', '1 Month'],
    ['3months', '90,000', '3,000', '3 Months'], ['year', '150,000', '5,000', '1 Year'],
  ]) {
    const row = payment(plan);
    for (const [changes, price] of [
      [{}, 'Plan price (JPY): ¥' + jpy],
      [{bank_key: CB_PAY_KEY, payment_quote: fixtureQuote(plan)}, 'Plan price (MMK): ' + mmk + ' MMK'],
    ]) {
      const mail = renderMail(config, {...row, ...changes});
      assert.deepEqual(mail.to, [email]);
      assert.match(mail.subject, /Payment Approved/);
      assert.ok(mail.text.includes(price) && mail.text.includes(label + ' Plan'));
      for (const [name, iso] of [['Starts', row.starts_at], ['Expires', row.expires_at]]) {
        const date = new Intl.DateTimeFormat('en-GB', {timeZone: 'Asia/Tokyo', dateStyle: 'medium', timeStyle: 'short'}).format(new Date(iso));
        assert.ok(mail.text.includes(name + ' (JST): ' + date + ' JST'));
      }
      assert.ok(!mail.text.includes(destination.number));
    }
  }
  for (const change of [{kind: 'received'}, {kind: 'rejected'}, {kind: 'expired'}, {expires_at: null},
    {bank_key: CB_PAY_KEY}, {user_email: 'another@example.invalid'}]) {
    assert.equal(renderMail(config, {...payment(), ...change}), null);
  }
  for (const ctx of [undefined, {...context, deploy: {context: 'deploy-preview', published: false}},
    {...context, site: {id: '357cec84-2ad8-49b4-924b-2f5cb4325c15'}}]) {
    assert.equal(settings(ctx, key => variables[key]), null);
  }
  assert.equal(settings(context, key => key === 'EXAM_CUSTOMER_EMAIL_ENABLED' ? 'false' : variables[key]), null);
});

test('only the authorized Gmail client with send-only scope can submit one confirmation', async () => {
  const mail = renderMail(config, payment());
  const good = google();
  assert.equal((await deliverGmail(config, mail, '1', good.request)).state, 'accepted');
  assert.deepEqual(good.calls, [tokenUrl, infoUrl, sendUrl]);
  for (const grant of [{aud: clientId}, {scope: scope + ' openid', aud: clientId},
    {scope, aud: 'another-client'}, {scope, aud: clientId, azp: 'another-client'}]) {
    const denied = google({info: () => Response.json(grant)});
    assert.equal((await deliverGmail(config, mail, '1', denied.request)).state, 'review');
    assert.deepEqual(denied.calls, [tokenUrl, infoUrl]);
  }
  const invalid = google({refresh: () => new Response(null, {status: 400})});
  assert.equal((await deliverGmail(config, mail, '1', invalid.request)).state, 'review');
  assert.deepEqual(invalid.calls, [tokenUrl]);
  const unavailable = google({info: () => new Response(null, {status: 503})});
  assert.equal((await deliverGmail(config, mail, '1', unavailable.request)).state, 'retry');
  assert.deepEqual(unavailable.calls, [tokenUrl, infoUrl]);
});

test('the scheduled Production sender can connect before launch with delivery OFF and no payment access', async t => {
  const prod = '357cec84-2ad8-49b4-924b-2f5cb4325c15';
  const ctx = {site: {id: prod}, deploy: {context: 'production', published: true}};
  const active = {...variables, EXAM_CUSTOMER_EMAIL_ENABLED:'false', EXAM_CUSTOMER_EMAIL_MODE:'live',
    EXAM_CUSTOMER_EMAIL_SITE_ID:prod, EXAM_CUSTOMER_EMAIL_QA_TO:'',
    EXAM_CUSTOMER_EMAIL_START_AT:new Date(Date.now()+5*60000).toISOString()};
  const read = name => active[name];
  const original = Object.getOwnPropertyDescriptor(globalThis,'Netlify');
  Object.defineProperty(globalThis,'Netlify',{configurable:true,value:{env:{get:read}}});
  t.after(() => {
    if(original) Object.defineProperty(globalThis,'Netlify',original);
    else delete globalThis.Netlify;
  });
  const logs=[];
  t.mock.method(console,'info',(...args)=>logs.push(args.join(' ')));
  t.mock.method(console,'error',(...args)=>logs.push(args.join(' ')));
  let service=google();
  t.mock.method(globalThis,'fetch',(...args)=>service.request(...args));
  const invoke = () => scheduledWorker(new Request('https://example.invalid/'),ctx);

  assert.equal(settings(ctx,read),null); // The approval hook stays inactive.
  const prepared=settings(ctx,read,'schedule');
  assert.equal(prepared.deliveryEnabled,false);
  const forbidden=()=>{throw Error('disabled worker touched payments')};
  assert.deepEqual(await dispatch({query:forbidden},prepared),{accepted:0,retry:0,review:0,skipped:0});
  assert.equal((await deliverGmail(prepared,renderMail(config,payment()),'1',service.request)).result,'delivery_disabled');
  assert.deepEqual(service.calls,[]);
  const success=await invoke();
  assert.equal(success.status,200);
  assert.deepEqual(await success.json(),{ok:true,disabled:true});
  assert.deepEqual(service.calls,[tokenUrl,infoUrl]);
  assert.deepEqual(logs,['YKOC Gmail OAuth refresh=ok scope=gmail.send client=matched sending=off']);

  for(const [overrides,path,reason] of [
    [{refresh:()=>new Response(null,{status:400})},[tokenUrl],'oauth_http_400'],
    [{info:()=>Response.json({scope:scope+' openid',aud:clientId})},[tokenUrl,infoUrl],'oauth_scope_mismatch'],
    [{info:()=>Response.json({scope,aud:'other-client'})},[tokenUrl,infoUrl],'oauth_client_mismatch'],
  ]) {
    service=google(overrides);logs.length=0;
    const response=await invoke();
    assert.equal(response.status,503);
    assert.deepEqual(await response.json(),{ok:false,disabled:true});
    assert.deepEqual(service.calls,path);
    assert.deepEqual(logs,['YKOC Gmail OAuth sending=off '+reason]);
  }

  for(const over of [{EXAM_CUSTOMER_EMAIL_ENABLED:undefined},{EXAM_CUSTOMER_EMAIL_MODE:'qa'},
    {EXAM_CUSTOMER_EMAIL_QA_TO:email},{EXAM_CUSTOMER_EMAIL_START_AT:''},
    {EXAM_CUSTOMER_EMAIL_START_AT:new Date(Date.now()-1000).toISOString()},
    {EXAM_CUSTOMER_EMAIL_START_AT:new Date(Date.now()+86400000).toISOString()}]) {
    assert.equal(settings(ctx,k=>({...active,...over})[k],'schedule'),null);
  }
  for(const wrongContext of [context,{...ctx,deploy:{context:'production',published:false}},
    {...ctx,deploy:{context:'deploy-preview',published:true}}]){
    assert.equal(settings(wrongContext,read,'schedule'),null);
  }
  active.EXAM_CUSTOMER_EMAIL_START_AT='';
  service=google();logs.length=0;
  assert.deepEqual(await (await invoke()).json(),{ok:true,disabled:true});
  assert.deepEqual(service.calls,[]);
  assert.deepEqual(logs,[]);
});

test('disposable PostgreSQL covers eligibility, committed access, parallel delivery and uncertain sends',
  {skip: process.env.YKOC_CONFIRMATION_CI !== '1'}, async () => {
  // Use only the existing local Actions service. Ignore remote/database URL environment variables.
  const {default: pg} = await import('pg');
  const pool = new pg.Pool({host: '127.0.0.1', port: 5432, database: 'ykoc_ci', user: 'ykoc_ci',
    password: 'ykoc_ci_test_only', ssl: false, connectionTimeoutMillis: 4000});
  try {
    const insert = async (status, withGrant, options = {}) => {
      const id = randomUUID();
      const query = await pool.query(`INSERT INTO exam_payment_requests(user_id,user_email,payer_name,plan_code,
        amount_yen,bank_key,payment_quote,receipt_blob_key,status,approved_at,deleted_at)
        VALUES ($1,$2,'Synthetic','month',2000,$3,$4,'ci-only',$5,$6,$7) RETURNING id`,
        [id, options.email ?? email, options.cb ? CB_PAY_KEY : null, options.cb ? fixtureQuote('month') : null,
          status, options.old ? '2020-01-01' : new Date(), options.deleted ? new Date() : null]);
      const paymentId = query.rows[0].id;
      if (withGrant) await pool.query(`INSERT INTO exam_paid_access(user_id,payment_request_id,starts_at,expires_at)
        VALUES ($1,$2,NOW(),NOW()+INTERVAL '30 days')`, [id, paymentId]);
      return paymentId;
    };
    const run = (paymentId, mock) => dispatch(pool, config, {paymentId, send: mock.request});
    const ledger = async id => (await pool.query('SELECT state,attempts,payload FROM exam_customer_email_events WHERE payment_id=$1', [id])).rows;
    for (const row of [['pending', false], ['rejected', false], ['approved', false], ['approved', true, {old:true}],
      ['approved', true, {deleted:true}], ['approved', true, {email:'other@example.invalid'}]]) {
      const id = await insert(...row);
      const mock = google();
      await run(id, mock);
      assert.deepEqual(mock.calls, []);
      assert.deepEqual(await ledger(id), []);
    }
    for (const cb of [true, false]) {
      const id = await insert('approved', true, {cb});
      const mock = google();
      await Promise.all([run(id, mock), run(id, mock)]);
      await run(id, mock);
      assert.deepEqual(mock.calls, [tokenUrl, infoUrl, sendUrl]);
      assert.deepEqual(await ledger(id), [{state:'accepted', attempts:1, payload:{}}]);
    }
    const retry = await insert('approved', true);
    const outage = google({info: () => new Response(null, {status: 503})});
    assert.equal((await run(retry, outage)).retry, 1);
    assert.deepEqual(outage.calls, [tokenUrl, infoUrl]);
    await pool.query("UPDATE exam_customer_email_events SET next_attempt_at=NOW()-INTERVAL '1 second' WHERE payment_id=$1", [retry]);
    assert.equal((await run(retry, google())).accepted, 1);
    assert.deepEqual(await ledger(retry), [{state:'accepted', attempts:2, payload:{}}]);
    const uncertain = await insert('approved', true);
    const ambiguous = google({send: () => { throw Error('synthetic lost connection'); }});
    assert.equal((await run(uncertain, ambiguous)).review, 1);
    await run(uncertain, ambiguous);
    assert.deepEqual(ambiguous.calls, [tokenUrl, infoUrl, sendUrl]);
    assert.deepEqual(await ledger(uncertain), [{state:'review', attempts:1, payload:{}}]);
    assert.equal((await pool.query('SELECT count(*)::int AS count FROM exam_paid_access WHERE payment_request_id=$1',[uncertain])).rows[0].count, 1);
  } finally {
    await pool.end();
  }
});
