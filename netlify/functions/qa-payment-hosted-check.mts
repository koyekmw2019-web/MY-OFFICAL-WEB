/** TEMPORARY QA-ONLY diagnostic. Never merge this file or fixture module to main.
 * No customer accounts, real recipient, bank transfer, email or YKCR.
 * Uses live QA-only DB/Blob bindings, actual candidate handler source, mock
 * app identity, synthetic rate fixtures, and ONE read-only official rate check.
 */
import type { Context } from '@netlify/functions';
import {getDatabase} from '@netlify/database';
import {getStore} from '@netlify/blobs';
import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {PLAN_PRICE,PLAN_DAYS} from './_shared/security.mts';
import * as fx from './_shared/payment-quote.mts';
import {source} from './_shared/qa-payment-handler-fixtures.mts';
const SITE='d96085af-9caa-470e-a39c-fd02cd2b0183';
const TEAM='6b00669b8ca1a2a210030417';
const HOST='yekun-ui-private-preview.netlify.app';
const HEADERS={'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'"};
const page= (content:string,status=200)=>new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Private Payment Backend QA</title><body style="font:16px system-ui;max-width:720px;margin:32px auto;padding:16px"><h1>Private payment backend QA</h1><p>QA test only. No money transfers. No customer data.</p>'+content+'</body></html>',{status,headers:{...HEADERS,'Content-Type':'text/html; charset=utf-8'}});
const escape=(s:string)=>s.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]!));
const guard=(req:Request,ctx:Context)=>ctx.site.id===SITE&&ctx.account.id===TEAM&&!!ctx.user?.id&&new URL(req.url).hostname===HOST;
export async function runQA(db:any,store:any,rateFetcher=fx.fetchSbiRate) {
 const id='payment-qa-'+randomUUID(), adminId=id+'-admin', otherId=id+'-other';
 const results:string[]=[];
 const keys=new Set<string>();
 const lock=await db.pool.connect();
 let locked=false, safe=false, phase='Isolation check';
 const pass=(name:string)=>{results.push('PASS: '+name)};
 const check=async (name:string,fn:()=>Promise<void>)=>{phase=name;await fn();pass(name)};
 try{
  const [acq]=(await lock.query("SELECT pg_try_advisory_lock(611292612) AS locked")).rows;
  if(!acq?.locked)throw Error('Another QA test running');locked=true;
  const [isolation]=await db.sql`SELECT (SELECT count(*) FROM exam_payment_requests)::int AS payments,(SELECT count(*) FROM exam_paid_access)::int AS access,(SELECT count(*) FROM exam_attempts)::int AS attempts,(SELECT count(*) FROM exam_students)::int AS students`;
  assert.equal(Number(isolation.payments),0);assert.equal(Number(isolation.access),0);assert.equal(Number(isolation.attempts),0);assert.equal(Number(isolation.students),0);safe=true;pass('Private QA database is isolated and contains no payment, access, exam or student records');
  const settings:Record<string,string>={EXAM_BANK_ACCOUNTS_JSON:JSON.stringify([{bank:'QA JAPAN ONLY'}]),EXAM_CB_PAY_JSON:JSON.stringify({holder:'QA TEST ONLY — DO NOT TRANSFER',phone:'09000000000',number:'0000-0000-0000-0000'}),EXAM_SBI_RATE_FEED_URL:fx.SBI_PUBLIC_EXCHANGE_URL,EXAM_PAYMENT_QUOTE_SECRET:randomUUID()+randomUUID(),EXAM_MMK_ENABLED:'true'};
  const env=(k:string)=>settings[k];
  const payer={id,email:'payment-qa@example.invalid',roles:[] as string[]};
  let user:any=payer,validOrigin=true,rateMode='valid',rateCalls=0,mailCalls=0;
  const ctx:any={Response,Request,URL,Date,File,FormData,JSON,console:{error(){},log(){}},randomUUID,PLAN_PRICE,PLAN_DAYS,...fx,env,getDatabase:()=>db,getUser:async()=>user,verifyRequestOrigin:()=>{if(!validOrigin)throw new Response('Forbidden',{status:403})},getStore:()=>({set:async(k:string,v:File,opts:any)=>{assert.ok(k.startsWith(id+'/'));await store.set(k,v,opts);keys.add(k)},delete:async(k:string)=>{assert.ok(k.startsWith(id+'/'));await store.delete(k);keys.delete(k)}}),sendAdminPaymentEmail:async()=>{mailCalls++;return {sent:false,reason:'qa_no_external_mail'}},fetchSbiRate:async()=>{rateCalls++;const now=Date.now();if(rateMode==='unavailable')throw Error('Fixture outage');return fx.validateRate({source:'SBI Remit',direction:'JPY/MMK',method:'bank',rate:'28.773400',updatedAt:new Date(rateMode==='stale'?now-fx.MAX_RATE_AGE_MS-1:now-1000).toISOString()},now)}};
  const load=(p:keyof typeof source)=>{const scope={...ctx};vm.createContext(scope);vm.runInContext(source[p]+'\n'+(p==='_shared/auth.mts'?'globalThis.out={requireUser,requireAdmin,asResponse};':p==='_shared/payment-config.mts'?'globalThis.out={cbConfig,japanBanks,quoteSchemaReady};':'globalThis.out=handle;'),scope);return (scope as any).out};
  Object.assign(ctx,load('_shared/auth.mts'),load('_shared/payment-config.mts'));
  const quote=load('exam-payment-quote.mts'), submit=load('exam-payment-submit.mts'), admin=load('exam-admin-payments.mts'), bank=load('exam-bank-details.mts'), history=load('exam-my-activity.mts');
  const get=()=>new Request('https://'+HOST+'/api');
  const post=(body:any)=>new Request('https://'+HOST+'/api',{method:'POST',body:body instanceof FormData?body:JSON.stringify(body),headers:body instanceof FormData?undefined:{'content-type':'application/json'}});
  const form=(bankKey:string,plan='month',token='',type='image/png')=>{const f=new FormData();f.set('bank',bankKey);f.set('plan',plan);f.set('name','QA ONLY');f.set('transferDate',new Date().toISOString().slice(0,10));f.set('receipt',new File(['qa synthetic receipt'], 'synthetic.png',{type}));if(token)f.set('quoteToken',token);return f};
  const counts=async()=>{const [r]=await db.sql`SELECT (SELECT count(*) FROM exam_payment_requests WHERE user_id=${id})::int AS payments,(SELECT count(*) FROM exam_paid_access WHERE user_id=${id})::int AS access`;return [Number(r.payments),Number(r.access)]};
  let jpBody:any,pending:any,issued:any;
  const readyBefore=await ctx.quoteSchemaReady(db);
  await check('Legacy JPY payment and history; MMK source disabled',async()=>{const jp=await submit(post(form('QA JAPAN ONLY')));assert.equal(jp.status,200);jpBody=await jp.json();assert.equal((await(await history(get())).json()).payments[0].payment_quote,null);assert.equal((await(await bank(get())).json()).mmkAvailable,false);assert.equal((await quote(post({plan:'month'}))).status,503);assert.equal(rateCalls,0);});
  settings.EXAM_SBI_PUBLIC_FEED_VERIFIED='true'; // in-memory fixture ONLY
  if(!readyBefore)await check('Schema gate refuses MMK before migration',async()=>{assert.equal((await quote(post({plan:'month'}))).status,503);assert.equal(rateCalls,0)});
  await check('Staged additive migration applied to QA DB only; JPY preserved',async()=>{
   // Transaction uses same advisory-locked client and never touches another site.
   for(let i=0;i<2;i++){await lock.query('BEGIN');try{await lock.query('ALTER TABLE exam_payment_requests ADD COLUMN IF NOT EXISTS payment_quote JSONB');await lock.query("CREATE UNIQUE INDEX IF NOT EXISTS exam_payment_quote_unique ON exam_payment_requests ((payment_quote->>'id')) WHERE payment_quote IS NOT NULL");await lock.query('COMMIT')}catch(e){await lock.query('ROLLBACK');throw e}}
   assert.equal(await ctx.quoteSchemaReady(db),true);assert.deepEqual(await counts(),[1,0]);
  });
  await check('Synthetic unauthenticated/invalid-origin checkout rejected',async()=>{user=null;assert.equal((await quote(post({plan:'month'}))).status,401);user=payer;validOrigin=false;assert.equal((await quote(post({plan:'month'}))).status,403);validOrigin=true;assert.equal(rateCalls,0)});
  await check('Stale and unavailable fixture rates fail closed',async()=>{for(const mode of ['stale','unavailable']){rateMode=mode;assert.equal((await quote(post({plan:'month'}))).status,503)}rateMode='valid';assert.deepEqual(await counts(),[1,0])});
  await check('All four plan prices produce correct signed MMK fixture quotes',async()=>{for(const [plan,amount] of Object.entries({week:28774,month:57547,'3months':86321,year:143867})){const res=await quote(post({plan}));assert.equal(res.status,200);const d=await res.json();assert.equal(d.quote.amountMMK,amount);assert.equal(d.quote.amountYen,PLAN_PRICE[plan]);assert.equal(d.quote.userId,undefined);if(plan==='month')issued=d;}});
  await check('Invalid, tampered, wrong-plan/user and wrong-file submissions rejected',async()=>{assert.equal((await submit(post(form(fx.CB_PAY_KEY)))).status,400);assert.equal((await submit(post(form(fx.CB_PAY_KEY,'month',issued.token.slice(0,-10)+'aaaaaaaaaa')))).status,400);assert.equal((await submit(post(form(fx.CB_PAY_KEY,'year',issued.token)))).status,400);assert.equal((await submit(post(form(fx.CB_PAY_KEY,'month',issued.token,'text/plain')))).status,400);user={...payer,id:otherId};assert.equal((await submit(post(form(fx.CB_PAY_KEY,'month',issued.token)))).status,400);user=payer;assert.deepEqual(await counts(),[1,0]);assert.equal(keys.size,1)});
  await check('Real QA DB and Blob save one signed receipt; no access before approval',async()=>{const p=await submit(post(form(fx.CB_PAY_KEY,'month',issued.token)));assert.equal(p.status,200);pending=await p.json();assert.equal(pending.status,'pending');assert.deepEqual(await counts(),[2,0]);const duplicate=await(await submit(post(form(fx.CB_PAY_KEY,'month',issued.token)))).json();assert.equal(String(duplicate.paymentId),String(pending.paymentId));assert.equal(duplicate.duplicate,true);assert.equal(keys.size,2);for(const k of keys)assert.equal(await store.get(k),'qa synthetic receipt');assert.equal(mailCalls,2)});
  await check('Member history masks signed recipient and user ID; non-admin denied',async()=>{const h=await history(get());assert.equal(h.status,200);const ps=(await h.json()).payments;assert.equal(ps.find((x:any)=>String(x.id)===String(jpBody.paymentId)).payment_quote,null);const q=ps.find((x:any)=>String(x.id)===String(pending.paymentId)).payment_quote;assert.equal(q.amountMMK,57547);assert.equal(q.userId,undefined);assert.equal(q.destination,undefined);assert.equal((await admin(get())).status,403);assert.equal((await admin(post({paymentId:pending.paymentId,action:'approve',confirmedMMK:57547}))).status,403)});
  await check('Admin must match actual MMK; one approval grants exactly 30 days',async()=>{user={id:adminId,email:'payment-qa-admin@example.invalid',roles:['admin']};const rows=(await(await admin(get())).json()).payments;assert.equal(rows.find((x:any)=>String(x.id)===String(pending.paymentId)).payment_quote.amountMMK,57547);for(const confirmedMMK of [1,'57547',null])assert.equal((await admin(post({paymentId:pending.paymentId,action:'approve',confirmedMMK}))).status,400);assert.deepEqual(await counts(),[2,0]);assert.equal((await admin(post({paymentId:pending.paymentId,action:'approve',confirmedMMK:57547}))).status,200);const [a]=await db.sql`SELECT starts_at,expires_at FROM exam_paid_access WHERE user_id=${id}`;assert.equal(+new Date(a.expires_at)-+new Date(a.starts_at),30*86400000);assert.equal((await admin(post({paymentId:pending.paymentId,action:'approve',confirmedMMK:57547}))).status,409);assert.deepEqual(await counts(),[2,1])});
  await check('Japan Bank legacy approval still works',async()=>{assert.equal((await admin(post({paymentId:jpBody.paymentId,action:'approve'}))).status,200);assert.deepEqual(await counts(),[2,2])});
  await check('Late receipt keeps original quote and remains pending',async()=>{user=payer;const old=Date.now()-31*60000;const rate:fx.Rate={source:'SBI Remit',direction:'JPY/MMK',method:'bank',rate:'28.773400',updatedAt:new Date(old-1000).toISOString()};const late=fx.signQuote(user.id,'week',rate,fx.readDestination(settings.EXAM_CB_PAY_JSON)!,settings.EXAM_PAYMENT_QUOTE_SECRET,old);const r=await submit(post(form(fx.CB_PAY_KEY,'week',late.token)));assert.equal(r.status,200);assert.equal((await r.json()).lateSubmission,true);assert.deepEqual(await counts(),[3,2]);});
  // One single published-rate read from the server. No payment quote/record
  // created using it. Source permanence/authorisation still requires verification.
  phase='Hosted SBI read-only sample';
  try {const r=await rateFetcher(fx.SBI_PUBLIC_EXCHANGE_URL);pass('Hosted SBI read-only sample: '+r.rate+' MMK/JPY; '+r.updatedAt+'; no transfers');}
  catch {results.push('NOT VERIFIED: hosted SBI sample unavailable/stale; checkout activation remains OFF');}
 }catch(e:any){results.push('FAIL: '+phase+' ('+(e?.code&&/^[A-Z0-9_]{1,12}$/.test(e.code)?e.code:e?.name==='AssertionError'?'assertion':'runtime')+')');}
 finally{
  if(safe){try{await db.sql`DELETE FROM exam_paid_access WHERE user_id=${id}`;await db.sql`DELETE FROM exam_payment_requests WHERE user_id=${id}`;for(const k of keys)await store.delete(k);const [r]=await db.sql`SELECT (SELECT count(*) FROM exam_payment_requests WHERE user_id=${id})::int AS payments,(SELECT count(*) FROM exam_paid_access WHERE user_id=${id})::int AS access`;assert.equal(Number(r.payments),0);assert.equal(Number(r.access),0);pass('Synthetic test rows and receipts cleaned; additive QA schema retained')}catch{results.push('FAIL: synthetic cleanup (no customer data)')}}
  if(locked)try{await lock.query('SELECT pg_advisory_unlock(611292612)')}catch{}
  lock.release();
 }
 return results;
}
export default async(req:Request,ctx:Context)=>{
 if(!guard(req,ctx))return new Response('Not found',{status:404,headers:HEADERS});
 if(req.method==='GET')return page('<form method="post"><button name="mode" value="rate" style="padding:14px">Read-only SBI rate diagnosis</button></form><p>Real hosted database and Blob, synthetic app roles, one read-only SBI sample. No real accounts, money or email.</p>');
 if(req.method!=='POST'||req.headers.get('origin')!=='https://'+HOST)return new Response('Forbidden',{status:403,headers:HEADERS});
 if(Netlify.env.get('EXAM_MMK_ENABLED')==='true'||Netlify.env.get('EXAM_SBI_PUBLIC_FEED_VERIFIED')==='true'||Netlify.env.get('RESEND_API_KEY')||Netlify.env.get('EXAM_CB_PAY_JSON'))return page('<p>Blocked: checkout or notification configuration is not isolated.</p>',409);
 const form=await req.formData();
 if(form.get('mode')==='rate'){
  const start=Date.now();let status:number|undefined, stamp:string|undefined, format=false, observedRate:string|undefined;
  try{
   const rate=await fx.fetchSbiRate(fx.SBI_PUBLIC_EXCHANGE_URL,async(u,opts)=>{
    const r=await fetch(u,opts);status=r.status;
    try{const data=await r.clone().json();if(typeof data.last_update==='string'&&/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(data.last_update)){stamp=data.last_update;format=true;}if(typeof data.rate==='string'&&/^\d{1,3}(?:\.\d{1,6})?$/.test(data.rate))observedRate=data.rate;}catch{}
    return r;
   });
   return page('<pre>PASS: live read-only SBI source validated. HTTP '+status+'; '+(Date.now()-start)+'ms; updated '+escape(rate.updatedAt)+'; '+escape(rate.rate)+' MMK/JPY. Checkout remains OFF.</pre>');
  }catch(e:any){
   let reason='transport or invalid source response';
   if(e?.name==='TimeoutError'||e?.name==='AbortError')reason='request timeout';
   else if(status!==undefined&&status!==200)reason='HTTP '+status;
   else if(stamp&&Date.parse(stamp.replace(' ','T')+'+09:00')<start-fx.MAX_RATE_AGE_MS)reason='source timestamp exceeds 120-minute freshness limit';
   return page('<pre style="white-space:pre-wrap">NOT VERIFIED: '+escape(reason)+'; HTTP '+(status??'no response')+'; '+(Date.now()-start)+'ms; timestamp '+escape(stamp??'not present')+'; format '+(format?'recognized':'unrecognized')+'; source rate '+escape(observedRate??'not present')+' (not a quote). Checkout remains OFF.</pre>');
  }
 }
 return page('<p>Only read-only diagnosis is enabled for this deploy.</p>',405);
};
