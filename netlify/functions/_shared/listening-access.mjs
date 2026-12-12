// Pure authorization + Cloudflare token signer. No client-provided entitlement,
// UID, expiry, identity or download flag is accepted.
import { createPrivateKey, sign } from 'node:crypto';

export const counts=Object.freeze({TRUCK:15,TAXI:10,BUS:10});
export const videoKey=(category,video)=>typeof category==='string'&&Object.hasOwn(counts,category)&&Number.isInteger(video)&&video>=1&&video<=counts[category]?category+'-'+video:null;
export const freeKeys=Object.freeze(['TRUCK-1','TRUCK-2']);
export const keys=Object.keys(counts).flatMap(c=>Array.from({length:counts[c]},(_,i)=>videoKey(c,i+1)));
export const response=(data,status=200)=>Response.json(data,{status,headers:{'cache-control':'no-store, private','referrer-policy':'no-referrer','x-content-type-options':'nosniff'}});
const error=(reason,status)=>response({ok:false,error:reason},status);
const validId=v=>typeof v==='string'&&/^[a-f0-9]{32}$/i.test(v);
const validHost=v=>typeof v==='string'&&/^customer-[a-z0-9]+\.cloudflarestream\.com$/i.test(v);
export const MAX_LEASE_SECONDS=180;
export function accessFor(entitlement,now){
 if(!entitlement?.authenticated)return {mode:'guest',keys:[],until:null};
 if(entitlement.admin===true)return {mode:'admin',keys:[...keys],until:null};
 const until=entitlement.until;
 if(Number.isFinite(until)&&until>now)return {mode:'paid',keys:[...keys],until};
 return {mode:entitlement.expired||Number.isFinite(until)&&until<=now?'expired':'free',keys:[...freeKeys],until:null};
}
// Exact observed upload names (not client supplied). Reject missing/duplicates,
// unprotected videos, unready assets or unexpected UID reuse.
export const files=Object.freeze({
 TRUCK:[
 'TRUCK-Listening-Video-1 Q1 点呼 + Q2 運行指示.mp4',
 'TRUCK-Listening-Video-2 Q3 荷役 + Q4 安全確認.mp4',
 'TRUCK-Listening-Video-3Q5 渋滞 + Q6 天候.mp4',
 'TRUCK-Listening-Video-4 Q7 異常報告 + Q8 緊急連絡.mp4',
 'TRUCK-Listening-Video-5Q9+Q10 帰庫後点呼.mp4',
 'TRUCK-Listening-Video-6 Q11 納品・伝票確認 + Q12 不在対応.mp4',
 'TRUCK-Listening-Video-7Q13 荷物の固定 + Q14 シート掛け.mp4',
 'TRUCK-Listening-Video-8 Q15 長距離・休憩 + Q16 高速道路.mp4',
 'TRUCK-Listening-Video-9Q17 電話応対 + Q18 遅延連絡.mp4',
 'TRUCK-Listening-Video-10Q19 積み込み確認 + Q20 出発前確認.mp4',
 'TRUCK-Listening-Video-11 Q21 遅延連絡 + Q22 謝罪.mp4',
 'TRUCK-Listening-Video-12Q23 クレーム対応 + Q24 破損対応.mp4',
 'TRUCK-Listening-Video-13Q25 打ち合わせ + Q26 集荷時間の変更.mp4',
 'TRUCK-Listening-Video-14Q27 雪・凍結 + Q28 通行止め.mp4',
 'TRUCK-Listening-Video-15Q29 夜間運行 + Q30 夜間納品・帰庫報告.mp4'],
 TAXI:[
 'TAXI-Listening-Video-1 T1 乗車・行き先 + T2 運賃.mp4',
 'TAXI-Listening-Video-2T3 道順・迂回 + T4 高速道路.mp4',
 'TAXI-Listening-Video-3T5 忘れ物 + T6 体調不良.mp4',
 'TAXI-Listening-Video-4 T7 迎車予約 + T8 空港送迎.mp4',
 'TAXI-Listening-Video-5 T9 日報 + T10 車両点検.mp4',
 'TAXI-Listening-Video-6T11 クレーム + T12 電話予約.mp4',
 'TAXI-Listening-Video-7T13 雪 + T14 夜間割増.mp4',
 'TAXI-Listening-Video-8 T15+T16 無線配車 Dialogue.mp4',
 'TAXI-Listening-Video-9T17+T18 乗客との会話 Dialogue.mp4',
 'TAXI-Listening-Video-10 T19 事故報告 + T20 売上報告.mp4'],
 BUS:[
 'BUS-Listening-Video-1 B1 発車前点呼 + B2 出発案内.mp4',
 'BUS-Listening-Video-2B3 車内アナウンス + B4 運賃・両替.mp4',
 'BUS-Listening-Video-3B5 忘れ物 + B6 体調不良.mp4',
 'BUS-Listening-Video-4B7 遅延案内 + B8 台風・運休.mp4',
 'BUS-Listening-Video-5B9 定期券 + B10 安全確認.mp4',
 'BUS-Listening-Video-6B11 クレーム + B12 電話問い合わせ.mp4',
 'BUS-Listening-Video-7B13 雪・チェーン + B14 最終バス.mp4',
 'BUS-Listening-Video-8B15+B16 無線連絡 Dialogue.mp4',
 'BUS-Listening-Video-9B17+B18 乗り換え案内 Dialogue.mp4',
 'BUS-Listening-Video-10B19 急ブレーキ報告 + B20 帰庫・日報.mp4']
});
export function resolveCatalog(videos){
 if(!Array.isArray(videos))throw Error('invalid_catalog');
 const map=new Map(),uids=new Set();
 for(const [category,names] of Object.entries(files)){
  for(let i=0;i<names.length;i++){
   const rows=videos.filter(v=>v?.meta?.name===names[i]);
   if(rows.length!==1)throw Error('catalog_missing_or_ambiguous');
   const v=rows[0];
   if(!validId(v.uid)||v.requireSignedURLs!==true||v.readyToStream!==true||uids.has(v.uid))throw Error('catalog_not_protected_or_ready');
   map.set(videoKey(category,i+1),v.uid);uids.add(v.uid);
  }
 }
 return map;
}
function signPlayback(signingKey, uid, exp) {
 // Store the id and base64 JWK returned by Stream together so they rotate together.
 const { id, jwk } = JSON.parse(signingKey);
 if (typeof id !== 'string' || !id.trim() || typeof jwk !== 'string') throw Error('invalid_signing_key');
 const data = JSON.parse(Buffer.from(jwk, 'base64').toString('utf8'));
 if (data.kty !== 'RSA' || !data.d || (data.kid !== undefined && data.kid !== id) ||
     (data.alg !== undefined && data.alg !== 'RS256') || (data.use !== undefined && data.use !== 'sig') ||
     (data.key_ops !== undefined && (!Array.isArray(data.key_ops) || !data.key_ops.includes('sign')))) {
   throw Error('invalid_signing_key');
 }
 const key = createPrivateKey({ key: data, format: 'jwk' });
 if (key.asymmetricKeyType !== 'rsa' || key.asymmetricKeyDetails.modulusLength < 2048) throw Error('invalid_signing_key');
 const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
 const header = encode({ alg: 'RS256', kid: id });
 const claims = encode({ sub: uid, kid: id, exp, downloadable: false });
 const payload = header + '.' + claims;
 return payload + '.' + sign('RSA-SHA256', Buffer.from(payload), key).toString('base64url');
}

