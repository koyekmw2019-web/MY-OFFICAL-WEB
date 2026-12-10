import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {test} from 'node:test';
import vm from 'node:vm';
import {settings,KINDS,dispatch} from '../netlify/functions/_shared/customer-email.mts';

const modulePath=process.env.YKOC_PGLITE_MODULE;
if(!modulePath)throw Error('Use disposable PGlite only; never a hosted database.');
const {PGlite}=await import(modulePath),db=new PGlite();
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
for(const p of ['20261021131500_exam_backend.sql','20261031090000_payment_soft_delete.sql','20261201090000_payment_mmk_quotes.sql','20261206120000_customer_email_events.sql'])await db.exec(read('netlify/database/migrations/'+p));
const QA='synthetic-private-qa',MAIN='357cec84-2ad8-49b4-924b-2f5cb4325c15',recipient='qa@example.invalid';
const context=(id=QA,published=true)=>({site:{id},deploy:{context:'production',published}});
const cfg={EXAM_CUSTOMER_EMAIL_ENABLED:'true',EXAM_CUSTOMER_EMAIL_SITE_ID:QA,EXAM_CUSTOMER_EMAIL_MODE:'qa',EXAM_CUSTOMER_EMAIL_QA_TO:recipient,EXAM_CUSTOMER_EMAIL_PROVIDER:'gmail',EXAM_CUSTOMER_EMAIL_GMAIL_CLIENT_ID:'test.apps.googleusercontent.com',EXAM_CUSTOMER_EMAIL_GMAIL_CLIENT_SECRET:'synthetic-only',EXAM_CUSTOMER_EMAIL_GMAIL_REFRESH_TOKEN:'synthetic-only',EXAM_CUSTOMER_EMAIL_FROM:'STUDYING WITH YE KUN <studyingwithyekun@gmail.com>',EXAM_CUSTOMER_EMAIL_REPLY_TO:'studyingwithyekun@gmail.com',EXAM_CUSTOMER_EMAIL_START_AT:new Date(Date.now()-86400000).toISOString()};
let values={...cfg},user={roles:['admin']},queryCount=0,fail=false;
const vmctx={Response,Request,Date,console,KINDS,settings:c=>settings(c,k=>values[k]),env:k=>values[k],getUser:async()=>user,
 getDatabase:()=>({pool:{query:async(q,p)=>{queryCount++;assert.match(q,/^WITH scoped AS/);assert.doesNotMatch(q,/\b(UPDATE|INSERT|DELETE|ALTER|DROP|COMMIT)\b/i);if(fail)throw Error('PRIVATE: connection secrets');return db.query(q,p)}}})};
