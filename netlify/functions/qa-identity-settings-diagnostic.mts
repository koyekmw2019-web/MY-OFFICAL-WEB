/** Temporary read-only isolated QA diagnostic. Never merge to Main. */
import type { Context } from '@netlify/functions';
import { getIdentityConfig, getSettings } from '@netlify/identity';
const site='d96085af-9caa-470e-a39c-fd02cd2b0183';
const team='6b00669b8ca1a2a210030417';
const host='yekun-ui-private-preview.netlify.app';
const headers={'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow'};
const fail=(e:unknown)=>{
 const x=e as {name?:string;message?:string;status?:number;statusCode?:number;response?:{status?:number};cause?:unknown};
 const m=typeof x?.message==='string'?x.message:'';
 const category=/unexpected token|json|parse/i.test(m)?'non-JSON response':/fetch|network|connect|timeout|certificate|dns/i.test(m)?'network failure':/forbidden|unauthorized|permission|access denied/i.test(m)?'access denied':/not found/i.test(m)?'not found':'other';
 const status=x?.status??x?.statusCode??x?.response?.status;
 return {status:typeof status==='number'?status:null,category};
};
export default async (req:Request,ctx:Context)=>{
 if(ctx.site.id!==site||ctx.account.id!==team||!ctx.user?.id||new URL(req.url).hostname!==host||req.method!=='GET')return new Response('Not found',{status:404,headers});
 const result:Record<string,unknown>={};
 try{
 const cfg=getIdentityConfig();
 const url=cfg?.url?new URL(cfg.url):null;
 result.config=url?{sameQAOrigin:url.origin==='https://'+host,standardPath:url.pathname.replace(/\/$/,'')==='/.netlify/identity',https:url.protocol==='https:',hasQuery:!!url.search}:null;
 }catch(e){result.configError=fail(e)}
 try{const s=await getSettings();result.sdk={ok:true,disableSignup:s.disableSignup,autoconfirm:s.autoconfirm};}
 catch(e){result.sdk={ok:false,error:fail(e),cause:fail((e as {cause?:unknown})?.cause)};}
 // Anonymous read only; explicitly do not forward any token, cookie or auth header.
 try{const r=await fetch('https://'+host+'/.netlify/identity/settings',{redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(10000)});const type=r.headers.get('content-type')||'';result.anonymousPublicSettings={status:r.status,contentType:type.includes('json')?'json':type.includes('html')?'html':'other',redirect:r.status>=300&&r.status<400};}
 catch(e){result.anonymousPublicSettings=fail(e);}
 return Response.json(result,{headers});
};
