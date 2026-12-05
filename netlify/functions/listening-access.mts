// Listening entitlement is QA-only, real Netlify Identity + read-only isolated DB.
// No scenario override, new tables, migrations, payment changes or logging.
import { getUser } from '@netlify/identity';
import { getDatabase, getConnectionString } from '@netlify/database';
import { createHandler,response } from './_shared/listening-access.mjs';
import { QA,qaScope,verifiedUser } from './_shared/listening-real-auth.mjs';
import { qaEntitlement } from './_shared/listening-real-db.mjs';
const env=(key:string)=>process.env[key];
export default async(req:Request,ctx:any)=>{
 if(!qaScope(req,ctx,env('SITE_ID')))return response({ok:false,error:'qa_only'},403);
 return createHandler({
  siteId:QA.site,origin:QA.origin,
  authenticate:async()=>verifiedUser(req,ctx,{getUser}),
  getEntitlement:async(user)=>qaEntitlement({getConnectionString,getDatabase},user),
  getEnv:env
 })(req,ctx);
};