vm.createContext(vmctx);
const stripped=p=>stripTypeScriptTypes(read(p),{mode:'strip'}).replace(/^import .*;$/gm,'');
vm.runInContext(stripped('netlify/functions/_shared/auth.mts').replaceAll('export async function','async function').replace('export function','function'),vmctx);
vm.runInContext(stripped('netlify/functions/exam-admin-customer-email-status.mts').replace('export default async','globalThis.handler=async'),vmctx);
const call=(method='GET',c=context())=>vmctx.handler(new Request('https://local.test/api',{method}),c);
const put=async(id,email=recipient)=>db.query(`INSERT INTO exam_payment_requests(id,user_id,user_email,payer_name,plan_code,amount_yen,receipt_blob_key,status,submitted_at) VALUES($1,$2,$3,'SYNTHETIC','month',2000,'private-receipt','pending',NOW())`,[id,'u'+id,email]);
const event=async(id,state,reason='gmail_http_403',stale=false)=>db.query(`INSERT INTO exam_customer_email_events(payment_id,kind,state,payload,attempts,first_attempt_at,next_attempt_at,updated_at,last_result) VALUES($1,'received',$2,'{"private":"never expose"}',1,NOW(),NOW()+($3::int*INTERVAL '1 minute'),NOW(),$4)`,[id,state,stale?-5:5,reason]);
for(let i=1;i<=6;i++)await put(i,i===6?'excluded@customer.invalid':recipient);
await event(1,'review','oauth_http_400');await event(2,'retry');await event(3,'sending','gmail_transport_unknown',true);await event(4,'accepted');await event(5,'sending');await event(6,'review');
const snapshot=async()=>JSON.stringify((await db.query('SELECT * FROM exam_customer_email_events ORDER BY payment_id,kind')).rows);
test('GET only, real admin authorization before database; rejects guest, member, malformed role',async()=>{
 const n=queryCount;assert.equal((await call('POST')).status,405);
 for(const u of [null,{roles:[]},{roles:'admin'},{roles:['admin',1]}]){user=u;const r=await call();assert.equal(r.status,u===null?401:403);assert.equal(r.headers.get('cache-control'),'private, no-store')}
 assert.equal(queryCount,n);user={roles:['admin']};
});
test('read-only counts and bounded details; different QA recipient never appears, no payload/identity',async()=>{
 const before=await snapshot(),r=await call(),x=await r.json();assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'private, no-store');assert.equal(x.config,'active');assert.equal(x.inspected,true);
 assert.deepEqual(x.counts,{review:1,retry:1,inFlight:1,stale:1});assert.deepEqual(x.issues.map(i=>i.requestId).sort(),['1','3']);assert.ok(x.issues.some(x=>x.reason==='oauth'));assert.ok(x.issues.some(x=>x.reason==='stale'));
 assert.doesNotMatch(JSON.stringify(x),/private|@|gmail_http|oauth_http|provider_id|secret|payload/i);assert.equal(await snapshot(),before);
});
test('disabled configured QA still exposes unresolved alerts without sending',async()=>{
 values={...cfg,EXAM_CUSTOMER_EMAIL_ENABLED:'false'};const r=await call();const x=await r.json();assert.equal(x.config,'disabled');assert.equal(x.inspected,true);assert.equal(x.counts.review,1);values={...cfg};
});
test('unconfigured, wrong site, wrong mode, preview and draft refuse ledger read',async()=>{
 const n=queryCount;values={};assert.deepEqual(await(await call()).json(),{config:'disabled',inspected:false,counts:null,issues:[]});values={...cfg};
 for(const c of [context(MAIN),context(QA,false),{...context(),deploy:{context:'deploy-preview',published:false}}]){const x=await(await call('GET',c)).json();assert.equal(x.config,'misconfigured');assert.equal(x.inspected,false)}
 values={...cfg,EXAM_CUSTOMER_EMAIL_MODE:'live'};assert.equal((await(await call()).json()).inspected,false);assert.equal(queryCount,n);values={...cfg};
});
test('missing OAuth credential is not reported healthy; still shows scoped review',async()=>{
 values={...cfg,EXAM_CUSTOMER_EMAIL_GMAIL_REFRESH_TOKEN:''};const x=await(await call()).json();assert.equal(x.config,'misconfigured');assert.equal(x.counts.review,1);values={...cfg};
});
test('database outage returns generic 503 without leaking credentials',async()=>{
 fail=true;const r=await call();assert.equal(r.status,503);assert.equal(r.headers.get('cache-control'),'private, no-store');assert.deepEqual(await r.json(),{error:'Customer email status unavailable'});fail=false;
});
test('actual delivery failure becomes visible, health read cannot resend or change access',async()=>{
 await put(7);let sends=0;const s=settings(context(),k=>cfg[k]);const oldPaid=(await db.query('SELECT COUNT(*)::int AS n FROM exam_paid_access')).rows[0].n;
 await dispatch(db,s,{paymentId:'7',kind:'received',send:async(url)=>{if(url==='https://oauth2.googleapis.com/token')return Response.json({access_token:'test-only',token_type:'Bearer',scope:'https://www.googleapis.com/auth/gmail.send'});sends++;return new Response('',{status:403})}});
 const before=await snapshot();const x=await(await call()).json();assert.equal(x.counts.review,3);assert.equal(x.issues.find(i=>i.requestId==='7').reason,'gmail');await call();assert.equal(sends,1);assert.equal(await snapshot(),before);assert.equal((await db.query('SELECT COUNT(*)::int AS n FROM exam_paid_access')).rows[0].n,oldPaid);assert.equal((await db.query('SELECT status FROM exam_payment_requests WHERE id=7')).rows[0].status,'pending');
});
test('summary is capped but full alert count remains; no operator can mutate via endpoint',async()=>{
 for(let i=10;i<27;i++){await put(i);await event(i,'review','<untrusted raw provider text>')}
 const x=await(await call()).json();assert.ok(x.counts.review>12);assert.equal(x.issues.length,12);assert.doesNotMatch(JSON.stringify(x),/untrusted raw/);assert.equal((await call('DELETE')).status,405);
});
test.after(async()=>db.close());
