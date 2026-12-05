// Full-app QA integration artifact, intentionally NOT deployed in standalone
// smoke site's functions directory. Requires confirmed isolated QA Identity/DB.
// Copy student-entitlement.mjs + shared core alongside this endpoint as documented.
import { getUser } from '@netlify/identity';
import { getDatabase, getConnectionString } from '@netlify/database';
import { createHandler } from './_shared/listening-access.mjs';
import { assertIsolatedDatabase, studentEntitlement } from './_shared/student-entitlement.mjs';
const env=(key:string)=>Netlify.env.get(key);
export default async(req:Request,ctx:any)=>{
 const siteId=env('LISTENING_ISOLATED_QA_SITE_ID'),origin=env('LISTENING_ISOLATED_QA_ORIGIN');
 if(!siteId||!origin||env('LISTENING_REAL_QA_ENABLED')!=='true'||siteId==='357cec84-2ad8-49b4-924b-2f5cb4325c15'||ctx?.site?.id!==siteId||ctx?.site?.id==='f1f71cc2-1ed8-42d9-852e-0bef0b1c2826')return Response.json({ok:false,error:'identity_qa_not_configured'},{status:503,headers:{'cache-control':'no-store, private'}});
 return createHandler({
  siteId,origin,
  authenticate:async()=>{const u=await getUser();return u?.id?{id:u.id}:null},
  getEntitlement:async(user)=>{const url=getConnectionString();assertIsolatedDatabase(url,env('LISTENING_QA_DB_ENDPOINT'),env('LISTENING_PRODUCTION_DB_ENDPOINT'));return studentEntitlement(getDatabase(),user)},
  getEnv:env
 })(req,ctx);
};
