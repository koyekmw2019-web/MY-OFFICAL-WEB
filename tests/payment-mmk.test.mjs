import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import {randomUUID} from 'node:crypto';
import { PLAN_PRICE, PLAN_DAYS } from '../netlify/functions/_shared/security.mts';
import * as fx from '../netlify/functions/_shared/payment-quote.mts';
const now=Date.now(),secret='fixture-only-secret-not-a-production-key-123456';
const rate={source:'SBI Remit',direction:'JPY/MMK',method:'bank',rate:'28.773400',updatedAt:new Date(now-1000).toISOString()};
const dest=fx.readDestination(JSON.stringify({holder:'QA TEST ONLY',phone:'09000000000',number:'0000-0000-0000-0000'}));
test('four prices, exact fixed-point round up, invalid plan',()=>{
 assert.deepEqual(Object.keys(PLAN_PRICE).map(p=>fx.calculateMMK(p,rate.rate)),[28774,57547,86321,143867]);
 assert.throws(()=>fx.calculateMMK('toString',rate.rate));assert.throws(()=>fx.calculateMMK('month','0'));assert.throws(()=>fx.calculateMMK('month','1e2'));
});
test('strict rate direction, bank method, source and timestamp validation',()=>{
 assert.equal(fx.validateRate(rate,now).rate,rate.rate);
 for(const bad of [{direction:'MMK/JPY'},{method:'cash'},{source:'Other'},{rate:28.7},{rate:'1000'},{updatedAt:new Date(now+1).toISOString()},{updatedAt:new Date(now-fx.MAX_RATE_AGE_MS-1).toISOString()},{updatedAt:'2026-12-01 10:00'}])
  assert.throws(()=>fx.validateRate({...rate,...bad},now));
});
test('hourly SBI rate policy allows a delayed publication but rejects after two hours',()=>{
 assert.equal(fx.MAX_RATE_AGE_MS,120*60000);
 assert.equal(fx.RATE_FETCH_TIMEOUT_MS,12000);
 for(const minutes of [16,60,105,120])assert.equal(fx.validateRate({...rate,updatedAt:new Date(now-minutes*60000).toISOString()},now).rate,rate.rate);
 assert.throws(()=>fx.validateRate({...rate,updatedAt:new Date(now-120*60000-1).toISOString()},now));
});
test('quote binds identity, amount, plan, recipient snapshot and original validity',()=>{
 const {quote,token}=fx.signQuote('test-user','month',rate,dest,secret,now);
 assert.equal(quote.amountMMK,57547);assert.equal(quote.amountYen,2000);assert.equal(quote.expiresAt-now,30*60000);
 assert.deepEqual(fx.verifyQuote(token,'test-user','month',secret,now+100),quote);
 assert.throws(()=>fx.verifyQuote(token,'other-user','month',secret,now+100));
 assert.throws(()=>fx.verifyQuote(token,'test-user','year',secret,now+100));
 const [payload,sig]=token.split('.');const forged=JSON.parse(Buffer.from(payload,'base64url'));forged.amountMMK=1;
 assert.throws(()=>fx.verifyQuote(Buffer.from(JSON.stringify(forged)).toString('base64url')+'.'+sig,'test-user','month',secret,now+100));
 assert.throws(()=>fx.verifyQuote(token,'test-user','month','wrong-secret'.repeat(4),now+100));
 assert.equal(fx.verifyQuote(token,'test-user','month',secret,quote.expiresAt+1000).amountMMK,57547);
 assert.throws(()=>fx.verifyQuote(token,'test-user','month',secret,quote.expiresAt+fx.RECEIPT_GRACE_MS+1));
 assert.equal(fx.publicQuote(quote).destination,undefined);assert.equal(fx.publicQuote(quote).userId,undefined);
});
test('approved feed candidate mocked, cache and stale failure, no unofficial rate',async()=>{
 const url='https://ires.remit.co.jp/qa-test-contract-not-real';
 let calls=0;
 const fetcher=async()=>{calls++;return Response.json(rate)};
 assert.equal((await fx.fetchSbiRate(url,fetcher,now)).rate,rate.rate);
 await fx.fetchSbiRate(url,fetcher,now+5000);assert.equal(calls,1);
 await assert.rejects(()=>fx.fetchSbiRate(url,fetcher,now+fx.MAX_RATE_AGE_MS+1000));
 await assert.rejects(()=>fx.fetchSbiRate('https://untrusted.test',fetcher,now));
 await assert.rejects(()=>fx.fetchSbiRate('http://ires.remit.co.jp/qa',fetcher,now));
 await assert.rejects(()=>fx.fetchSbiRate('https://ires.remit.co.jp/qa-bad',async()=>new Response('<html>no data</html>'),now));
});
test('official public form selector adapter sends only pair and period, refuses stale or malformed response',async()=>{
 const fixed=Date.parse('2026-12-01T05:08:00Z');
 const raw={rate:'28.656300',last_update:'2026-12-01 14:05:52',rates:{'2026-12-01':'28.656300'}};
 assert.equal(fx.parsePublicSbiRate(raw,fixed).updatedAt,'2026-12-01T05:05:52.000Z');
 assert.throws(()=>fx.parsePublicSbiRate({...raw,last_update:'2026-12-01 12:00:00'},fixed));
 assert.throws(()=>fx.parsePublicSbiRate({...raw,rate:'0.006246'},fixed));
 const got=await fx.fetchSbiRate(fx.SBI_PUBLIC_EXCHANGE_URL,async(u,opts)=>{
  assert.equal(String(u),fx.SBI_PUBLIC_EXCHANGE_URL);assert.equal(opts.method,'POST');
  assert.equal(opts.body,'currency=MMK&base=JPY&mode=1week');
  assert.equal(opts.redirect,'error');
  return new Response(JSON.stringify(raw));
 },fixed);
 assert.equal(got.rate,'28.656300');
});
const source=(p)=>readFileSync(new URL('../netlify/functions/'+p,import.meta.url),'utf8');
test('public SBI adapter cannot be enabled before source verification, including normalized URL variants',()=>{
 const configSource=stripTypeScriptTypes(source('_shared/payment-config.mts'),{mode:'strip'}).replace(/^import .*;$/gm,'').replace(/export /g,'');
 const envs={EXAM_CB_PAY_JSON:JSON.stringify(dest),EXAM_PAYMENT_QUOTE_SECRET:secret,EXAM_MMK_ENABLED:'true',EXAM_SBI_RATE_FEED_URL:fx.SBI_PUBLIC_EXCHANGE_URL};
 const context={...fx,URL,env:k=>envs[k]};vm.createContext(context);vm.runInContext(configSource+'\nglobalThis.checkConfig=cbConfig;',context);
 assert.equal(context.checkConfig(),null);
 envs.EXAM_SBI_RATE_FEED_URL=fx.SBI_PUBLIC_EXCHANGE_URL.replace('remit.co.jp/','remit.co.jp:443/');assert.equal(context.checkConfig(),null);
 envs.EXAM_SBI_PUBLIC_FEED_VERIFIED='true';assert.equal(context.checkConfig().destination.holder,'QA TEST ONLY');
 envs.EXAM_MMK_ENABLED='false';assert.equal(context.checkConfig(),null);
});
function handler(p,ctx){
 const code=stripTypeScriptTypes(source(p),{mode:'strip'}).replace(/^import .*;$/gm,'').replace('export default async','globalThis.handler=async');
 const sandbox={Response,Request,Date,File,FormData,URL,JSON,console,randomUUID,PLAN_PRICE,PLAN_DAYS,...fx,...ctx};
 vm.createContext(sandbox);vm.runInContext(code,sandbox);return sandbox.handler;
}
const req=(type,body)=>new Request('https://qa.example.test/api',{method:type,body:body instanceof FormData?body:JSON.stringify(body),headers:body instanceof FormData?undefined:{'Content-Type':'application/json'}});
let user='qa-user', signedIn=true, admin=false, ready=true, configured=true, origin=true, blobs=0, emails=0, quoteCalls=0;
const records=[];
const auth={requireUser:async()=>{if(!signedIn)throw new Response('Unauthorized',{status:401});return {id:user,email:'qa@example.test'}},requireAdmin:async()=>{if(!signedIn)throw new Response('Unauthorized',{status:401});if(!admin)throw new Response('Forbidden',{status:403});return {id:'qa-admin'}},asResponse:e=>e instanceof Response?e:Response.json({error:'Test error'},{status:500}),verifyRequestOrigin:()=>{if(!origin)throw new Response('Forbidden',{status:403})}};
const db={sql:async(q,...params)=>{
 const s=q.join('?');
 if(s.includes('SELECT id,status'))return records.filter(x=>x.user===params[0]&&x.quote?.id===params[1]);
 if(s.includes('INSERT INTO exam_payment_requests')){const quote=params[8]?JSON.parse(params[8]):null;if(quote&&records.some(x=>x.quote?.id===quote.id))return [];const row={id:records.length+1,user:params[0],status:'pending',amountYen:params[4],bankKey:params[5],quote};records.push(row);return [row]}
 throw new Error(s);
 }};
