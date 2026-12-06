// PRIVATE QA ONLY. A verified Netlify team member may run explicit synthetic
// access scenarios. Never deploy this test function to a public site.
import {createHandler} from '../../../../netlify/functions/_shared/listening-access.mjs';
export const siteId='f1f71cc2-1ed8-42d9-852e-0bef0b1c2826';
export const origin='https://yekun-listening-private-qa.netlify.app';
export function teamSession(context){
 const u=context?.user,expiresAt=new Date(u?.expiresAt??NaN).getTime();
 return u?.id&&Number.isFinite(expiresAt)?{id:u.id,expiresAt}:null;
}
export function fixtureEntitlement(_session,scenario,now){
 return {authenticated:scenario!=='guest',until:scenario==='paid'?now+86400000:scenario==='expired'?now-60000:null,expired:scenario==='expired'};
}
export default createHandler({siteId,origin,authenticate:teamSession,getEntitlement:fixtureEntitlement,getEnv:k=>Netlify.env.get(k),qaFixture:true});
