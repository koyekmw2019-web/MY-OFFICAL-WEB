import test from 'node:test';
import assert from 'node:assert/strict';
import {createHandler,files,keys,freeKeys,resolveCatalog,accessFor} from '../netlify/functions/_shared/listening-access.mjs';
import {teamSession,fixtureEntitlement,siteId,origin} from '../netlify/functions/listening-qa.mjs';
import {studentEntitlement,normalizeEndpoint,assertIsolatedDatabase} from '../integration/student-entitlement.mjs';
let time=1800000000000;
const context={site:{id:siteId},user:{id:'synthetic-team-user',expiresAt:new Date(time+3600000).toISOString()}};
const env={CLOUDFLARE_STREAM_API_TOKEN:'secret-test-value',CLOUDFLARE_ACCOUNT_ID:'a'.repeat(32),CLOUDFLARE_STREAM_CUSTOMER_HOST:'customer-test.cloudflarestream.com'};
const videos=Object.values(files).flat().map((name,i)=>({uid:(i+1).toString(16).padStart(32,'0'),requireSignedURLs:true,readyToStream:true,meta:{name}}));
const request=(body,overrides={})=>new Request(origin+'/.netlify/functions/listening-qa',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body),...overrides});
const jwt=(claims)=>'a.'+Buffer.from(JSON.stringify(claims)).toString('base64url')+'.c';
function fixture({rows=videos,claims,lookup=fixtureEntitlement,session=teamSession,real=false,clock=()=>time}={}){
 const calls=[];
 const fetchImpl=async(url,opts)=>{
  calls.push({url,opts});
  if(url.endsWith('?limit=1000'))return Response.json({success:true,result:rows});
  const id=url.split('/').at(-1);
  if(!url.endsWith('/token'))return Response.json({success:true,result:rows.find(v=>v.uid===id)});
  const b=JSON.parse(opts.body),uid=url.split('/').at(-2);
  return Response.json({success:true,result:{token:jwt({sub:uid,exp:b.exp,downloadable:false,...claims})}});
 };
 const h=createHandler({siteId,origin,authenticate:session,getEntitlement:lookup,getEnv:k=>env[k],fetchImpl,now:clock,qaFixture:!real});
 return {h,calls};
}
const post=async(f,body,ctx=context)=>f.h(request(body),ctx);
for(const [scenario,count] of Object.entries({guest:0,free:2,paid:35,expired:2})){
 test('Server status '+scenario+' = '+count,async()=>{
  const f=fixture();const r=await post(f,{action:'status',scenario});assert.equal(r.status,200);const d=await r.json();assert.equal(d.mode,scenario);assert.equal(d.available.length,count);assert.equal(d.count,count);assert.equal(f.calls.length,0);
 });
 for(const key of keys){
  test(scenario+' '+key+' server authorization',async()=>{
   const [category,video]=key.split('-');const f=fixture();const r=await post(f,{action:'play',scenario,category,video:Number(video)});
   const expected=scenario==='paid'||(['free','expired'].includes(scenario)&&freeKeys.includes(key));
   assert.equal(r.status,expected?200:scenario==='guest'?401:403);
   if(expected){const d=await r.json();assert.match(d.iframeUrl,/^https:\/\/customer-test\.cloudflarestream\.com\/[^/]+\/iframe$/);assert.equal(d.iframeUrl.includes(env.CLOUDFLARE_STREAM_API_TOKEN),false);assert.equal(d.expiresAt,time+180000);assert.deepEqual(JSON.parse(f.calls.at(-1).opts.body),{exp:time/1000+180,downloadable:false});assert.equal(f.calls.length,3);}
   else assert.equal(f.calls.length,0);
  });
 }
}
test('catalog has exactly 35 protected distinct videos',()=>{assert.equal(resolveCatalog(videos).size,35);assert.throws(()=>resolveCatalog(videos.slice(1)));assert.throws(()=>resolveCatalog([...videos,videos[0]]));assert.throws(()=>resolveCatalog([{...videos[0],requireSignedURLs:false},...videos.slice(1)]));assert.throws(()=>resolveCatalog([{...videos[0],readyToStream:false},...videos.slice(1)]));assert.throws(()=>resolveCatalog([{...videos[0],uid:videos[1].uid},...videos.slice(1)]))});
test('audit 35 returns counts only',async()=>{const f=fixture();const r=await post(f,{action:'audit',scenario:'free'});assert.deepEqual(await r.json(),{ok:true,qaFixture:true,protectedCount:35,readyCount:35});assert.equal(f.calls.length,1)});
test('team unauthenticated / expired blocked before cloudflare',async()=>{const f=fixture();for(const ctx of [{site:{id:siteId}},{...context,user:{id:'u',expiresAt:new Date(time-1)}}])assert.equal((await post(f,{action:'play',scenario:'paid',category:'TRUCK',video:3},ctx)).status,401);assert.equal(f.calls.length,0)});
test('wrong site, origin, method, content type, shape, UID or expiry injection blocked',async()=>{const f=fixture();const body={action:'play',scenario:'paid',category:'TRUCK',video:3};assert.equal((await post(f,body,{...context,site:{id:'production'}})).status,403);assert.equal((await f.h(request(body,{headers:{origin:'https://evil.example','content-type':'application/json'}}),context)).status,403);assert.equal((await f.h(new Request(origin,{method:'GET'}),context)).status,405);for(const bad of [{...body,uid:videos[0].uid},{...body,exp:time+99999999},{...body,downloadable:true},{...body,userId:'x'},{...body,video:'3'},{...body,category:'constructor'},{...body,video:16},{...body,scenario:'admin'}])assert.equal((await post(f,bad)).status,400);assert.equal(f.calls.length,0)});
test('signed token claims must match video and expiry, never downloadable',async()=>{for(const claims of [{sub:'wrong'},{exp:time/1000+99999},{downloadable:true},{exp:time/1000-1}]){const f=fixture({claims});assert.equal((await post(f,{action:'play',scenario:'paid',category:'TRUCK',video:3})).status,502)}});
test('membership expiry caps token; session expiry caps token',async()=>{const f=fixture({lookup:async()=>({authenticated:true,until:time+25000})});const body={action:'play',scenario:'paid',category:'TRUCK',video:3};let r=await post(f,body);assert.equal((await r.json()).expiresAt,time+25000);const g=fixture();r=await post(g,body,{...context,user:{id:'u',expiresAt:new Date(time+20000)}});assert.equal((await r.json()).expiresAt,time+20000)});
test('membership rechecked and denied when changed after catalog lookup',async()=>{let reads=0;const f=fixture({lookup:async()=>({authenticated:true,until:++reads===1?time+30000:time-1})});assert.equal((await post(f,{action:'play',scenario:'paid',category:'TRUCK',video:3})).status,403);assert.equal(f.calls.length,2)});
test('real adapter refuses scenario and audit injection; authenticated guest remains locked',async()=>{const f=fixture({real:true,session:async()=>null});assert.equal((await post(f,{action:'status',scenario:'paid'})).status,400);assert.equal((await post(f,{action:'audit'})).status,400);let r=await post(f,{action:'status'});assert.equal((await r.json()).count,0);assert.equal((await post(f,{action:'play',category:'TRUCK',video:1})).status,401);assert.equal(f.calls.length,0)});
test('real adapter derives membership only from trusted user',async()=>{const f=fixture({real:true,session:async()=>({id:'true-user'}),lookup:async(u)=>{assert.equal(u.id,'true-user');return {authenticated:true,until:time+10000}}});let r=await post(f,{action:'play',category:'BUS',video:10});assert.equal(r.status,200);assert.equal((await r.json()).expiresAt,time+10000)});
test('DB guard rejects production, absent guard, mismatched endpoint',()=>{const qa='postgres://u:p@qa-pooler.example/db',prod='postgres://u:p@prod.example/db';assert.equal(normalizeEndpoint(qa),'qa.example/db');assert.doesNotThrow(()=>assertIsolatedDatabase(qa,'qa.example/db','prod.example/db'));for(const v of [[prod,'qa.example/db','prod.example/db'],[qa,'qa.example/db','qa.example/db'],[qa,'qa.example/db',''],[qa,'other.example/db','prod.example/db']])assert.throws(()=>assertIsolatedDatabase(...v))});
test('database uses read-only parameterized user-scoped SQL with active validity dates',async()=>{const user={id:'owner-user'};for(const [row,mode,count] of [[{student_until:time+40000,paid_until:null,expired:false},'paid',35],[{student_until:null,paid_until:String(time+50000),expired:false},'paid',35],[{student_until:null,paid_until:null,expired:true},'expired',2],[{student_until:null,paid_until:null,expired:false},'free',2]]){const db={sql:async(parts,...params)=>{const sql=parts.join('?');assert.match(sql,/CURRENT_DATE BETWEEN class_start AND expire_date/);assert.match(sql,/starts_at<=NOW\(\) AND expires_at>NOW\(\)/);assert(!/\b(INSERT|UPDATE|DELETE|ALTER)\b/.test(sql));assert(params.every(p=>p===user.id));return [row]}};const access=accessFor(await studentEntitlement(db,user,time),time);assert.equal(access.mode,mode);assert.equal(access.keys.length,count)}});
