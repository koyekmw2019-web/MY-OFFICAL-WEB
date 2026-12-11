/** Local integration test: unmodified payment handlers against actual ephemeral
 * PostgreSQL (PGlite), synthetic identity and receipts only.
 * No network, no hosted database, no external email. Set PGLITE_MODULE to the
 * disposable installation's dist/index.js. Run with node --experimental-strip-types.
 */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {stripTypeScriptTypes} from 'node:module';
import {randomUUID} from 'node:crypto';
import vm from 'node:vm';
import {PLAN_PRICE,PLAN_DAYS} from '../netlify/functions/_shared/security.mts';
import {afterPaymentCommit} from '../netlify/functions/_shared/customer-email.mts';
import * as fx from '../netlify/functions/_shared/payment-quote.mts';
if (!process.env.PGLITE_MODULE) throw Error('PGLITE_MODULE must point to a disposable PGlite installation');
const {PGlite}=await import(pathToFileURL(process.env.PGLITE_MODULE));
const pg=new PGlite();
const root=new URL('../',import.meta.url);
const read=p=>readFileSync(new URL(p,root),'utf8');
const run=(q,params=[])=>pg.query(q,params);
const db={sql:async (q,...params)=>(await run(q.reduce((a,b,i)=>i===0?b:a+'$'+i+b,''),params)).rows,pool:{connect:async()=>({query:run,release(){}})}};
const settings={EXAM_BANK_ACCOUNTS_JSON:JSON.stringify([{bank:'QA JAPAN ONLY'}]),EXAM_CB_PAY_JSON:JSON.stringify({holder:'QA TEST ONLY — DO NOT TRANSFER',phone:'09000000000',number:'0000-0000-0000-0000'}),EXAM_PAYMENT_QUOTE_SECRET:'QA-local-disposable-secret-never-deploy-123456',EXAM_MMK_ENABLED:'false'};
const env=k=>settings[k];
let user={id:'qa-payer',email:'qa@example.invalid',roles:[]};let validOrigin=true,rateCalls=0,mailCalls=0;
const receiptStore=new Map();
const ctx={Response,Request,URL,Date,File,FormData,JSON,console,randomUUID,PLAN_PRICE,PLAN_DAYS,afterPaymentCommit,...fx,env,getDatabase:()=>db,getUser:async()=>user,verifyRequestOrigin:()=>{if(!validOrigin)throw new Response('Forbidden',{status:403})},getStore:()=>({set:async(k,v)=>receiptStore.set(k,v),delete:async(k)=>receiptStore.delete(k)}),sendAdminPaymentEmail:async()=>{mailCalls++;return {sent:false,reason:'qa_no_external_mail'}},fetch:async()=>{rateCalls++;throw Error('Unexpected external fetch')}};
const load=(p,extra={})=>{const code=stripTypeScriptTypes(read('netlify/functions/'+p),{mode:'strip'}).replace(/^import .*;$/gm,'').replace('export default async','globalThis.handle=async').replace(/export /g,'');const scope={...ctx,...extra};vm.createContext(scope);vm.runInContext(code+'\n'+(p==='_shared/auth.mts'?'globalThis.out={requireUser,requireAdmin,asResponse};':p==='_shared/payment-config.mts'?'globalThis.out={cbConfig,japanBanks,quoteSchemaReady};':'globalThis.out=handle;'),scope);return scope.out};
Object.assign(ctx,load('_shared/auth.mts'),load('_shared/payment-config.mts'));
const quote=load('exam-payment-quote.mts'), submit=load('exam-payment-submit.mts'), admin=load('exam-admin-payments.mts'), bank=load('exam-bank-details.mts'), history=load('exam-my-activity.mts');
const get=()=>new Request('https://qa.example.invalid/api');
const post=(body)=>new Request('https://qa.example.invalid/api',{method:'POST',body:body instanceof FormData?body:JSON.stringify(body),headers:body instanceof FormData?undefined:{'content-type':'application/json'}});
const form=(bankKey,plan='month',token='',type='image/png')=>{const f=new FormData();f.set('bank',bankKey);f.set('plan',plan);f.set('name','QA ONLY');f.set('transferDate','2026-12-01');f.set('receipt',new File(['qa fixture'],'synthetic.png',{type}));if(token)f.set('quoteToken',token);return f};
const count=async(table)=>(await run('SELECT count(*)::int AS n FROM '+table)).rows[0].n;
const pass=s=>console.log('PASS',s);
try{
 for(const p of ['20261021131500_exam_backend.sql','20261031090000_payment_soft_delete.sql','20261101130000_exam_autosave.sql','20261101140000_v762_hardening.sql'])await pg.exec(read('netlify/database/migrations/'+p));
 // Legacy JPY submission and masked activity remain functional before migration.
 const jp=await submit(post(form('QA JAPAN ONLY')));assert.equal(jp.status,200);const jpBody=await jp.json();assert.equal((await (await history(get())).json()).payments[0].payment_quote,null);assert.equal((await (await bank(get())).json()).mmkAvailable,false);assert.equal((await quote(post({plan:'month'}))).status,503);assert.equal(rateCalls,0);pass('JPY works before staged MMK migration; MMK disabled by feature gate');
 settings.EXAM_MMK_ENABLED='true'; // fixture only, never hosted
 assert.equal((await quote(post({plan:'month'}))).status,503);assert.equal(rateCalls,0);pass('schema gate refuses MMK before migration');
 const migration=read('release/payment-mmk/staged-migrations/20261201090000_payment_mmk_quotes.sql');await pg.exec(migration);await pg.exec(migration);assert.equal(await count('exam_payment_requests'),1);assert.equal(await count('exam_paid_access'),0);pass('staged migration is idempotent and preserves legacy JPY payment');
 user=null;assert.equal((await quote(post({plan:'month'}))).status,401);user={id:'qa-payer',email:'qa@example.invalid',roles:[]};validOrigin=false;assert.equal((await quote(post({plan:'month'}))).status,403);validOrigin=true;assert.equal(rateCalls,0);pass('real shared auth and origin guard prevent quote access');
 settings.EXAM_MMK_ENABLED='false';assert.equal((await quote(post({plan:'month'}))).status,503);settings.EXAM_MMK_ENABLED='true';
 const secret=settings.EXAM_PAYMENT_QUOTE_SECRET;settings.EXAM_PAYMENT_QUOTE_SECRET='short';assert.equal((await quote(post({plan:'month'}))).status,503);settings.EXAM_PAYMENT_QUOTE_SECRET=secret;assert.equal(await count('exam_payment_requests'),1);pass('feature/config fails closed with no payment record');
 const quotes={};for(const [plan,amount] of Object.entries({week:30000,month:60000,'3months':90000,year:150000})){const res=await quote(post({plan}));assert.equal(res.status,200);const data=await res.json();assert.equal(data.quote.amountMMK,amount);assert.equal(data.quote.amountYen,PLAN_PRICE[plan]);assert.equal(data.quote.userId,undefined);quotes[plan]=data;};pass('server generates four exact plan quotes and hides user ID');
 const issued=quotes.month;assert.equal((await submit(post(form(fx.CB_PAY_KEY)))).status,400);const forged=issued.token.slice(0,-10)+'aaaaaaaaaa';assert.equal((await submit(post(form(fx.CB_PAY_KEY,'month',forged)))).status,400);assert.equal((await submit(post(form(fx.CB_PAY_KEY,'year',issued.token)))).status,400);assert.equal((await submit(post(form(fx.CB_PAY_KEY,'month',issued.token,'text/plain')))).status,400);user={id:'other',email:'other@example.invalid',roles:[]};assert.equal((await submit(post(form(fx.CB_PAY_KEY,'month',issued.token)))).status,400);user={id:'qa-payer',email:'qa@example.invalid',roles:[]};assert.equal(await count('exam_payment_requests'),1);assert.equal(receiptStore.size,1);pass('missing/tampered/wrong-user/wrong-plan quote and invalid receipt create no record');
 const pay=await submit(post(form(fx.CB_PAY_KEY,'month',issued.token)));assert.equal(pay.status,200);const pending=await pay.json();assert.equal(pending.status,'pending');assert.equal(await count('exam_paid_access'),0);const duplicate=await (await submit(post(form(fx.CB_PAY_KEY,'month',issued.token)))).json();assert.equal(duplicate.paymentId,pending.paymentId);assert.equal(duplicate.duplicate,true);assert.equal(await count('exam_payment_requests'),2);assert.equal(receiptStore.size,2);assert.equal(mailCalls,2);pass('signed quote and receipt persist once; no access before approval');
 const h=await history(get());assert.equal(h.status,200);const memberPayments=(await h.json()).payments;assert.equal(memberPayments.find(x=>x.id===jpBody.paymentId).payment_quote,null);const member=memberPayments.find(x=>x.id===pending.paymentId);assert.equal(member.payment_quote.amountMMK,60000);assert.equal(member.payment_quote.userId,undefined);assert.equal(member.payment_quote.destination,undefined);assert.equal((await admin(get())).status,403);assert.equal((await admin(post({paymentId:pending.paymentId,action:'approve',confirmedMMK:60000}))).status,403);pass('member history sanitizes quote; non-admin denied');
 // Hosted Netlify Identity member users can omit roles entirely.
 for(const roles of [undefined,null,'admin',{},['admin',null],['member']]){
   user={id:'qa-payer',email:'qa@example.invalid',roles};
   assert.equal((await admin(get())).status,403);
   assert.equal((await admin(post({paymentId:pending.paymentId,action:'approve',confirmedMMK:60000}))).status,403);
 }
 assert.equal(await count('exam_paid_access'),0);pass('missing/malformed real Identity role shapes deny admin reads and approval without 500 or access');
 user={id:'qa-admin',email:'qa-admin@example.invalid',roles:['admin']};const rows=(await (await admin(get())).json()).payments;assert.equal(rows.find(x=>x.id===pending.paymentId).payment_quote.amountMMK,60000);for(const confirmedMMK of [1,'60000',null])assert.equal((await admin(post({paymentId:pending.paymentId,action:'approve',confirmedMMK}))).status,400);assert.equal(await count('exam_paid_access'),0);const approved=await admin(post({paymentId:pending.paymentId,action:'approve',confirmedMMK:60000}));assert.equal(approved.status,200);const access=(await run('SELECT user_id,starts_at,expires_at FROM exam_paid_access')).rows[0];assert.equal(access.user_id,'qa-payer');assert.equal(new Date(access.expires_at)-new Date(access.starts_at),30*86400000);assert.equal((await admin(post({paymentId:pending.paymentId,action:'approve',confirmedMMK:60000}))).status,409);assert.equal(await count('exam_paid_access'),1);pass('exact MMK approval creates one correct 30-day access; mismatch and replay denied');
 assert.equal((await admin(post({paymentId:jpBody.paymentId,action:'approve'}))).status,200);assert.equal(await count('exam_paid_access'),2);pass('legacy JPY admin approval preserved');
 // Late submissions keep the originally signed amount; never recalculate.
 user={id:'qa-payer',email:'qa@example.invalid',roles:[]};const old=Date.now()-31*60000;const late=fx.signQuote(user.id,'week',fx.readDestination(settings.EXAM_CB_PAY_JSON),settings.EXAM_PAYMENT_QUOTE_SECRET,old);const lateRes=await submit(post(form(fx.CB_PAY_KEY,'week',late.token)));assert.equal(lateRes.status,200);assert.equal((await lateRes.json()).lateSubmission,true);assert.equal(await count('exam_paid_access'),2);pass('late receipt preserves original quote; still requires manual approval');
 assert.equal(rateCalls,0);
 console.log('PASS: 13 integration checks using real disposable PostgreSQL; no hosted requests or email.');
}finally{await pg.close()}
