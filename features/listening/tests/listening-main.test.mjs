import test from 'node:test';
import assert from 'node:assert/strict';
import { MAIN,mainScope,verifiedUser } from '../../../netlify/functions/_shared/listening-main-auth.mjs';
import { assertMainEndpoint, mainEntitlement, ENTITLEMENT_SQL, EXPECTED_QA } from '../../../netlify/functions/_shared/listening-main-db.mjs';
import {endpointParts,endpointFingerprint} from '../../../netlify/functions/_shared/listening-db-fingerprint.mjs';
import { accessFor } from '../../../netlify/functions/_shared/listening-access.mjs';
import {patchDrawer} from '../integration/apply-listening-ui.mjs';
import {readFileSync} from 'node:fs';
const now=Date.now(),exp=Math.floor(now/1000)+1000,id='qa-app-user';
const jwt=(subject=id,past=false)=>'a.'+Buffer.from(JSON.stringify({sub:subject,exp:past?Math.floor(now/1000)-1:exp})).toString('base64url')+'.c';
const jwtValue=jwt(),ctx={site:{id:MAIN.site},account:{id:MAIN.team},deploy:{context:'production',published:true},user:{id:'team'},cookies:{get:k=>k==='nf_jwt'?jwtValue:null}};
const req=(raw='nf_jwt='+jwtValue)=>new Request(MAIN.origin+MAIN.path,{method:'POST',headers:{cookie:raw,origin:MAIN.origin}});
test('only canonical Main site, team and published deployment; guest is allowed to check status',()=>{
 assert(mainScope(req(),ctx,MAIN.site));
 for(const c of [{...ctx,site:{id:'main'}},{...ctx,account:{id:'main-team'}},{...ctx,deploy:{context:'branch-deploy',published:true}},{...ctx,deploy:{context:'production',published:false}}])assert(!mainScope(req(),c,MAIN.site));
 assert(mainScope(req(),{...ctx,user:null},MAIN.site));assert(!mainScope(req(),ctx,'main'));assert(!mainScope(new Request(MAIN.origin+MAIN.path+'?x=1'),ctx,MAIN.site));
});
test('team SSO alone is never student identity',async()=>{
 assert.equal(await verifiedUser(req('team=another'),ctx,{getUser:async()=>{throw Error('must not call')}}),null);
});
test('SDK verified application identity, capped by access cookie expiry',async()=>{
 assert.deepEqual(await verifiedUser(req(),ctx,{getUser:async()=>({id})}),{id,expiresAt:exp*1000});
 assert.equal(await verifiedUser(req(),ctx,{getUser:async()=>({id:'other'})}),null);
});
test('Main provider fallback accepts authenticated user only; never role hints',async()=>{
 let calls=0;
 const u=await verifiedUser(req(),ctx,{getUser:async()=>null,fetchIdentity:async(url,options)=>{
  calls++;assert.equal(url,MAIN.origin+'/.netlify/identity/user');assert.equal(options.headers.Authorization,'Bearer '+jwtValue);assert.equal(options.redirect,'error');assert.equal(options.credentials,'omit');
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
const expectedFingerprint=endpointFingerprint(endpointParts(raw));
test('production endpoint requires independently confirmed identity and refuses QA',()=>{
 for(const fp of [undefined,'',EXPECTED_QA,'a'.repeat(64)])assert.throws(()=>assertMainEndpoint(raw,fp));
 assertMainEndpoint(raw,expectedFingerprint);assertMainEndpoint(pooled,expectedFingerprint);
 for(const url of [raw.replace('rapid-mode','different'),raw.replace('netlifydb?','otherdb?')])assert.throws(()=>assertMainEndpoint(url,expectedFingerprint));
});
test('no DB client or query without matching fingerprint and binding',async()=>{
 let made=0;await assert.rejects(mainEntitlement({getConnectionString:async()=>raw,getDatabase:()=>{made++;return {}},expectedFingerprint:EXPECTED_QA},{id}));assert.equal(made,0);
 await assert.rejects(mainEntitlement({getConnectionString:async()=>raw,getDatabase:()=>({connectionString:pooled,get pool(){throw Error('must not touch pool')}}),expectedFingerprint},{id}));
});
for(const [name,row,count] of [['free',{student_until:null,paid_until:null,expired:false},2],['student',{student_until:now+40000,paid_until:null,expired:false},35],['paid',{student_until:null,paid_until:String(now+40000),expired:false},35],['expired',{student_until:null,paid_until:null,expired:true},2]]){
 test(name+' membership from parameterized read-only transaction',async()=>{
  let queries=[],released=false,ended=false;
  const client={query:async(sql,params)=>{queries.push(sql);if(sql===ENTITLEMENT_SQL){assert.deepEqual(params,[id]);return {rows:[row]}}return {command:sql.split(' ')[0]}},release:()=>{released=true}};
  const result=await mainEntitlement({getConnectionString:async()=>raw,getDatabase:()=>({connectionString:raw,pool:{connect:async()=>client,end:async()=>{ended=true}}}),expectedFingerprint},{id},now);
  assert.equal(accessFor(result,now).keys.length,count);assert.equal(queries[0],'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');assert.equal(queries.at(-1),'ROLLBACK');assert(released&&ended);
 });
}
test('exact existing Main drawer retains Portal under resources and Video link unchanged',()=>{
 const before=readFileSync(new URL('../../../qa/menu-slidein-pr7/drawer.html',import.meta.url),'utf8'),after=patchDrawer(before,{preservePortal:true});
 assert.equal((after.match(/data-listening-tile/g)||[]).length,1);
 assert.equal((after.match(/href="\/#portal"/g)||[]).length,1);
 assert(after.includes('href="/video-class.html"'));assert(after.includes('href="/#yk82Hub"'));assert(after.includes('href="/#driving-dictionary"'));
});

test('verified admin roles grant 35; user metadata, JWT hints, malformed roles and team SSO do not',async()=>{
 for(const [user,admin] of [[{id,roles:['admin']},true],[{id,roles:['admin',3]},false],[{id,user_metadata:{roles:['admin']}},false],[{id,roles:['member']},false]]){
  const session=await verifiedUser(req(),ctx,{getUser:async()=>user});
  assert.equal(session.admin===true,admin);
  assert.equal(accessFor({authenticated:true,admin:session.admin},now).keys.length,admin?35:2);
 }
 const session=await verifiedUser(req(),ctx,{getUser:async()=>null,fetchIdentity:async()=>Response.json({id,app_metadata:{roles:['admin']}})});
 assert.equal(session.admin,true);
 const fake=await verifiedUser(req(),ctx,{getUser:async()=>null,fetchIdentity:async()=>Response.json({id,user_metadata:{roles:['admin']}})});
 assert.equal(fake.admin,undefined);
});