export function createHandler({siteId,origin,authenticate,getEntitlement,getEnv,fetchImpl=fetch,now=()=>Date.now()}){
 let cache=null; // only private asset mapping; no sessions, entitlements or tokens
 const getConfig=()=>{
  const token=getEnv('CLOUDFLARE_STREAM_METADATA_TOKEN'),account=getEnv('CLOUDFLARE_ACCOUNT_ID'),customer=getEnv('CLOUDFLARE_STREAM_CUSTOMER_HOST');
  if(!token||!validId(account)||!validHost(customer))throw Error('stream_config_missing');
  return {api:'https://api.cloudflare.com/client/v4/accounts/'+account+'/stream',host:'https://'+customer,token};
 };
 const readMetadata=async(config,path)=>{
  const r=await fetchImpl(config.api+path,{method:'GET',headers:{authorization:'Bearer '+config.token},redirect:'error',signal:AbortSignal.timeout(8000)});
  if(!r.ok)throw Error('stream_api_rejected');
  const data=await r.json();if(data?.success!==true)throw Error('stream_api_rejected');
  return data.result;
 };
 const catalog=async(config)=>{
  if(cache&&cache.until>now())return cache.map;
  const map=resolveCatalog(await readMetadata(config,'?limit=1000'));
  cache={map,until:now()+60000};return map;
 };
 return async(req,context)=>{
  if(context?.site?.id!==siteId)return error('qa_only',403);
  if(req.method!=='POST')return error('method_not_allowed',405);
  if(req.headers.get('origin')!==origin)return error('origin_not_allowed',403);
  if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type')||''))return error('invalid_request',400);
  let body;try{const raw=await req.text();if(raw.length>1024)return error('invalid_request',400);body=JSON.parse(raw)}catch{return error('invalid_request',400)}
  if(!body||typeof body!=='object'||Array.isArray(body))return error('invalid_request',400);
  const {action,category,video}=body;
  if(!['status','play','cover'].includes(action))return error('invalid_request',400);
  const allowedFields=action==='status'?['action']:['action','category','video'];
  if(Object.keys(body).some(k=>!allowedFields.includes(k)))return error('invalid_request',400);
  const key=action==='status'?null:videoKey(category,video);
  if(action!=='status'&&!key)return error('invalid_video',400);
  try{
   const session=await authenticate(context);
   if(!session?.id)return action==='status'?response({ok:true,mode:'guest',available:[],count:0,qaFixture:false}):error('login_required',401);
   const time=now();
   if(Number.isFinite(session.expiresAt)&&session.expiresAt<=time)return error('login_required',401);
   // Covers are single still frames, never a client-visible signed playback URL.
   // All logged-in members may preview the catalogue, including locked lessons.
   if(action==='cover'){
    const config=getConfig(),map=await catalog(config),uid=map.get(key);
    const exp=Math.floor(Math.min(time+60000,session.expiresAt??Infinity)/1000);
    if(exp<=Math.floor(now()/1000)+3)return error('access_expiring',403);
    const token=signPlayback(getEnv('CLOUDFLARE_STREAM_SIGNING_KEY'),uid,exp);
    const image=await fetchImpl(config.host+'/'+token+'/thumbnails/thumbnail.jpg?time=0s&height=270',{method:'GET',redirect:'error',signal:AbortSignal.timeout(8000)});
    if(!image.ok||!/^image\/jpeg(?:;|$)/i.test(image.headers.get('content-type')||''))return error('cover_unavailable',502);
    const limit=262144,reader=image.body?.getReader();
    if(!reader)return error('cover_unavailable',502);
    let total=0;const chunks=[];
    try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>limit){await reader.cancel();return error('cover_unavailable',502)}chunks.push(value)}}finally{reader.releaseLock()}
    const bytes=Buffer.concat(chunks);
    if(bytes.length<4||bytes[0]!==255||bytes[1]!==216||bytes.at(-2)!==255||bytes.at(-1)!==217)return error('cover_unavailable',502);
    return new Response(bytes,{headers:{'content-type':'image/jpeg','cache-control':'no-store, private','x-content-type-options':'nosniff','referrer-policy':'no-referrer'}});
   }
   const entitlement=await getEntitlement(session,time);
   const access=accessFor(entitlement,now());
   if(action==='status')return response({ok:true,mode:access.mode,available:access.keys,count:access.keys.length,qaFixture:false,accessUntil:access.until});
   if(!access.keys.includes(key))return error(access.mode==='guest'?'login_required':'access_required',access.mode==='guest'?401:403);
   const config=getConfig(),map=await catalog(config),uid=map.get(key);
   // Verify selected video is still protected immediately before issuing a token.
   let v;try{v=await readMetadata(config,'/'+uid)}catch{return error('stream_metadata_unavailable',502)}
   if(v?.uid!==uid||v.requireSignedURLs!==true||v.readyToStream!==true||v.meta?.name!==files[category][video-1])return error('video_not_protected',412);
   // Re-check membership after upstream lookup. Expiry cannot be extended by
   // a stale page or a user-supplied value.
   const fresh=accessFor(await getEntitlement(session,now()),now());
   if(!fresh.keys.includes(key))return error('access_required',403);
   const t=now(),exp=Math.floor(Math.min(t+MAX_LEASE_SECONDS*1000,fresh.until??Infinity,session.expiresAt??Infinity)/1000);
   if(!Number.isFinite(exp)||exp<=Math.floor(t/1000)+3)return error('access_expiring',403);
   let token;
   try {
     token = signPlayback(getEnv('CLOUDFLARE_STREAM_SIGNING_KEY'), uid, exp);
   } catch {
     return error('stream_signing_unavailable', 503);
   }
   const expiresAt = exp * 1000;
   const leaseMs = Math.min(MAX_LEASE_SECONDS * 1000, expiresAt - now());
   if (leaseMs <= 0) return error('access_expiring', 403);
   return response({ok:true, iframeUrl:config.host+'/'+token+'/iframe', expiresAt, leaseMs, mode:fresh.mode, qaFixture:false});
  }catch{return error('access_service_unavailable',503)}
 };
}
