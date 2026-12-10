import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {settings,renderMail,dispatch,afterPaymentCommit,KINDS,gmailRaw,deliverGmail} from '../netlify/functions/_shared/customer-email.mts';
import {CB_PAY_KEY,readDestination,signQuote,FIXED_MMK_PRICES,calculateLegacyMMK} from '../netlify/functions/_shared/payment-quote.mts';
import {PLAN_PRICE} from '../netlify/functions/_shared/security.mts';

const prod="357cec84-2ad8-49b4-924b-2f5cb4325c15", qa="synthetic-qa-site";
const ctx=(site=qa)=>({site:{id:site},deploy:{context:"production",published:true}});
const base={
 EXAM_CUSTOMER_EMAIL_ENABLED:"true",EXAM_CUSTOMER_EMAIL_MODE:"qa",EXAM_CUSTOMER_EMAIL_SITE_ID:qa,
 EXAM_CUSTOMER_EMAIL_PROVIDER:"gmail",EXAM_CUSTOMER_EMAIL_GMAIL_CLIENT_ID:"mock.apps.googleusercontent.com",
 EXAM_CUSTOMER_EMAIL_GMAIL_CLIENT_SECRET:"synthetic-secret",EXAM_CUSTOMER_EMAIL_GMAIL_REFRESH_TOKEN:"synthetic-refresh",
 EXAM_CUSTOMER_EMAIL_FROM:"STUDYING WITH YE KUN <studyingwithyekun@gmail.com>",
 EXAM_CUSTOMER_EMAIL_REPLY_TO:"studyingwithyekun@gmail.com",EXAM_CUSTOMER_EMAIL_QA_TO:"tester@example.invalid",
 EXAM_CUSTOMER_EMAIL_START_AT:new Date(Date.now()-10*86400000).toISOString()
};
const cfg=(over={},context=ctx())=>settings(context,k=>({...base,...over})[k]);
const s=cfg();
const event={payment_id:"10",kind:"approved",user_email:"tester@example.invalid",plan_code:"month",amount_yen:2000,bank_key:null,payment_quote:null,
 starts_at:"2026-12-06T01:00:00Z",expires_at:"2027-01-05T01:00:00Z"};

