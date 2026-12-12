// Canonical production site only. Student identity follows the existing provider.
export const MAIN=Object.freeze({site:'357cec84-2ad8-49b4-924b-2f5cb4325c15',team:'6aa8d37fdbe7b7e1b2cd4e0a',origin:'https://yekun-mryethemenstyle.netlify.app',path:'/.netlify/functions/listening-access'});
const validId=v=>typeof v==='string'&&v.length>0&&v.length<=128&&!/[\s\x00-\x1f\x7f]/u.test(v);
export function mainScope(req,ctx,siteId){
 const u=new URL(req.url);
 return siteId===MAIN.site&&ctx?.site?.id===MAIN.site&&ctx?.account?.id===MAIN.team&&ctx?.deploy?.context==='production'&&ctx?.deploy?.published===true&&u.origin===MAIN.origin&&u.pathname===MAIN.path&&!u.search&&!u.hash;
}
// Netlify Identity SDK v2 uses nf_jwt. Reject ambiguous access cookies.
function accessCookie(req,ctx){
 const raw=req.headers.get('cookie');
 if(raw!==null){
  if(raw.length>32768)throw Error('invalid_cookie');
  const matches=raw.split(';').map(p=>p.trim()).filter(p=>p.split('=',1)[0].trim().toLowerCase()==='nf_jwt');
  if(!matches.length)return null;
  if(matches.length!==1||!matches[0].startsWith('nf_jwt='))throw Error('invalid_cookie');
  const token=ctx?.cookies?.get?.('nf_jwt');
  if(token!==matches[0].slice(7))throw Error('invalid_cookie');
 }
 const token=ctx?.cookies?.get?.('nf_jwt');
 if(!token)return null;
 if(typeof token!=='string'||token.length>8192||!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token))throw Error('invalid_cookie');
 return token;
}
export async function verifiedUser(req,ctx,{getUser,fetchIdentity=fetch,now=()=>Date.now()}){
 const token=accessCookie(req,ctx);
 if(!token)return null;
 // First use the pinned provider SDK; if its request context is missing,
 // validate the same site-local access cookie against the provider endpoint.
 let u,providerFallback=false;try{u=await getUser()}catch{}
 if(!validId(u?.id)){
  const url=MAIN.origin+'/.netlify/identity/user';
  const res=await fetchIdentity(url,{headers:{Authorization:'Bearer '+token,Accept:'application/json'},redirect:'error',cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(5000)});
  if(res.status===401||res.status===403)return null;
  if(!res.ok||res.status!==200||res.redirected||(res.url&&res.url!==url)||res.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')throw Error('identity_unavailable');
  const size=res.headers.get('content-length');if(size!==null&&(!/^\d+$/.test(size)||Number(size)>65536))throw Error('identity_unavailable');
  const reader=res.body?.getReader();if(!reader)throw Error('identity_unavailable');
  let total=0;const chunks=[];try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>65536){await reader.cancel();throw Error('identity_unavailable')}chunks.push(value)}
  u=JSON.parse(Buffer.concat(chunks).toString('utf8'));providerFallback=true}finally{reader.releaseLock()}
 }
 if(!validId(u?.id))return null;
 // Cookie claims never establish identity. After verification, exp is used
 // only as an additional restrictive bound for the already authenticated user.
 let claims;try{claims=JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString('utf8'))}catch{return null}
 if(claims.sub!==u.id||!Number.isSafeInteger(claims.exp)||claims.exp*1000<=now())return null;
 // Only the verified SDK role array or provider-owned app_metadata may grant admin.
 const roles=providerFallback?u.app_metadata?.roles:u.roles;
 const admin=Array.isArray(roles)&&roles.every(role=>typeof role==='string')&&roles.includes('admin');
 return {id:u.id,expiresAt:claims.exp*1000,...(admin?{admin:true}:{})};
}
