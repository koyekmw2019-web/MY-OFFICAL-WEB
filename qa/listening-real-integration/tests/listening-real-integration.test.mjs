import test from 'node:test';
import assert from 'node:assert/strict';
import { QA,qaScope,verifiedUser } from '../../../netlify/functions/_shared/listening-real-auth.mjs';
import { assertQAEndpoint as realQAEndpoint, EXPECTED_QA } from '../../../netlify/functions/_shared/listening-real-db.mjs';
import {endpointParts,endpointFingerprint} from '../../../netlify/functions/_shared/listening-db-fingerprint.mjs';
import { accessFor } from '../../../netlify/functions/_shared/listening-access.mjs';
import {patchDrawer} from '../integration/apply-listening-ui.mjs';
import {readFileSync} from 'node:fs';
const now=Date.now(),exp=Math.floor(now/1000)+1000,id='qa-app-user';
const jwt=(subject=id,past=false)=>'a.'+Buffer.from(JSON.stringify({sub:subject,exp:past?Math.floor(now/1000)-1:exp})).toString('base64url')+'.c';
const jwtValue=jwt(),ctx={site:{id:QA.site},account:{id:QA.team},deploy:{context:'production',published:true},user:{id:'team'},cookies:{get:k=>k==='nf_jwt'?jwtValue:null}};
const req=(raw='nf_jwt='+jwtValue)=>new Request(QA.origin+QA.path,{method:'POST',headers:{cookie:raw,origin:QA.origin}});
test('only canonical QA site, team, published deployment and team session',()=>{
 assert(qaScope(req(),ctx,QA.site));
 for(const c of [{...ctx,site:{id:'main'}},{...ctx,account:{id:'main-team'}},{...ctx,user:null},{...ctx,deploy:{context:'branch-deploy',published:true}},{...ctx,deploy:{context:'production',published:false}}])assert(!qaScope(req(),c,QA.site));
 assert(!qaScope(req(),ctx,'main'));assert(!qaScope(new Request(QA.origin+QA.path+'?x=1'),ctx,QA.site));
});
test('team SSO alone is never student identity',async()=>{
 assert.equal(await verifiedUser(req('team=another'),ctx,{getUser:async()=>{throw Error('must not call')}}),null);
});
test('SDK verified application identity, capped by access cookie expiry',async()=>{
 assert.deepEqual(await verifiedUser(req(),ctx,{getUser:async()=>({id})}),{id,expiresAt:exp*1000});
 assert.equal(await verifiedUser(req(),ctx,{getUser:async()=>({id:'other'})}),null);
});
test('QA provider fallback accepts authenticated user only; never role hints',async()=>{
 let calls=0;
 const u=await verifiedUser(req(),ctx,{getUser:async()=>null,fetchIdentity:async(url,options)=>{
  calls++;assert.equal(url,QA.origin+'/.netlify/identity/user');assert.equal(options.headers.Authorization,'Bearer '+jwtValue);assert.equal(options.redirect,'error');assert.equal(options.credentials,'omit');
  return Response.json({id,app_metadata:{roles:[]},user_metadata:{role:'paid'}})
 }});
 assert.deepEqual(u,{id,expiresAt:exp*1000});assert.equal(calls,1);
 assert.equal(await verifiedUser(req(),ctx,{getUser:async()=>null,fetchIdentity:async()=>new Response(null,{status:401})}),null);
 await assert.rejects(verifiedUser(req(),ctx,{getUser:async()=>null,fetchIdentity:async()=>new Response('<html>not logged in</html>')}));
});
test('reject duplicated or altered cookie and expired session',async()=>{
 for(const cookie of ['nf_jwt='+jwtValue+'; NF_JWT='+jwtValue,'nf_jwt=wrong'])await assert.rejects(verifiedUser(req(cookie),ctx,{getUser:async()=>({id})}));
 const token=jwt(id,true);assert.equal(await verifiedUser(req('nf_jwt='+token),{...ctx,cookies:{get:()=>token}},{getUser:async()=>({id})}),null);
});
const raw='postgres://dummy:dummy@ep-rapid-mode-example.db.example.com/netlifydb?sslmode=require';
const pooled=raw.replace('example.db','example-pooler.db');
// Exercise the actual source with a synthetic endpoint rather than disclose a real QA hostname.
const dbSource=new URL('../../../netlify/functions/_shared/listening-real-db.mjs',import.meta.url);
const fixtureCode=readFileSync(dbSource,'utf8').replace(EXPECTED_QA,endpointFingerprint(endpointParts(raw))).replace('./listening-db-fingerprint.mjs',new URL('./listening-db-fingerprint.mjs',dbSource).href);
const {assertQAEndpoint,qaEntitlement,ENTITLEMENT_SQL}=await import('data:text/javascript;base64,'+Buffer.from(fixtureCode).toString('base64'));
test('real bound endpoint rejects synthetic fixture',()=>assert.throws(()=>realQAEndpoint(raw)));
test('independently verified endpoint accepts the direct and pooler aliases only',()=>{
 assertQAEndpoint(raw);assertQAEndpoint(pooled);for(const url of [raw.replace('rapid-mode','different'),raw.replace('netlifydb?','otherdb?'),raw.replace('.com/','.com:1234/'),'postgres://u:p@production.example/netlifydb'])assert.throws(()=>assertQAEndpoint(url));
});
test('no DB client or query before valid QA fingerprint; default binding must match',async()=>{
 let made=0;await assert.rejects(qaEntitlement({getConnectionString:async()=>raw.replace('rapid-mode','invalid'),getDatabase:()=>{made++;return {}}},{id}));assert.equal(made,0);
 await assert.rejects(qaEntitlement({getConnectionString:async()=>raw,getDatabase:()=>({connectionString:pooled,get pool(){throw Error('must not touch pool')}})},{id}));
});
for(const [name,row,count] of [['free',{student_until:null,paid_until:null,expired:false},2],['student',{student_until:now+40000,paid_until:null,expired:false},35],['paid',{student_until:null,paid_until:String(now+40000),expired:false},35],['expired',{student_until:null,paid_until:null,expired:true},2]]){
 test(name+' membership from parameterized read-only transaction',async()=>{
  let queries=[],released=false,ended=false;
  const client={query:async(sql,params)=>{queries.push(sql);if(sql===ENTITLEMENT_SQL){assert.deepEqual(params,[id]);return {rows:[row]}}return {command:sql.split(' ')[0]}},release:()=>{released=true}};
  const result=await qaEntitlement({getConnectionString:async()=>raw,getDatabase:()=>({connectionString:raw,pool:{connect:async()=>client,end:async()=>{ended=true}}})},{id},now);
  assert.equal(accessFor(result,now).keys.length,count);assert.equal(queries[0],'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');assert.equal(queries.at(-1),'ROLLBACK');assert(released&&ended);
 });
}
test('exact existing QA drawer retains Portal under resources and Video link unchanged',()=>{
 const before=readFileSync(new URL('../../menu-slidein-pr7/drawer.html',import.meta.url),'utf8'),after=patchDrawer(before,{preservePortal:true});
 assert.equal((after.match(/data-listening-tile/g)||[]).length,1);
 assert.equal((after.match(/href="\/#portal"/g)||[]).length,1);
 assert(after.includes('href="/video-class.html"'));assert(after.includes('href="/#yk82Hub"'));assert(after.includes('href="/#driving-dictionary"'));
});
