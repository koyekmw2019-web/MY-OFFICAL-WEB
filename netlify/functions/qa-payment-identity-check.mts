/** QA ONLY, temporary. Never merge this function to main.
 * Actual Netlify Identity sessions and candidate HTTP endpoints, synthetic
 * accounts/receipt/quote. No real banks, transfers, mail or YKCR calls.
 * Guarded by the exact isolated project/team, hostname and Netlify team SSO.
 */
import type { Context } from '@netlify/functions';
import { admin, getSettings, login, logout, getUser, verifyRequestOrigin } from '@netlify/identity';
import {getDatabase} from '@netlify/database';
import {getStore} from '@netlify/blobs';
import {randomUUID,randomBytes} from 'node:crypto';
import * as fx from './_shared/payment-quote.mts';
import {env} from './_shared/env.mts';
const SITE='d96085af-9caa-470e-a39c-fd02cd2b0183', TEAM='6b00669b8ca1a2a210030417';
const HOST='yekun-ui-private-preview.netlify.app';
const JAPAN='QA JAPAN ONLY — DO NOT TRANSFER';
const DEST=fx.readDestination(JSON.stringify({holder:'QA TEST ONLY — DO NOT TRANSFER',phone:'09000000000',number:'0000-0000-0000-0000'}))!;
const noCache={'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow'};
const reply=(d:any,status=200)=>Response.json(d,{status,headers:noCache});
const syntheticEmail=(run:string,role:'student'|'admin')=>'payment-qa-'+role+'-'+run+'@example.invalid';
const guard=(req:Request,ctx:Context)=>ctx.site.id===SITE&&ctx.account.id===TEAM&&!!ctx.user?.id&&new URL(req.url).hostname===HOST;
const pw=()=>randomBytes(32).toString('base64url')+'!Qa9';
type Run={owner:string,student?:string,admin?:string,run:string};
const states=()=>getStore({name:'payment-qa-identity-runs',consistency:'strong'});
const receiptStore=()=>getStore({name:'payment-receipts',consistency:'strong'});
const verifySafe=async()=>{
 const banks=JSON.parse(env('EXAM_BANK_ACCOUNTS_JSON')||'[]');
 if(banks.length!==1||banks[0].bank!==JAPAN||banks[0].number!=='0000000'||env('EXAM_MMK_ENABLED')==='true'||env('EXAM_SBI_PUBLIC_FEED_VERIFIED')==='true'||env('RESEND_API_KEY')||env('EXAM_CB_PAY_JSON')||(env('EXAM_PAYMENT_QUOTE_SECRET')||'').length<32) throw Error('unsafe QA configuration');
 const s=await getSettings();if(!s.disableSignup||s.autoconfirm)throw Error('registration not restricted');
};
const readState=async(run:string,ctx:Context):Promise<Run>=>{
 if(!/^[a-f0-9-]{36}$/.test(run))throw Error('invalid run');
 const s=await states().get(run,{type:'json'}) as Run|null;
 if(!s||s.run!==run||s.owner!==ctx.user?.id)throw Error('unknown run');
 return s;
};
const cleanup=async(s:Run)=>{
 const db=getDatabase();const blobs=receiptStore();
 if(s.student){
  const rows=await db.sql`SELECT receipt_blob_key FROM exam_payment_requests WHERE user_id=${s.student}`;
  for(const row of rows){const k=String(row.receipt_blob_key);if(!k.startsWith(s.student+'/'))throw Error('unexpected receipt key');await blobs.delete(k)}
  await db.sql`DELETE FROM exam_paid_access WHERE user_id=${s.student}`;
  await db.sql`DELETE FROM exam_payment_requests WHERE user_id=${s.student}`;
 }
 for(const [role,id] of [['student',s.student],['admin',s.admin]] as const){
  if(!id)continue;const u=await admin.getUser(id);if(u.email!==syntheticEmail(s.run,role))throw Error('unexpected account');await admin.deleteUser(id);
 }
 await states().delete(s.run);
};
function page(){
 const nonce=randomBytes(18).toString('base64url');
 return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Private Identity Payment QA</title><body style="font:16px system-ui;max-width:780px;margin:24px auto;padding:16px"><h1>Private Identity Payment QA</h1><p>TEST ONLY — no transfers, actual hosted app identity and payment APIs. Synthetic signups and quote. Never share account data.</p><button id="run" style="padding:14px">Run real Identity payment QA</button> <button id="rate" style="padding:14px">Read-only SBI rate check</button><pre id="out" style="white-space:pre-wrap"></pre><script nonce="${nonce}">
const out=document.getElementById('out'),runButton=document.getElementById('run'),rateButton=document.getElementById('rate');
const line=(s)=>{out.textContent+=s+'\\n'};
const ok=(condition,label)=>{if(!condition)throw new Error(label);line('PASS: '+label)};
const req=async(name,method='GET',body)=>{const opts={method,credentials:'same-origin',cache:'no-store'};if(body instanceof FormData)opts.body=body;else if(body!==undefined){opts.body=JSON.stringify(body);opts.headers={'Content-Type':'application/json'}};const r=await fetch('/.netlify/functions/'+name,opts);let data;try{data=await r.clone().json()}catch{}return {status:r.status,data,r}};
const qa=async(action,run)=>req('qa-payment-identity-check','POST',{action,run});
const receipt=()=>Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/sP8AAAAASUVORK5CYII='),c=>c.charCodeAt(0));
const form=(bank,token)=>{const f=new FormData();f.set('plan','month');f.set('bank',bank);f.set('name','QA TEST ONLY');f.set('transferDate',new Date().toISOString().slice(0,10));f.set('receipt',new File([receipt()],'qa-synthetic.png',{type:'image/png'}));if(token)f.set('quoteToken',token);return f};
runButton.onclick=async()=>{runButton.disabled=true;rateButton.disabled=true;out.textContent='';let run=null;
try{
 const unauth=await req('exam-bank-details');ok(unauth.status===401,'Actual unauthenticated payment API denied');
 const setup=await qa('setup');if(setup.status!==200)throw Error('QA setup: '+(setup.data?.error||setup.status));run=setup.data.run;const token=setup.data.token,expected=setup.data.amountMMK;
 const student=await req('exam-status');ok(student.status===200&&student.data.authenticated&&student.data.roles.includes('student')&&!student.data.roles.includes('admin')&&!student.data.paid,'Real Student Identity session, not admin, no paid access');
 const bank=await req('exam-bank-details');ok(bank.status===200&&bank.data.banks.length===1&&bank.data.banks[0].bank===setup.data.japan&&bank.data.mmkAvailable===false,'Actual Japan test bank loads; live MMK checkout remains disabled');
 const adminDenied=await req('exam-admin-payments');ok(adminDenied.status===403,'Student cannot access Admin payment list');
 const quoteGate=await req('exam-payment-quote','POST',{plan:'month'});ok(quoteGate.status===503,'Actual live quote endpoint fails closed while source is not verified');
 const invalid=await req('exam-payment-submit','POST',form('cb-pay-mmk',token.slice(0,-8)+'aaaaaaaa'));ok(invalid.status===400,'Actual signed quote tamper rejected');
 const mp=await req('exam-payment-submit','POST',form('cb-pay-mmk',token));ok(mp.status===200&&mp.data.status==='pending'&&mp.data.adminEmailNotification?.sent===false,'Actual MMK synthetic receipt saved, notification not sent');
 const duplicate=await req('exam-payment-submit','POST',form('cb-pay-mmk',token));ok(duplicate.status===200&&duplicate.data.duplicate&&String(duplicate.data.paymentId)===String(mp.data.paymentId),'Actual duplicate MMK receipt prevented');
 const jpy=await req('exam-payment-submit','POST',form(setup.data.japan));ok(jpy.status===200&&jpy.data.status==='pending'&&jpy.data.adminEmailNotification?.sent===false,'Actual legacy JPY receipt saved, notification not sent');
 const pending=await req('exam-status');ok(pending.status===200&&!pending.data.paid&&!!pending.data.pendingPayment,'Pending receipts do not grant access');
 const history=await req('exam-my-activity');const row=history.data?.payments?.find(x=>String(x.id)===String(mp.data.paymentId));ok(history.status===200&&row?.payment_quote?.amountMMK===expected&&!row.payment_quote.userId&&!row.payment_quote.destination,'Actual Student payment history masks private quote fields');
 const deniedReceipt=await req('exam-admin-receipt?paymentId='+mp.data.paymentId);ok(deniedReceipt.status===403,'Student cannot open Admin receipt endpoint');
 const switchA=await qa('admin',run);if(switchA.status!==200)throw Error('Admin setup: '+(switchA.data?.error||switchA.status));
 const adminStatus=await req('exam-status');ok(adminStatus.status===200&&adminStatus.data.roles.includes('admin'),'Real Admin Identity session after login');
 const list=await req('exam-admin-payments');ok(list.status===200&&list.data.payments.length===2&&list.data.payments.some(x=>String(x.id)===String(mp.data.paymentId)&&x.payment_quote.amountMMK===expected),'Actual Admin sees both submitted receipts');
 const read=await req('exam-admin-receipt?paymentId='+mp.data.paymentId);const bytes=new Uint8Array(await read.r.arrayBuffer());ok(read.status===200&&bytes.length===receipt().length&&bytes.every((b,i)=>b===receipt()[i]),'Real Admin retrieves exact uploaded receipt from Netlify Blob');
 const wrong=await req('exam-admin-payments','POST',{paymentId:mp.data.paymentId,action:'approve',confirmedMMK:expected-1});ok(wrong.status===400,'Actual Admin wrong amount rejected');
 const approve=await req('exam-admin-payments','POST',{paymentId:mp.data.paymentId,action:'approve',confirmedMMK:expected});ok(approve.status===200&&approve.data.status==='approved'&&Date.parse(approve.data.expiresAt)-Date.parse(approve.data.startsAt)===30*86400000,'Actual exact Admin approval grants 30 days');
 const replay=await req('exam-admin-payments','POST',{paymentId:mp.data.paymentId,action:'approve',confirmedMMK:expected});ok(replay.status===409,'Actual repeat approval rejected');
 const switchS=await qa('student',run);if(switchS.status!==200)throw Error('Student relogin: '+(switchS.data?.error||switchS.status));
 const paid=await req('exam-status');ok(paid.status===200&&!!paid.data.paid&&!paid.data.roles.includes('admin')&&Date.parse(paid.data.paid.expires_at)-Date.parse(paid.data.paid.starts_at)===30*86400000,'Actual Student sees correct paid access after Admin review');
 const hist2=await req('exam-my-activity');ok(hist2.data?.payments?.some(x=>String(x.id)===String(mp.data.paymentId)&&x.status==='approved'),'Actual Student history reflects approved payment');
 ok((await req('exam-admin-payments')).status===403,'Real Student relogin does not retain Admin permissions');
}catch(e){line('FAIL: '+e.message)}
finally{
 if(run){try{const clean=await qa('cleanup',run);ok(clean.status===200&&clean.data.cleaned&&clean.data.remainingUsers===0&&clean.data.remainingPayments===0&&clean.data.remainingAccess===0,'Synthetic Identity accounts, receipts and records removed');const end=await req('exam-bank-details');ok(end.status===401,'Logged out; real payment API denied again')}catch(e){line('FAIL: Cleanup '+e.message)}}
 runButton.disabled=false;rateButton.disabled=false;line('QA finished. MMK remains OFF.');
}};
rateButton.onclick=async()=>{rateButton.disabled=true;runButton.disabled=true;try{const r=await qa('rate');line((r.status===200?r.data?.message:'NOT VERIFIED: rate diagnostic error')||'NOT VERIFIED');}catch{line('NOT VERIFIED: rate diagnostic unavailable')}finally{rateButton.disabled=false;runButton.disabled=false}};
</script></body></html>`,{headers:{...noCache,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; script-src 'nonce-"+nonce+"'; connect-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; form-action 'self'"}});
}
export default async(req:Request,ctx:Context)=>{
 if(!guard(req,ctx))return new Response('Not found',{status:404,headers:noCache});
 if(req.method==='GET')return page();
 if(req.method!=='POST')return reply({error:'Method not allowed'},405);
 try{verifyRequestOrigin(req)}catch{return reply({error:'Origin rejected'},403)}
 let stage='request',active:Run|undefined;try{
 const body=await req.json();const action=String(body.action||'');
 if(action==='rate'){
  const start=Date.now();let http:number|undefined,stamp:string|undefined;
  try{const r=await fx.fetchSbiRate(fx.SBI_PUBLIC_EXCHANGE_URL,async(u,o)=>{const res=await fetch(u,o);http=res.status;try{const v=await res.clone().json();if(typeof v.last_update==='string'&&/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(v.last_update))stamp=v.last_update}catch{}return res;});
   return reply({message:'PASS: one live SBI read-only sample HTTP '+http+'; '+(Date.now()-start)+'ms; '+r.updatedAt+'. Checkout stays OFF.'})
  }catch{return reply({message:'NOT VERIFIED: SBI rate '+(stamp&&Date.parse(stamp.replace(' ','T')+'+09:00')<start-fx.MAX_RATE_AGE_MS?'stale (>120 min)':'unavailable/malformed')+'; HTTP '+(http??'no response')+'; source timestamp '+(stamp??'not present')+'. Checkout stays OFF.'})}
 }
 if(action==='setup'){
  stage='configuration';await verifySafe();
  stage='empty isolated database/identity check';
  const db=getDatabase();const [s]=await db.sql`SELECT (SELECT count(*) FROM exam_payment_requests)::int AS payments,(SELECT count(*) FROM exam_paid_access)::int AS access,(SELECT count(*) FROM exam_students)::int AS students,(SELECT count(*) FROM exam_attempts)::int AS attempts`;
  const [mr]=await db.sql`SELECT to_regclass('exam_payment_quote_unique') IS NOT NULL AS ready`;
  if(Object.values(s).some(x=>Number(x)!==0)||!mr.ready||(await admin.listUsers({page:1,perPage:2})).length!==0||await getUser())throw Error('not empty');
  const run=randomUUID();active={run,owner:ctx.user!.id};
  stage='create synthetic Student';const password=pw();
  const member=await admin.createUser({email:syntheticEmail(run,'student'),password,data:{app_metadata:{roles:['student']},user_metadata:{full_name:'QA Student Only'}}});
  active.student=member.id;await states().setJSON(run,active);
  stage='Student login';const u=await login(member.email!,password);if(u.id!==active.student||!u.roles.includes('student')||u.roles.includes('admin'))throw Error('incorrect student role');
  stage='synthetic signed quote';const q=fx.signQuote(u.id,'month',{source:'SBI Remit',direction:'JPY/MMK',method:'bank',rate:'28.773400',updatedAt:new Date(Date.now()-1000).toISOString()},DEST,env('EXAM_PAYMENT_QUOTE_SECRET')!);
  return reply({run,token:q.token,amountMMK:q.quote.amountMMK,japan:JAPAN});
 }
 stage='read test run';active=await readState(String(body.run||''),ctx);
 if(action==='cleanup'){
  stage='logout and cleanup';try{await logout()}catch{};await cleanup(active);const db=getDatabase();const [r]=await db.sql`SELECT (SELECT count(*) FROM exam_payment_requests)::int AS payments,(SELECT count(*) FROM exam_paid_access)::int AS access`;
  return reply({cleaned:true,remainingUsers:(await admin.listUsers({page:1,perPage:2})).length,remainingPayments:Number(r.payments),remainingAccess:Number(r.access)});
 }
 stage='verify test account';const current=await getUser();
 if(action==='admin'){
  if(current?.id!==active.student||active.admin)return reply({error:'Test session invalid'},403);
  stage='create synthetic Admin';const password=pw();const a=await admin.createUser({email:syntheticEmail(active.run,'admin'),password,data:{app_metadata:{roles:['admin']},user_metadata:{full_name:'QA Admin Only'}}});active.admin=a.id;await states().setJSON(active.run,active);
  stage='Admin login';const result=await login(a.email!,password);if(result.id!==a.id||!result.roles.includes('admin'))throw Error('incorrect role');return reply({ok:true});
 }
 if(action==='student'){
  if(current?.id!==active.admin||!active.student)return reply({error:'Test session invalid'},403);
  stage='test Student relogin';const password=pw(),u=await admin.updateUser(active.student,{password});const result=await login(u.email!,password);if(result.id!==active.student||result.roles.includes('admin'))throw Error('incorrect role');return reply({ok:true});
 }
 return reply({error:'Unknown action'},400);
 }catch(e:any){
  // No credentials or provider payload leave this function. Only stage and
  // safe status class are surfaced. Setup can roll back an incomplete run.
  let cleanupOK=true;
  if(active&&stage!=='read test run'&&stage!=='verify test account'&&!active.admin&&['create synthetic Student','Student login','synthetic signed quote'].includes(stage)){
   try{await logout()}catch{};try{await cleanup(active)}catch{cleanupOK=false;}
  }
  return reply({error:stage+' failed'+(typeof e?.status==='number'?' (HTTP '+e.status+')':'')+(cleanupOK?'':' (cleanup incomplete)')},500);
 }
};
