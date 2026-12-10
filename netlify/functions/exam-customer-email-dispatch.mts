import { getDatabase } from "@netlify/database";
import type { Config, Context } from "@netlify/functions";
import { settings, dispatch } from "./_shared/customer-email.mts";

// Scheduled-only function; feature is OFF unless configured on the exact site.
export default async (_req:Request,context:Context)=>{
  const s=settings(context);
  if(!s)return Response.json({ok:true,disabled:true});
  try{
    const totals=await dispatch(getDatabase().pool,s);
    return Response.json({ok:true,...totals});
  }catch{
    // No request/customer data or provider secrets in logs or responses.
    console.error("YKOC customer notification reconciliation unavailable");
    return Response.json({ok:false,error:"notification_reconciliation_unavailable"},{status:503});
  }
};
export const config:Config={schedule:"*/15 * * * *"};
