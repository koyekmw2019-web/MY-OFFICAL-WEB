const QA_NAME = 'yekun-listening-private-qa';
const QA_ORIGIN = 'https://yekun-listening-private-qa.netlify.app';
const MAX_LIFETIME_SECONDS = 120;
const response = (body,status=200) => Response.json(body, {status,headers:{'cache-control':'no-store, private','referrer-policy':'no-referrer','x-content-type-options':'nosniff'}});

// This smoke test deliberately accepts no client-provided video ID, account ID,
// entitlement, expiry, or role. It is not the YKOC student access service.
export function createHandler({getEnv=(key)=>Netlify.env.get(key),fetchImpl=fetch,now=()=>Date.now()}={}) {
  return async (req,context) => {
    if (context?.site?.name !== QA_NAME) return response({ok:false,error:'qa_only'},403);
    if (req.method !== 'POST') return response({ok:false,error:'method_not_allowed'},405);
    if (req.headers.get('origin') !== QA_ORIGIN) return response({ok:false,error:'origin_not_allowed'},403);
    const sessionEnd = new Date(context?.user?.expiresAt ?? NaN).getTime();
    const timestamp = now();
    if (!context?.user?.id || !Number.isFinite(sessionEnd) || sessionEnd <= timestamp) return response({ok:false,error:'login_required'},401);
    const token = getEnv('CLOUDFLARE_STREAM_API_TOKEN');
    const account = getEnv('CLOUDFLARE_ACCOUNT_ID');
    const uid = getEnv('CLOUDFLARE_STREAM_SAMPLE_VIDEO_UID');
    const customer = getEnv('CLOUDFLARE_STREAM_CUSTOMER_HOST');
    if (!token || !/^[a-f0-9]{32}$/i.test(account??'') || !/^[a-f0-9]{32}$/i.test(uid??'') || !/^customer-[a-z0-9]+\.cloudflarestream\.com$/i.test(customer??'')) return response({ok:false,error:'qa_configuration_missing'},503);
    const exp = Math.min(Math.floor(timestamp/1000)+MAX_LIFETIME_SECONDS,Math.floor(sessionEnd/1000));
    if (exp <= Math.floor(timestamp/1000)+5) return response({ok:false,error:'session_expiring'},401);
    const videoBase = 'https://'+customer;
    const api = 'https://api.cloudflare.com/client/v4/accounts/'+account+'/stream/'+uid+'/token';
    try {
      // First ensure the raw video UID is not playable. No secret is in this request.
      const unsigned = await fetchImpl(`${videoBase}/${uid}/manifest/video.m3u8`,{redirect:'error',signal:AbortSignal.timeout(8000)});
      if (![401,403].includes(unsigned.status)) return response({ok:false,error:'unsigned_rejection_not_confirmed',unsignedStatus:unsigned.status},412);
      const signed = await fetchImpl(api,{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify({exp,downloadable:false}),redirect:'error',signal:AbortSignal.timeout(8000)});
      if(!signed.ok) return response({ok:false,error:'stream_token_rejected',upstreamStatus:signed.status},502);
      const data = await signed.json();
      const playbackToken = data?.result?.token;
      if(data?.success!==true||typeof playbackToken!=='string'||!/^[-A-Za-z0-9_]+\.[-A-Za-z0-9_]+\.[-A-Za-z0-9_]+$/.test(playbackToken)) return response({ok:false,error:'invalid_token_response'},502);
      const manifest = await fetchImpl(`${videoBase}/${playbackToken}/manifest/video.m3u8`,{redirect:'error',signal:AbortSignal.timeout(8000)});
      if (!manifest.ok || !(await manifest.text()).trimStart().startsWith('#EXTM3U')) return response({ok:false,error:'signed_manifest_not_playable',signedStatus:manifest.status},502);
      return response({ok:true,unsignedStatus:unsigned.status,signedStatus:manifest.status,expiresAt:exp*1000,iframeUrl:`${videoBase}/${playbackToken}/iframe`});
    } catch {
      // Never expose Cloudflare responses, auth headers, IDs, URLs, or secrets in errors.
      return response({ok:false,error:'upstream_unavailable'},502);
    }
  };
}
export default createHandler();