test("disabled or incomplete configuration fails closed",()=>{
 for(const over of [{EXAM_CUSTOMER_EMAIL_ENABLED:"false"},{EXAM_CUSTOMER_EMAIL_GMAIL_REFRESH_TOKEN:""},{EXAM_CUSTOMER_EMAIL_PROVIDER:"resend"},{EXAM_CUSTOMER_EMAIL_GMAIL_CLIENT_SECRET:""},{EXAM_CUSTOMER_EMAIL_GMAIL_CLIENT_ID:"not-google"},
  {EXAM_CUSTOMER_EMAIL_FROM:"STUDYING WITH YE KUN <onboarding@resend.dev>"},
  {EXAM_CUSTOMER_EMAIL_FROM:"STUDYING WITH YE KUN <a@sub.resend.dev>"},
  {EXAM_CUSTOMER_EMAIL_REPLY_TO:"bad\naddress@example.invalid"},
  {EXAM_CUSTOMER_EMAIL_START_AT:"2026-12-06"},{EXAM_CUSTOMER_EMAIL_QA_TO:""}])assert.equal(cfg(over),null);
});
test("site and published deploy isolation",()=>{
 assert.equal(cfg({},ctx(prod)),null);
 assert.equal(cfg({}, {...ctx(),deploy:{context:"deploy-preview",published:false}}),null);
 assert.equal(cfg({EXAM_CUSTOMER_EMAIL_SITE_ID:prod},ctx(prod)),null);
 assert.equal(cfg({EXAM_CUSTOMER_EMAIL_MODE:"live"},ctx()),null);
 assert.equal(cfg({EXAM_CUSTOMER_EMAIL_MODE:"live",EXAM_CUSTOMER_EMAIL_SITE_ID:prod,EXAM_CUSTOMER_EMAIL_QA_TO:""},ctx(prod)).mode,"live");
});
test("five templates, red brand, safe plain text, QA prefix",()=>{
 for(const kind of KINDS){
   const p=renderMail(s,{...event,kind});assert.ok(p);assert.match(p.subject,/^\[QA\] YKOC/);
   assert.ok(p.text.includes("Plan price (JPY): ¥2,000"));assert.ok(p.html.includes("STUDYING WITH YE KUN"));
   assert.ok(p.html.includes("QA TEST ONLY"));assert.deepEqual(p.to,["tester@example.invalid"]);
   assert.ok(!p.html.includes("https://yekun-mryethemenstyle.netlify.app"));assert.ok(p.html.includes("JST"));
 }
});
test("real recipient or invalid mail or invalid plan cannot send in QA",()=>{
 for(const over of [{user_email:"real@customer.invalid"},{user_email:"tester@example.invalid,evil@x.invalid"},
  {payment_id:"<script>"},{plan_code:"<img>"},{amount_yen:-2},{starts_at:"oops"},{expires_at:event.starts_at}])assert.equal(renderMail(s,{...event,...over}),null);
});
test("live template uses actual official link, does not expose private notes or receipts",()=>{
 const l=cfg({EXAM_CUSTOMER_EMAIL_MODE:"live",EXAM_CUSTOMER_EMAIL_SITE_ID:prod,EXAM_CUSTOMER_EMAIL_QA_TO:""},ctx(prod));
 const p=renderMail(l,{...event,admin_note:"PRIVATE",receipt_blob_key:"PRIVATE",payer_name:"PRIVATE"});
 assert.match(p.html,/https:\/\/yekun-mryethemenstyle\.netlify\.app\//);assert.ok(!p.html.includes("PRIVATE"));
 assert.ok(!p.text.includes("PRIVATE"));assert.ok(!p.subject.startsWith("[QA]"));
});
test("payment hook is safe if no context, config missing, or provider fails",async()=>{
 const original=globalThis.Netlify;try{
 globalThis.Netlify={env:{get:k=>base[k]}};
 let pending;const db={pool:{query:async()=>{throw Error("test database outage")}}};
 assert.doesNotThrow(()=>afterPaymentCommit(db,undefined,1,"approved"));
 assert.doesNotThrow(()=>afterPaymentCommit(db,{...ctx(),waitUntil:p=>pending=p},1,"approved"));
 await pending;
 }finally{globalThis.Netlify=original}
});
test("payment hooks are after committed writes and no payment response/schema logic changed",()=>{
 const a=readFileSync('netlify/functions/exam-admin-payments.mts','utf8'),p=readFileSync('netlify/functions/exam-payment-submit.mts','utf8');
 assert.match(a,/COMMIT"\);\s+afterPaymentCommit\(db, context, paymentId, "approved"\)/);
 assert.match(a,/COMMIT"\);\s+afterPaymentCommit\(db, context, paymentId, "rejected"\)/);
 assert.ok(p.indexOf('afterPaymentCommit(db, context, row.id, "received")')>p.indexOf('INSERT INTO exam_payment_requests'));
 assert.ok(p.includes('sendAdminPaymentEmail({id:row.id'));
});
const testModule=process.env.YKOC_PGLITE_MODULE;
if(!testModule)throw Error("Set YKOC_PGLITE_MODULE to disposable PGlite module; no hosted database is permitted.");
const {PGlite}=await import(testModule);
const db=new PGlite();
await db.exec(readFileSync('netlify/database/migrations/20261021131500_exam_backend.sql','utf8'));
await db.exec(readFileSync('netlify/database/migrations/20261031090000_payment_soft_delete.sql','utf8'));
await db.exec(readFileSync('netlify/database/migrations/20261201090000_payment_mmk_quotes.sql','utf8'));
const migration=readFileSync('netlify/database/migrations/20261206120000_customer_email_events.sql','utf8');
await db.exec(migration);await db.exec(migration); // idempotent
const put=async(id,status,email="tester@example.invalid",ago=1,expiry=null,user="u"+id)=>{
 await db.query(`INSERT INTO exam_payment_requests(id,user_id,user_email,payer_name,plan_code,amount_yen,receipt_blob_key,status,submitted_at,approved_at,rejected_at)
 VALUES($1,$2,$3,'Synthetic','month',2000,'mock-receipt',$4,NOW()-($5::integer*INTERVAL '1 day'),
 CASE WHEN $4='approved' THEN NOW()-($5::integer*INTERVAL '1 day') END,
 CASE WHEN $4='rejected' THEN NOW()-($5::integer*INTERVAL '1 day') END)`,[id,user,email,status,ago]);
 if(expiry!==null)await db.query(`INSERT INTO exam_paid_access(user_id,payment_request_id,starts_at,expires_at)
 VALUES($1,$2,NOW()-INTERVAL '7 days',NOW()+($3::integer*INTERVAL '1 day'))`,[user,id,expiry]);
};
const delivered=[];
const tokenUrl="https://oauth2.googleapis.com/token";
const gmailUrl="https://gmail.googleapis.com/gmail/v1/users/studyingwithyekun%40gmail.com/messages/send";
const token=()=>Response.json({access_token:"mock-access",token_type:"Bearer",scope:"https://www.googleapis.com/auth/gmail.send"});
const mock=async(url,init)=>{
 if(url===tokenUrl){assert.equal(new URLSearchParams(init.body).get("grant_type"),"refresh_token");return token()}
 assert.equal(url,gmailUrl);assert.equal(init.headers.Authorization,"Bearer mock-access");
 delivered.push(Buffer.from(JSON.parse(init.body).raw,"base64url").toString("utf8"));return Response.json({id:"fake-"+delivered.length})
};
const run=(id,kind=undefined,send=mock)=>dispatch(db,s,{paymentId:String(id),kind,send,limit:4});
const get=async(id,kind)=>(await db.query("SELECT * FROM exam_customer_email_events WHERE payment_id=$1 AND kind=$2",[id,kind])).rows[0];
test("disposable SQL: request, approval, rejection, expiry reminder and expired",async()=>{
 await put(1,"pending");await put(2,"approved",undefined,1,3);await put(3,"rejected");await put(4,"approved",undefined,1,2);await put(5,"approved",undefined,2,-1);
 for(const [id,kind] of [[1,"received"],[2,"approved"],[3,"rejected"],[4,"expiry_reminder"],[5,"expired"]]){
   assert.equal((await run(id,kind)).accepted,1);const row=await get(id,kind);assert.equal(row.state,"accepted");assert.deepEqual(row.payload,{});
 }
});
test("already accepted, wrong status, no paid grant and historical requests never send",async()=>{
 const before=delivered.length;await put(6,"approved");await put(7,"pending",undefined,20);
 await run(1,"received");await run(2,"received");await run(6,"approved");await run(7,"received");
 assert.equal(delivered.length,before);
});
test("QA isolation prevents real customer recipient",async()=>{
 await put(8,"pending","someone@customer.invalid");const before=delivered.length;await run(8,"received");assert.equal(delivered.length,before);
});
test("concurrent request is reserved once",async()=>{
 await put(9,"pending");let count=0;
 const slow=async(url)=>{if(url===tokenUrl)return token();count++;await new Promise(r=>setTimeout(r,70));return Response.json({id:"fake-concurrent"})};
 await Promise.all([run(9,"received",slow),run(9,"received",slow)]);
 assert.equal(count,1);assert.equal((await get(9,"received")).state,"accepted");
});
test("pre-send token timeout retries; once sent no resend",async()=>{
 await put(10,"pending");let calls=0;
 assert.equal((await run(10,"received",async(url)=>{assert.equal(url,tokenUrl);throw Error("timeout")})).retry,1);
 let row=await get(10,"received");assert.equal(row.state,"retry");assert.equal(row.attempts,1);
 await db.query("UPDATE exam_customer_email_events SET next_attempt_at=NOW()-INTERVAL '1 minute' WHERE payment_id=10");
 await run(10,"received",async(url,init)=>{if(url!==tokenUrl)calls++;return mock(url,init)});
 await run(10,"received",()=>{throw Error("must not send")});assert.equal(calls,1);assert.equal((await get(10,"received")).state,"accepted");
});
test("OAuth 429 retries; Gmail 403 review, no repeated send",async()=>{
 await put(11,"pending");await put(12,"pending");
 assert.equal((await run(11,"received",async(url)=>{assert.equal(url,tokenUrl);return new Response("",{status:429})})).retry,1);
 assert.equal((await run(12,"received",async(url)=>url===tokenUrl?token():new Response("",{status:403}))).review,1);
 assert.equal((await get(12,"received")).state,"review");assert.equal((await run(12,"received")).accepted,0);
});
test("closed retry window sends no duplicate and clears payload",async()=>{
 await put(13,"pending");await run(13,"received",async()=>{throw Error("unknown")});
 await db.query("UPDATE exam_customer_email_events SET first_attempt_at=NOW()-INTERVAL '21 hours',next_attempt_at=NOW()-INTERVAL '1 minute' WHERE payment_id=13");
 const before=delivered.length;await run(13,"received");assert.equal(delivered.length,before);
 assert.equal((await get(13,"received")).state,"review");assert.deepEqual((await get(13,"received")).payload,{});
});
test("renewal suppresses stale expiry and deleted requests, no reminder more than three days",async()=>{
 await put(14,"approved",undefined,2,-1,"renewal");await put(15,"approved",undefined,1,20,"renewal");
 await put(16,"approved",undefined,1,2,"deleted");await db.query("UPDATE exam_payment_requests SET deleted_at=NOW() WHERE id=16");
 const before=delivered.length;
 await run(14,"expired");await run(15,"expiry_reminder");await run(16,"expiry_reminder");assert.equal(delivered.length,before);
});
test("payment status changes before retry suppress obsolete received notification",async()=>{
 await put(17,"pending");await run(17,"received",async()=>{throw Error("unknown")});
 await db.query("UPDATE exam_payment_requests SET status='approved',approved_at=NOW() WHERE id=17");
 await db.query("INSERT INTO exam_paid_access(user_id,payment_request_id,starts_at,expires_at) VALUES('u17',17,NOW(),NOW()+INTERVAL '30 days')");
 await db.query("UPDATE exam_customer_email_events SET next_attempt_at=NOW()-INTERVAL '1 minute' WHERE payment_id=17");
 const old=delivered.length;await run(17,"received");assert.equal(delivered.length,old);assert.equal((await run(17,"approved")).accepted,1);
});
test("QA reconciliation cannot change another customer's retry ledger",async()=>{
 await put(18,"pending","other@example.invalid");
 await db.query("INSERT INTO exam_customer_email_events(payment_id,kind,state,payload,attempts,first_attempt_at,next_attempt_at) VALUES(18,'received','retry','{}',1,NOW()-INTERVAL '21 hours',NOW()-INTERVAL '1 minute')");
 await run(18,"received",()=>{throw Error("must not send")});
 assert.equal((await get(18,"received")).state,"retry");
});
test("Gmail MIME encodes Burmese, one recipient, fixed sender and branded message safely",()=>{
 const p=renderMail(s,event);
 const raw=gmailRaw(s,p,"10","approved");
 const m=Buffer.from(raw,"base64url").toString("utf8");
 assert.match(m,/^From: STUDYING WITH YE KUN <studyingwithyekun@gmail.com>\r\nTo: tester@example.invalid/);
 assert.match(m,/Subject: =\?UTF-8\?B\?/);
 assert.match(m,/Content-Type: multipart\/alternative/);
 assert.match(m,/Reply-To: studyingwithyekun@gmail.com/);
 assert.match(m,/Message-ID: <ykoc\.[a-f0-9]{64}@gmail.com>/);
 assert.ok(m.includes(Buffer.from(p.text).toString("base64").match(/.{1,76}/g)[0]));
 for(const over of [{to:["tester@example.invalid","other@example.invalid"]},{subject:"hello\r\nBcc: other@example.invalid"},{from:"wrong@example.invalid"}])assert.throws(()=>gmailRaw(s,{...p,...over},"10","approved"));
});
test("Gmail transport unknown, malformed acceptance and provider HTTP limit never retry",async()=>{
 const p=renderMail(s,event);
 for(const fake of [()=>{throw Error("timeout")},()=>Response.json({}),()=>new Response("",{status:429}),()=>new Response("",{status:503})]){
   const result=await deliverGmail(s,p,"10","approved",async url=>url===tokenUrl?token():fake());
   assert.equal(result.state,"review");
 }
 const broad=await deliverGmail(s,p,"10","approved",async url=>{
   assert.equal(url,tokenUrl);return Response.json({access_token:"mock",token_type:"Bearer",scope:"https://mail.google.com/"})
 });assert.equal(broad.result,"oauth_scope_mismatch");
});
test("stale in-flight Gmail claim never resends after a crash",async()=>{
 await put(19,"pending");
 await db.query("INSERT INTO exam_customer_email_events(payment_id,kind,state,payload,attempts,next_attempt_at) VALUES(19,'received','sending','{}',1,NOW()-INTERVAL '1 minute')");
 const before=delivered.length;await run(19,"received");assert.equal(delivered.length,before);
 assert.equal((await get(19,"received")).last_result,"gmail_inflight_unknown");
});
test("unknown send stays in durable review and cannot be retried",async()=>{
 await put(20,"pending");let n=0;
 assert.equal((await run(20,"received",async url=>{if(url===tokenUrl)return token();n++;throw Error("timeout")})).review,1);
 await run(20,"received",async()=>{n++;throw Error("must not send")});
 assert.equal(n,1);assert.equal((await get(20,"received")).state,"review");assert.deepEqual((await get(20,"received")).payload,{});
});
test("customer email ledger never modifies existing payment or access rows",async()=>{
 const {rows}=await db.query("SELECT status,COUNT(*)::int n FROM exam_payment_requests GROUP BY status");
 assert.equal(rows.reduce((a,x)=>a+x.n,0),20);assert.ok(rows.some(x=>x.status==="approved"));
});

// CB Pay / Customer Email compatibility. All SQL is disposable and the only
// transport is the in-process Gmail mock above. No production credentials.
const destination=readDestination(JSON.stringify({holder:'PRIVATE_SYNTHETIC_DESTINATION',phone:'09000000000',number:'0000-0000-0000-0000'}));
const quoteFor=(id,plan)=>signQuote('u'+id,plan,destination,'synthetic-only-test-secret-0000000000000000').quote;
const currencyRow=async(id,plan,bank,quote,status='pending',expiry=null)=>{
 await put(id,status,undefined,1,expiry);
 await db.query('UPDATE exam_payment_requests SET plan_code=$2,amount_yen=$3,bank_key=$4,payment_quote=$5::jsonb WHERE id=$1',
 [id,plan,PLAN_PRICE[plan],bank,quote===null?null:JSON.stringify(quote)]);
};
const mimePart=(raw,kind)=>{
 const re=new RegExp('Content-Type: text/'+kind+'; charset=UTF-8\\r\\nContent-Transfer-Encoding: base64\\r\\n\\r\\n([A-Za-z0-9+/=\\r\\n]+)\\r\\n--ykoc_');
 return Buffer.from(raw.match(re)[1],'base64').toString('utf8');
};
const sample=(kind)=>kind==='received'?['pending',null]:kind==='rejected'?['rejected',null]:['approved',kind==='expired'?-1:kind==='expiry_reminder'?2:10];
const assertAmount=(raw,currency,amount,plan,kind)=>{
 const plain=mimePart(raw,'plain'),html=mimePart(raw,'html');
 const formatted=currency==='MMK'?amount.toLocaleString('en-US')+' MMK':'¥'+amount.toLocaleString('en-US');
 assert.ok(plain.includes('Plan price ('+currency+'): '+formatted));
 assert.ok(html.includes('Plan price ('+currency+')'));assert.ok(html.includes(formatted));
 assert.ok(plain.includes('Membership: '+({week:'1 Week',month:'1 Month','3months':'3 Months',year:'1 Year'})[plan]+' Plan'));
 assert.doesNotMatch(plain+html,currency==='MMK'?/Plan price \(JPY\)|¥/:/Plan price \(MMK\)| MMK/);
 assert.doesNotMatch(plain+html,/PRIVATE_SYNTHETIC_DESTINATION|09000000000|0000-0000-0000-0000|fixture-receipt|mock-receipt/);
 if(['approved','expiry_reminder','expired'].includes(kind)){
  assert.match(plain,/Starts \(JST\): .* JST/);assert.match(plain,/Expires \(JST\): .* JST/);
 }else assert.doesNotMatch(plain,/Starts \(JST\)|Expires \(JST\)/);
};
let fixtureId=100;
for(const currency of ['JPY','MMK'])for(const plan of Object.keys(PLAN_PRICE))for(const kind of KINDS){
 const id=fixtureId++;
 test('currency matrix '+currency+' '+plan+' '+kind,async()=>{
  const [status,expiry]=sample(kind),q=currency==='MMK'?quoteFor(id,plan):null;
  await currencyRow(id,plan,currency==='MMK'?CB_PAY_KEY:'Japan fixture',q,status,expiry);
  const snapshot=async()=>JSON.stringify({p:(await db.query('SELECT * FROM exam_payment_requests WHERE id=$1',[id])).rows,a:(await db.query('SELECT * FROM exam_paid_access WHERE payment_request_id=$1',[id])).rows});
  const before=await snapshot(),n=delivered.length;
  assert.equal((await run(id,kind)).accepted,1);assert.equal(delivered.length,n+1);
  assertAmount(delivered.at(-1),currency,currency==='MMK'?FIXED_MMK_PRICES[plan]:PLAN_PRICE[plan],plan,kind);
  const access=JSON.parse(before).a[0];
  if(access){
   const fmt=v=>new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Tokyo',dateStyle:'medium',timeStyle:'short'}).format(new Date(v))+' JST';
   const plain=mimePart(delivered.at(-1),'plain');
   assert.ok(plain.includes('Starts (JST): '+fmt(access.starts_at)));assert.ok(plain.includes('Expires (JST): '+fmt(access.expires_at)));
  }
  assert.equal(await snapshot(),before);assert.equal((await get(id,kind)).state,'accepted');
  await run(id,kind);assert.equal(delivered.length,n+1);
 });
}
test('historical fixed quote and legacy SBI quote use stored amount, never new fixed price or online exchange rate',async()=>{
 const fixed={...quoteFor(200,'month'),priceVersion:'2026-11-30-fixed-v1',amountMMK:57200};
 const {priceVersion,...baseQuote}=quoteFor(201,'month');
 const legacy={...baseQuote,source:'SBI Remit',rate:'28.6',rateUpdatedAt:'2026-11-30T00:00:00Z',amountMMK:calculateLegacyMMK('month','28.6')};
 for(const [id,q] of [[200,fixed],[201,legacy]]){
  await currencyRow(id,'month',CB_PAY_KEY,q);assert.equal((await run(id,'received')).accepted,1);
  assertAmount(delivered.at(-1),'MMK',57200,'month','received');
 }
});
test('missing, malformed and mismatched CB Pay quote or quote on a different bank never sends; review recorded',async()=>{
 assert.equal(renderMail(s,{...event,bank_key:undefined}),null);
 assert.equal(renderMail(s,{...event,payment_quote:undefined}),null);
 const cases=[null,{amountMMK:60000},{...quoteFor(212,'month'),currency:'JPY'},{...quoteFor(213,'month'),amountMMK:0},{...quoteFor(214,'month'),amountMMK:'60000'},quoteFor(215,'year'),{...quoteFor(216,'month'),amountYen:3000},{...quoteFor(217,'month'),source:'unknown'}];
 const n=delivered.length;
 for(const [i,q] of cases.entries()){
  await currencyRow(210+i,'month',CB_PAY_KEY,q);
  await run(210+i,'received',()=>{throw Error('must not contact any provider')});
  assert.equal((await get(210+i,'received')).last_result,'invalid_event_payload');
 }
 await currencyRow(218,'month','Japan fixture',quoteFor(218,'month'));
 await run(218,'received');assert.equal((await get(218,'received')).state,'review');assert.equal(delivered.length,n);
});
test('safe MMK OAuth retry preserves exact quote, and pre-fix queued JPY payload for CB Pay goes to review',async()=>{
 await currencyRow(220,'month',CB_PAY_KEY,quoteFor(220,'month'));
 assert.equal((await run(220,'received',async()=>{throw Error('synthetic pre-send timeout')})).retry,1);
 const payload=(await get(220,'received')).payload;assert.match(payload.text,/60,000 MMK/);
 await db.query("UPDATE exam_customer_email_events SET next_attempt_at=NOW()-INTERVAL '1 minute' WHERE payment_id=220");
 assert.equal((await run(220,'received')).accepted,1);assertAmount(delivered.at(-1),'MMK',60000,'month','received');
 await currencyRow(221,'month',CB_PAY_KEY,quoteFor(221,'month'));
 const old=renderMail(s,{...event,payment_id:'221',kind:'received',starts_at:null,expires_at:null});
 await db.query("INSERT INTO exam_customer_email_events(payment_id,kind,state,payload,attempts,next_attempt_at) VALUES(221,'received','retry',$1::jsonb,1,NOW()-INTERVAL '1 minute')",[JSON.stringify(old)]);
 const n=delivered.length;assert.equal((await run(221,'received')).review,1);assert.equal(delivered.length,n);
 const row=await get(221,'received');assert.equal(row.last_result,'event_content_changed');assert.deepEqual(row.payload,{});
});
test('CB Pay quote becomes invalid during retry: immediate review and no transmission',async()=>{
 await currencyRow(222,'month',CB_PAY_KEY,quoteFor(222,'month'));
 assert.equal((await run(222,'received',async()=>{throw Error('synthetic timeout')})).retry,1);
 await db.query('UPDATE exam_payment_requests SET payment_quote=NULL WHERE id=222');
 await db.query("UPDATE exam_customer_email_events SET next_attempt_at=NOW()-INTERVAL '1 minute' WHERE payment_id=222");
 const n=delivered.length;await run(222,'received');assert.equal(delivered.length,n);
 const row=await get(222,'received');assert.equal(row.state,'review');assert.equal(row.last_result,'invalid_event_payload');assert.deepEqual(row.payload,{});
});
test('committed plan validity changes after claim: stale approval never leaves the mock transport',async()=>{
 await currencyRow(223,'month',CB_PAY_KEY,quoteFor(223,'month'),'approved',10);
 let changed=false;
 const race={query:async(q,p)=>{const result=await db.query(q,p);if(!changed&&q.includes("RETURNING payload,attempts")){changed=true;await db.query("UPDATE exam_paid_access SET expires_at=expires_at+INTERVAL '1 day' WHERE payment_request_id=223")}return result}};
 const n=delivered.length;const res=await dispatch(race,s,{paymentId:'223',kind:'approved',send:mock});
 assert.ok(changed);assert.equal(res.review,1);assert.equal(delivered.length,n);assert.equal((await get(223,'approved')).last_result,'event_content_changed');
});
test.after(async()=>{await db.close()});
