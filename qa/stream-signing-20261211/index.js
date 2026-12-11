import { createHash } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { isQAHostedBuild, QA_SITE } from '../listening-real-integration/integration/guard-ci-build.mjs';
import { createHandler } from './signer.mjs';

const approvedAccount = 'ff96d4872ec10764f931c6cfe76ef9da';
const origin = 'https://yekun-ordinary-second-qa.netlify.app';
const denied = code => [401, 403, 404].includes(code);
const safeID = id => typeof id === 'string' && /^[a-zA-Z0-9_-]{8,128}$/.test(id);
const fingerprint = id => createHash('sha256').update(id).digest('hex');
const emit = message => console.log('YKOC_STREAM_QA ' + message);
const qaError = text => Object.assign(new Error(text), {safeQAError: true});
const requireTest = (condition, text) => { if (!condition) throw qaError(text); };
async function run() {
 const account = process.env.CLOUDFLARE_ACCOUNT_ID;
 const control = process.env.CLOUDFLARE_STREAM_API_TOKEN;
 const read = process.env.YKOC_QA_STREAM_READ_20261211;
 const customer = process.env.CLOUDFLARE_STREAM_CUSTOMER_HOST;
 requireTest(isQAHostedBuild() && account === approvedAccount, 'private QA site or account guard');
 requireTest(control && read && read !== control && /^customer-[a-z0-9]+\.cloudflarestream\.com$/i.test(customer), 'private QA credential or host missing');
 const api = 'https://api.cloudflare.com/client/v4/accounts/' + account + '/stream';
 async function apiCall(token, method, path) {
  const response = await fetch(api + path, {method, headers:{Authorization:'Bearer ' + token}, redirect:'error', signal:AbortSignal.timeout(12000)});
  requireTest(response.ok, method + ' ' + (path.startsWith('/keys') ? 'keys' : 'metadata') + ' HTTP ' + response.status);
  if (response.status === 204) return null;
  const body = await response.json();
  requireTest(body.success === true, 'provider API rejected request');
  return body.result;
 }
 const first = await apiCall(read, 'GET', '?limit=1');
 requireTest(Array.isArray(first) && first.length > 0, 'empty Stream metadata');
 emit('META_READ PASS');
 async function inventory() {
  const data = await apiCall(control, 'GET', '/keys');
  const raw = data && !Array.isArray(data) && Object.hasOwn(data, 'keys') ? data.keys : data;
  // Some empty accounts return null. Providers also expose the identifier as key_id.
  const rows = raw === null ? [] : raw;
  requireTest(Array.isArray(rows), 'key inventory has unsupported envelope');
  const ids = new Set();
  for (const row of rows) {
   const values = typeof row === 'string' ? [row] : [row?.id, row?.key_id, row?.uid];
   const usable = values.filter(v => typeof v === 'string' && v.length > 0);
   requireTest(usable.length > 0, 'key inventory row missing an identifier');
   for (const id of usable) ids.add(id);
  }
  return ids;
 }
 const existing = await inventory();
 emit('CONTROL_INVENTORY PASS');
 let issued, material, cleanup;
 function removeIssuedKey() {
  if (cleanup) return cleanup;
  cleanup = (async () => {
   requireTest(safeID(issued) && !existing.has(issued), 'cleanup identity mismatch');
   for (let i = 0; i < 3; i++) {
    try {
     await apiCall(control, 'DELETE', '/keys/' + issued);
    } catch { /* Confirm by inventory even if a response was lost. */ }
    const after = await inventory();
    if (!after.has(issued)) {
     material = null;
     emit('KEY_REVOKED PASS');
     return;
    }
    await sleep(1000);
   }
   throw qaError('QA key revocation unconfirmed');
  })();
  return cleanup;
 }
 const terminate = () => {
  if (issued) void removeIssuedKey().then(() => process.exit(1), () => process.exit(1));
 };
 process.once('SIGTERM', terminate);
 process.once('SIGINT', terminate);
 try {
  const key = await apiCall(control, 'POST', '/keys');
  requireTest(key && safeID(key.id) && !existing.has(key.id), 'created key identity unavailable');
  issued = key.id;
  emit('TEMP_KEY_REFERENCE_SHA256 ' + fingerprint(issued));
  requireTest((await inventory()).has(issued), 'issued QA key not visible in provider inventory');
  requireTest(typeof key.jwk === 'string', 'provider signing material missing');
  material = JSON.stringify({id:issued, jwk:key.jwk});
  const getEnv = name => ({
   CLOUDFLARE_STREAM_METADATA_TOKEN:read, CLOUDFLARE_ACCOUNT_ID:account,
   CLOUDFLARE_STREAM_CUSTOMER_HOST:customer, CLOUDFLARE_STREAM_SIGNING_KEY:material
  })[name];
  const cases = [
   ['Guest', null, 0, ['TRUCK',1], 401],
   ['Free', {authenticated:true}, 2, ['TRUCK',1], 200],
   ['Paid', {authenticated:true,until:Date.now()+900000}, 35, ['BUS',10], 200],
   ['Student', {authenticated:true,until:Date.now()+900000}, 35, ['TAXI',8], 200],
   ['Expired', {authenticated:true,expired:true}, 2, ['BUS',10], 403]
  ];
  const host = 'https://' + customer;
  async function media(url, headers={}) {
   const u = new URL(url);
   requireTest(u.protocol==='https:' && (u.host===customer || /^([a-z0-9-]+\.)*(cloudflarestream\.com|videodelivery\.net)$/i.test(u.host)), 'unexpected CDN origin');
   return fetch(u, {headers:{Origin:origin,Referer:origin+'/',...headers},redirect:'error',signal:AbortSignal.timeout(12000)});
  }
  let initial;
  for (const [role, entitlement, count, [category,video], decision] of cases) {
   const handler = createHandler({siteId:QA_SITE,origin,getEnv,
    authenticate:async()=>entitlement ? {id:'qa-'+role,expiresAt:Date.now()+900000}:null,
    getEntitlement:async()=>entitlement});
   const request = body => handler(new Request(origin+'/.netlify/functions/listening-access',{method:'POST',headers:{'content-type':'application/json',origin},body:JSON.stringify(body)}),{site:{id:QA_SITE}});
   const status = await request({action:'status'});
   const statusBody = await status.json();
   requireTest(status.status===200 && statusBody.count===count, role+' availability');
   const start = Date.now();
   const result = await request({action:'play',category,video});
   requireTest(result.status===decision, role+' playback decision HTTP '+result.status);
   if (role === 'Free') requireTest((await request({action:'play',category:'BUS',video:10})).status===403,'Free premium denial');
   if (decision===200) {
    const lease=await result.json();
    const end=Date.now();
    const u=new URL(lease.iframeUrl);
    requireTest(u.origin===host && u.pathname.endsWith('/iframe'),'unexpected playback URL');
    const bearer=u.pathname.split('/')[1];
    const [header,claims]=bearer.split('.').slice(0,2).map(x=>JSON.parse(Buffer.from(x,'base64url')));
    requireTest(header.alg==='RS256' && header.kid===issued && claims.kid===issued && /^[a-f0-9]{32}$/i.test(claims.sub),role+' signing identity');
    requireTest(claims.downloadable===false && claims.exp*1000===lease.expiresAt && claims.exp>=Math.floor(start/1000)+180 && claims.exp<=Math.floor(end/1000)+180 && lease.leaseMs<=180000,role+' 180-second lease');
    const base=host+'/'+bearer+'/';
    const master=new URL('manifest/video.m3u8',base);
    const manifest=await media(master);
    requireTest(manifest.ok,role+' signed HLS HTTP '+manifest.status);
    const playlist=await manifest.text();
    requireTest(playlist.startsWith('#EXTM3U'),role+' HLS format');
    const variant=playlist.split(/\r?\n/).find(line=>line && !line.startsWith('#'));
    requireTest(variant,role+' HLS variant');
    const child=new URL(variant,master);
    const childResponse=await media(child);
    requireTest(childResponse.ok,role+' variant HTTP '+childResponse.status);
    const variantText=await childResponse.text();
    const segment=variantText.split(/\r?\n/).find(line=>line && !line.startsWith('#'));
    requireTest(variantText.includes('#EXTINF:') && segment,role+' playable media');
    const videoResponse=await media(new URL(segment,child),{Range:'bytes=0-63'});
    requireTest(videoResponse.ok && !/text\/|application\/(json|xml)/i.test(videoResponse.headers.get('content-type')||''),role+' media HTTP '+videoResponse.status);
    const reader=videoResponse.body.getReader();
    const chunk=await reader.read();
    await reader.cancel();
    requireTest(chunk.value?.length>0,role+' empty media');
    if (!initial) initial={master,base,uid:claims.sub,expiresAt:lease.expiresAt};
   }
   emit(role.toUpperCase()+' PASS count='+count+' play='+decision);
  }
  const unsigned=await media(host+'/'+initial.uid+'/manifest/video.m3u8');
  const download=await media(initial.base+'downloads/default.mp4');
  requireTest(denied(unsigned.status) && denied(download.status),'unsigned or MP4 request granted');
  emit('UNSIGNED_AND_DOWNLOAD_DENIED PASS '+unsigned.status+'/'+download.status);
  await sleep(Math.max(0,initial.expiresAt-Date.now()+3200));
  const expiredURL=new URL(initial.master);
  expiredURL.searchParams.set('qa_expiry_check',String(Date.now()));
  const expired=await media(expiredURL,{ 'Cache-Control':'no-cache' });
  requireTest(denied(expired.status),'expired HLS HTTP '+expired.status);
  emit('EXPIRY_180S PASS HTTP '+expired.status);
 }finally{
  if (issued) await removeIssuedKey();
  process.off('SIGTERM',terminate); process.off('SIGINT',terminate);
 }
}
export async function onPreBuild({utils}) {
 try {
  await run();
  emit('COMPLETE PASS');
 } catch(e) {
  const detail = e?.safeQAError ? e.message : 'transport, parsing or runner error';
  emit('COMPLETE FAIL '+detail);
  return utils.build.failBuild('Private hosted check stopped. No deployment.');
 }
 return utils.build.cancelBuild('Private hosted checks finished; retaining current QA deployment.');
}
