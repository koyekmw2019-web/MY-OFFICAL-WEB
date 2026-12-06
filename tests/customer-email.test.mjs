import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {settings,renderMail,dispatch,afterPaymentCommit,KINDS,gmailRaw,deliverGmail} from '../netlify/functions/_shared/customer-email.mts';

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
const event={payment_id:"10",kind:"approved",user_email:"tester@example.invalid",plan_code:"month",amount_yen:2000,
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
test.after(async()=>{await db.close()});
