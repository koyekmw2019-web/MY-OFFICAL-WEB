import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import {randomUUID,createHmac} from 'node:crypto';
import { PLAN_PRICE, PLAN_DAYS } from '../netlify/functions/_shared/security.mts';
import * as fx from '../netlify/functions/_shared/payment-quote.mts';
import {afterPaymentCommit} from '../netlify/functions/_shared/customer-email.mts';
const now=Date.now(),secret='fixture-only-secret-not-a-production-key-123456';
const dest=fx.readDestination(JSON.stringify({holder:'QA TEST ONLY',phone:'09000000000',number:'0000-0000-0000-0000'}));
const signed=q=>{const payload=Buffer.from(JSON.stringify(q)).toString('base64url');return payload+'.'+createHmac('sha256',secret).update(payload).digest('base64url')};
test('four approved fixed MMK prices, JPY unchanged, invalid plan rejected',()=>{
 assert.deepEqual(Object.keys(PLAN_PRICE).map(p=>fx.fixedMMK(p)),[30000,60000,90000,150000]);
 assert.deepEqual(Object.values(PLAN_PRICE),[1000,2000,3000,5000]);
 for(const p of ['toString','__proto__','invalid'])assert.throws(()=>fx.fixedMMK(p));
 assert(Object.isFrozen(fx.FIXED_MMK_PRICES));
});
test('signed fixed quote binds identity, plan, amount, destination, version and validity',()=>{
 const {quote,token}=fx.signQuote('test-user','month',dest,secret,now);
 assert.equal(quote.amountMMK,60000);assert.equal(quote.amountYen,2000);assert.equal(quote.expiresAt-now,30*60000);
 assert.equal(quote.source,'YKOC Fixed');assert.equal(quote.priceVersion,fx.FIXED_PRICE_VERSION);
 assert.equal(quote.rate,undefined);assert.equal(quote.rateUpdatedAt,undefined);
 assert.deepEqual(fx.verifyQuote(token,'test-user','month',secret,now+100),quote);
 assert.throws(()=>fx.verifyQuote(token,'other-user','month',secret,now+100));
 assert.throws(()=>fx.verifyQuote(token,'test-user','year',secret,now+100));
 const [payload,sig]=token.split('.');const forged=JSON.parse(Buffer.from(payload,'base64url'));forged.amountMMK=1;
 assert.throws(()=>fx.verifyQuote(Buffer.from(JSON.stringify(forged)).toString('base64url')+'.'+sig,'test-user','month',secret,now+100));
 assert.throws(()=>fx.verifyQuote(token,'test-user','month','wrong-secret'.repeat(4),now+100));
 assert.equal(fx.verifyQuote(token,'test-user','month',secret,quote.expiresAt+1000).amountMMK,60000);
 assert.throws(()=>fx.verifyQuote(token,'test-user','month',secret,quote.expiresAt+fx.RECEIPT_GRACE_MS+1));
 assert.equal(fx.publicQuote(quote).destination,undefined);assert.equal(fx.publicQuote(quote).userId,undefined);
});
test('existing signed historical amount is not repriced by new fixed price table',()=>{
 const {quote}=fx.signQuote('test-user','month',dest,secret,now);
 const old={...quote,priceVersion:'2026-11-30-fixed-v1',amountMMK:57200};
 const verified=fx.verifyQuote(signed(old),'test-user','month',secret,now+100);
 assert.equal(verified.amountMMK,57200);
 assert(fx.validStoredQuote(verified,'month',2000));
 assert.equal(fx.fixedMMK('month'),60000);
 for(const patch of [{source:'unknown'},{amountMMK:0},{amountMMK:'60000'},{rate:'28'},{priceVersion:''},{currency:'JPY'},{plan:'year'}])
  assert.throws(()=>fx.verifyQuote(signed({...old,...patch}),'test-user','month',secret,now+100));
});
test('legacy SBI signed requests still verify offline, never fetched or repriced',()=>{
 const {quote}=fx.signQuote('test-user','month',dest,secret,now);
 const {priceVersion,...fixed}=quote;
 const old={...fixed,source:'SBI Remit',rate:'28.773400',rateUpdatedAt:new Date(now-1000).toISOString(),amountMMK:57547};
 assert.equal(fx.verifyQuote(signed(old),'test-user','month',secret,now+100).amountMMK,57547);
 assert(fx.validStoredQuote(old,'month',2000));
 assert.throws(()=>fx.verifyQuote(signed({...old,amountMMK:60000}),'test-user','month',secret,now+100));
});
const source=(p)=>readFileSync(new URL('../netlify/functions/'+p,import.meta.url),'utf8');
test('no external FX adapter or rate activation dependencies remain; valid recipient and key still mandatory',()=>{
 const conf=source('_shared/payment-config.mts');
 const code=stripTypeScriptTypes(conf,{mode:'strip'}).replace(/^import .*;$/gm,'').replace(/export /g,'');
 const envs={EXAM_CB_PAY_JSON:JSON.stringify(dest),EXAM_PAYMENT_QUOTE_SECRET:secret,EXAM_MMK_ENABLED:'true'};
 const ctx={...fx,URL,env:k=>envs[k]};vm.createContext(ctx);vm.runInContext(code+'\nglobalThis.checkConfig=cbConfig;',ctx);
 assert.equal(ctx.checkConfig().destination.holder,'QA TEST ONLY');
 assert.equal(ctx.checkConfig().rateUrl,undefined);
 envs.EXAM_MMK_ENABLED='false';assert.equal(ctx.checkConfig(),null);envs.EXAM_MMK_ENABLED='true';
 envs.EXAM_PAYMENT_QUOTE_SECRET='too short';assert.equal(ctx.checkConfig(),null);envs.EXAM_PAYMENT_QUOTE_SECRET=secret;
 envs.EXAM_CB_PAY_JSON='{}';assert.equal(ctx.checkConfig(),null);
 assert.doesNotMatch(conf,/EXAM_SBI|rateUrl|remit\.co\.jp/);
 assert.doesNotMatch(source('exam-payment-quote.mts'),/fetchSbiRate|EXAM_SBI|await fetch/);
 assert.doesNotMatch(source('_shared/payment-quote.mts'),/fetchSbiRate|SBI_PUBLIC_EXCHANGE_URL|await fetch/);
});
test('actual shared admin guard fails closed for missing and malformed Identity roles', async()=>{
 const code=stripTypeScriptTypes(source('_shared/auth.mts'),{mode:'strip'}).replace(/^import .*;$/gm,'').replace(/export /g,'');
 let identity=null; const ctx={Response,console,getUser:async()=>identity};vm.createContext(ctx);vm.runInContext(code+'\nglobalThis.guard=requireAdmin;',ctx);
 const deny=async(expected)=>assert.rejects(ctx.guard(),e=>e instanceof Response&&e.status===expected);
 await deny(401);
 for(const roles of [undefined,null,[],['member'],['Admin'], 'admin', {0:'admin'}, ['admin',7], [null,'admin']]){
  identity={id:'qa-member',email:'qa@example.invalid',roles};await deny(403);
 }
 identity={id:'qa-admin',email:'qa@example.invalid',roles:['member','admin']};assert.equal(await ctx.guard(),identity);
});
function handler(p,ctx){
 const code=stripTypeScriptTypes(source(p),{mode:'strip'}).replace(/^import .*;$/gm,'').replace('export default async','globalThis.handler=async');
 const sandbox={Response,Request,Date,File,FormData,URL,JSON,console,randomUUID,PLAN_PRICE,PLAN_DAYS,afterPaymentCommit,...fx,...ctx};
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
const shared={...auth,getDatabase:()=>db,quoteSchemaReady:async()=>ready,japanBanks:()=>[{bank:'Japan QA Bank'}],cbConfig:()=>configured?{destination:dest,secret}:null,env:k=>k==='EXAM_PAYMENT_QUOTE_SECRET'?secret:undefined,getStore:()=>({set:async()=>{blobs++},delete:async()=>{blobs--}}),sendAdminPaymentEmail:async()=>{emails++;return {sent:true}},fetch:async()=>{quoteCalls++;throw Error('External requests forbidden')}};
const quoteHandler=handler('exam-payment-quote.mts',shared),submitHandler=handler('exam-payment-submit.mts',shared),bankHandler=handler('exam-bank-details.mts',shared);
const makeForm=(bank,token,plan='month')=>{const f=new FormData();f.append('plan',plan);f.append('name','QA TEST');f.append('bank',bank);f.append('transferDate','2026-12-01');f.append('receipt',new File(['qa'], 'qa.png',{type:'image/png'}));if(token)f.append('quoteToken',token);return f};
test('bank details preserve JPY, MMK is feature gated, unauthorized denied',async()=>{
 const r=await bankHandler(new Request('https://qa.example.test'));const bank=await r.json();assert.deepEqual(bank.banks,[{bank:'Japan QA Bank'}]);assert.deepEqual(bank.mmkPrices,{week:30000,month:60000,'3months':90000,year:150000});
 ready=false;assert.equal((await (await bankHandler(new Request('https://qa.example.test'))).json()).mmkAvailable,false);ready=true;
 configured=false;assert.equal((await (await bankHandler(new Request('https://qa.example.test'))).json()).mmkAvailable,false);
 signedIn=false;assert.equal((await bankHandler(new Request('https://qa.example.test'))).status,401);signedIn=true;configured=true;
});
test('quote endpoint checks auth, origin, migration, config and ignores client-supplied amounts',async()=>{
 const request=()=>req('POST',{plan:'month'});
 signedIn=false;assert.equal((await quoteHandler(request())).status,401);signedIn=true;
 origin=false;assert.equal((await quoteHandler(request())).status,403);origin=true;
 ready=false;assert.equal((await quoteHandler(request())).status,503);ready=true;
 configured=false;assert.equal((await quoteHandler(request())).status,503);configured=true;
 assert.equal((await quoteHandler(req('POST',{plan:'toString'}))).status,400);
 const q=await (await quoteHandler(req('POST',{plan:'year',amountMMK:1,rate:0.01}))).json();assert.equal(q.quote.amountMMK,150000);assert.equal(quoteCalls,0);
});
test('JPY unchanged; CB Pay requires signed quote, locks amount, no duplicate payment',async()=>{
 const jp=await submitHandler(req('POST',makeForm('Japan QA Bank')));assert.equal(jp.status,200);assert.equal(records[0].amountYen,2000);assert.equal(records[0].quote,null);
 const issued=await (await quoteHandler(req('POST',{plan:'month'}))).json();assert.equal(issued.quote.amountMMK,60000);
 assert.equal((await submitHandler(req('POST',makeForm(fx.CB_PAY_KEY)))).status,400);
 assert.equal((await submitHandler(req('POST',makeForm('Japan QA Bank',issued.token)))).status,400);
 user='other';assert.equal((await submitHandler(req('POST',makeForm(fx.CB_PAY_KEY,issued.token)))).status,400);user='qa-user';
 assert.equal((await submitHandler(req('POST',makeForm(fx.CB_PAY_KEY,issued.token,'year')))).status,400);
 const r=await submitHandler(req('POST',makeForm(fx.CB_PAY_KEY,issued.token)));assert.equal(r.status,200);assert.equal(records[1].quote.amountMMK,60000);assert.equal(records[1].status,'pending');
 const replay=await (await submitHandler(req('POST',makeForm(fx.CB_PAY_KEY,issued.token)))).json();assert.equal(replay.duplicate,true);assert.equal(replay.paymentId,2);
 assert.equal(records.length,2);assert.equal(blobs,2);assert.equal(emails,2);
});
test('Admin must confirm actual MMK, JPY approval remains unchanged',async()=>{
 const issued=fx.signQuote('qa-user','month',dest,secret,now);
 let row={id:10,user_id:'qa-user',status:'pending',bank_key:fx.CB_PAY_KEY,plan_code:'month',amount_yen:2000,payment_quote:issued.quote};
 let inserts=0,rolled=0,commits=0;
 const confirmations=[];
 const db2={pool:{connect:async()=>({release(){},query:async(q)=>{if(q==='BEGIN')return {rows:[]};if(q==='COMMIT'){commits++;return {rows:[]}}if(q==='ROLLBACK'){rolled++;return {rows:[]}}if(q.startsWith('SELECT *'))return {rows:[row]};if(q.startsWith("UPDATE exam_payment_requests SET status='approved'"))return {rows:[{approved_at:new Date(now).toISOString()}]};if(q.startsWith('INSERT INTO exam_paid_access')){inserts++;return {rows:[]}}throw Error(q)}})}};
 const h=handler('exam-admin-payments.mts',{...shared,getDatabase:()=>db2,
  afterPaymentCommit:(_db,_context,id)=>confirmations.push({id,inserts,commits})});
 admin=false;assert.equal((await h(req('POST',{paymentId:10,action:'approve',confirmedMMK:60000}))).status,403);
 admin=true;assert.equal((await h(req('POST',{paymentId:10,action:'approve'}))).status,400);
 assert.equal((await h(req('POST',{paymentId:10,action:'approve',confirmedMMK:1}))).status,400);assert.equal(inserts,0);assert.equal(rolled,2);assert.deepEqual(confirmations,[]);
 assert.equal((await h(req('POST',{paymentId:10,action:'approve',confirmedMMK:60000}))).status,200);assert.equal(inserts,1);
 assert.deepEqual(confirmations,[{id:10,inserts:1,commits:1}]);
 row={...row,id:11,bank_key:'Japan QA Bank',payment_quote:null};assert.equal((await h(req('POST',{paymentId:11,action:'approve'}))).status,200);assert.equal(inserts,2);
 assert.deepEqual(confirmations,[{id:10,inserts:1,commits:1},{id:11,inserts:2,commits:2}]);
});