const shared={...auth,getDatabase:()=>db,quoteSchemaReady:async()=>ready,japanBanks:()=>[{bank:'Japan QA Bank'}],cbConfig:()=>configured?{destination:dest,rateUrl:'https://ires.remit.co.jp/test-only',secret}:null,env:k=>k==='EXAM_PAYMENT_QUOTE_SECRET'?secret:undefined,getStore:()=>({set:async()=>{blobs++},delete:async()=>{blobs--}}),sendAdminPaymentEmail:async()=>{emails++;return {sent:true}},fetchSbiRate:async()=>{quoteCalls++;return {...rate,updatedAt:new Date().toISOString()}}};
const quoteHandler=handler('exam-payment-quote.mts',shared),submitHandler=handler('exam-payment-submit.mts',shared),bankHandler=handler('exam-bank-details.mts',shared);
const makeForm=(bank,token,plan='month')=>{const f=new FormData();f.append('plan',plan);f.append('name','QA TEST');f.append('bank',bank);f.append('transferDate','2026-12-01');f.append('receipt',new File(['qa'], 'qa.png',{type:'image/png'}));if(token)f.append('quoteToken',token);return f};
test('bank details preserve JPY, MMK is feature gated, unauthorized denied',async()=>{
 const r=await bankHandler(new Request('https://qa.example.test'));assert.deepEqual((await r.json()).banks,[{bank:'Japan QA Bank'}]);
 configured=false;assert.equal((await (await bankHandler(new Request('https://qa.example.test'))).json()).mmkAvailable,false);
 signedIn=false;assert.equal((await bankHandler(new Request('https://qa.example.test'))).status,401);signedIn=true;configured=true;
});
test('quote endpoint checks auth, origin, migration, config and plan before rate calls',async()=>{
 const request=()=>req('POST',{plan:'month'});
 signedIn=false;assert.equal((await quoteHandler(request())).status,401);signedIn=true;
 origin=false;assert.equal((await quoteHandler(request())).status,403);origin=true;
 ready=false;assert.equal((await quoteHandler(request())).status,503);ready=true;
 configured=false;assert.equal((await quoteHandler(request())).status,503);configured=true;
 assert.equal((await quoteHandler(req('POST',{plan:'toString'}))).status,400);
 assert.equal(quoteCalls,0);
});
test('JPY unchanged; CB Pay requires signed quote, locks amount, no duplicate payment',async()=>{
 const jp=await submitHandler(req('POST',makeForm('Japan QA Bank')));assert.equal(jp.status,200);assert.equal(records[0].amountYen,2000);assert.equal(records[0].quote,null);
 const issued=await (await quoteHandler(req('POST',{plan:'month'}))).json();assert.equal(issued.quote.amountMMK,57547);
 assert.equal((await submitHandler(req('POST',makeForm(fx.CB_PAY_KEY)))).status,400);
 assert.equal((await submitHandler(req('POST',makeForm('Japan QA Bank',issued.token)))).status,400);
 user='other';assert.equal((await submitHandler(req('POST',makeForm(fx.CB_PAY_KEY,issued.token)))).status,400);user='qa-user';
 assert.equal((await submitHandler(req('POST',makeForm(fx.CB_PAY_KEY,issued.token,'year')))).status,400);
 const r=await submitHandler(req('POST',makeForm(fx.CB_PAY_KEY,issued.token)));assert.equal(r.status,200);assert.equal(records[1].quote.amountMMK,57547);assert.equal(records[1].status,'pending');
 const replay=await (await submitHandler(req('POST',makeForm(fx.CB_PAY_KEY,issued.token)))).json();assert.equal(replay.duplicate,true);assert.equal(replay.paymentId,2);
 assert.equal(records.length,2);assert.equal(blobs,2);assert.equal(emails,2);
});
test('Admin must confirm actual MMK, JPY approval remains unchanged',async()=>{
 const issued=fx.signQuote('qa-user','month',rate,dest,secret,now);
 let row={id:10,user_id:'qa-user',status:'pending',bank_key:fx.CB_PAY_KEY,plan_code:'month',amount_yen:2000,payment_quote:issued.quote};
 let inserts=0,rolled=0;
 const db2={pool:{connect:async()=>({release(){},query:async(q)=>{if(q==='BEGIN'||q==='COMMIT')return {rows:[]};if(q==='ROLLBACK'){rolled++;return {rows:[]}}if(q.startsWith('SELECT *'))return {rows:[row]};if(q.startsWith("UPDATE exam_payment_requests SET status='approved'"))return {rows:[{approved_at:new Date(now).toISOString()}]};if(q.startsWith('INSERT INTO exam_paid_access')){inserts++;return {rows:[]}}throw Error(q)}})}};
 const h=handler('exam-admin-payments.mts',{...shared,getDatabase:()=>db2});
 admin=false;assert.equal((await h(req('POST',{paymentId:10,action:'approve',confirmedMMK:57547}))).status,403);
 admin=true;assert.equal((await h(req('POST',{paymentId:10,action:'approve'}))).status,400);
 assert.equal((await h(req('POST',{paymentId:10,action:'approve',confirmedMMK:1}))).status,400);assert.equal(inserts,0);assert.equal(rolled,2);
 assert.equal((await h(req('POST',{paymentId:10,action:'approve',confirmedMMK:57547}))).status,200);assert.equal(inserts,1);
 row={...row,bank_key:'Japan QA Bank',payment_quote:null};assert.equal((await h(req('POST',{paymentId:10,action:'approve'}))).status,200);assert.equal(inserts,2);
});
