// Protected production listening, real Netlify Identity + read-only existing DB.
// No scenario override, new tables, migrations, payment changes or logging.
import { getUser } from '@netlify/identity';
import { getDatabase, getConnectionString } from '@netlify/database';
import { createHandler,response } from './_shared/listening-access.mjs';
import { MAIN,mainScope,verifiedUser } from './_shared/listening-main-auth.mjs';
import { mainEntitlement } from './_shared/listening-main-db.mjs';
const env=(key:string)=>process.env[key];
export default async(req:Request,ctx:any)=>{
 if(env('LISTENING_RELEASE_ENABLED')!=='1'||!mainScope(req,ctx,env('SITE_ID')))return response({ok:false,error:'access_disabled'},403);
 if(!env('CLOUDFLARE_ACCOUNT_ID')||!env('CLOUDFLARE_STREAM_METADATA_TOKEN')||!env('CLOUDFLARE_STREAM_SIGNING_KEY')||
    !env('CLOUDFLARE_STREAM_CUSTOMER_HOST')||!env('LISTENING_PRODUCTION_DB_FINGERPRINT'))return response({ok:false,error:'access_service_unavailable'},503);
 return createHandler({
  siteId:MAIN.site,origin:MAIN.origin,
  authenticate:async()=>verifiedUser(req,ctx,{getUser}),
  getEntitlement:async(user)=>user.admin===true?{authenticated:true,admin:true}:mainEntitlement({getConnectionString,getDatabase,expectedFingerprint:env('LISTENING_PRODUCTION_DB_FINGERPRINT')},user),
  getEnv:env
 })(req,ctx);
};
