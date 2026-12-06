// NOT FOR RELEASE. Hosted synthetic fixture only; never merge this branch.
import {getDatabase} from "@netlify/database";
import {verifyRequestOrigin} from "@netlify/identity";
import type {Context} from "@netlify/functions";
import {requireAdmin} from "./_shared/auth.mts";
import {settings} from "./_shared/customer-email.mts";

const QA_SITE="4e0617aa-6b7e-4c8a-b0ca-601122c2b852";
const QA_HOST="yekun-customer-email-pro-private-qa.netlify.app";
const BANK="QA TEST BANK - DO NOT TRANSFER";
const MARKER="YKOC QA TEST ONLY — NO PAYMENT";
const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
export default async (req:Request,context:Context)=>{
  // No write surface outside the exact published, private, allowlisted QA deployment.
  if(context.site?.id!==QA_SITE||context.deploy?.context!=="production"||context.deploy?.published!==true||new URL(req.url).hostname!==QA_HOST)return json({error:"Not found"},404);
  const s=settings(context);
  if(!s||s.mode!=="qa"||!s.qaTo)return json({error:"QA email disabled"},403);
  try{
    if(req.method!=="POST")return json({error:"Method not allowed"},405);
    verifyRequestOrigin(req);
    const admin=await requireAdmin();
    if(admin.email?.toLowerCase()!==s.qaTo)return json({error:"Forbidden"},403);
    const {action}=await req.json();
    if(!["status","reminder","expired"].includes(action))return json({error:"Invalid action"},400);
    const db=getDatabase();
    if(action==="status"){
      const {rows}=await db.pool.query(`SELECT p.id,p.status,n.kind,n.state,n.attempts
        FROM exam_payment_requests p LEFT JOIN exam_customer_email_events n ON n.payment_id=p.id
        WHERE p.id IN (1,2) AND p.user_id=$1 AND lower(p.user_email)=$2
        AND p.payer_name=$3 AND p.bank_key=$4 AND p.deleted_at IS NULL ORDER BY p.id,n.kind`,[admin.id,s.qaTo,MARKER,BANK]);
      return json({ok:true,events:rows});
    }
    const client=await db.pool.connect();
    try{
      await client.query("BEGIN");
      // Only previously verified synthetic approval #1, not any other grant or payment.
      const {rows:[r]}=await client.query(`SELECT p.id,a.id AS access_id,
        a.starts_at,a.expires_at,p.approved_at
        FROM exam_payment_requests p JOIN exam_paid_access a ON a.payment_request_id=p.id AND a.user_id=p.user_id
        WHERE p.id=1 AND p.user_id=$1 AND lower(p.user_email)=$2 AND p.payer_name=$3 AND p.bank_key=$4
        AND p.deleted_at IS NULL AND p.status='approved' AND p.plan_code='month' AND p.amount_yen=2000
        AND p.approved_at>=$5::timestamptz
        AND EXISTS (SELECT 1 FROM exam_customer_email_events n WHERE n.payment_id=p.id AND n.kind='approved' AND n.state='accepted' AND n.attempts=1)
        FOR UPDATE OF p,a`,[admin.id,s.qaTo,MARKER,BANK,s.startAt]);
      if(!r){await client.query("ROLLBACK");return json({error:"Exact synthetic approval not found"},409)}
      const {rows:events}=await client.query("SELECT kind,state FROM exam_customer_email_events WHERE payment_id=1 AND kind IN ('expiry_reminder','expired')");
      const original=new Date(r.expires_at).getTime()-new Date(r.starts_at).getTime()===30*86400000;
      const future=new Date(r.expires_at).getTime()>Date.now();
      const reminder=events.find((e:any)=>e.kind==="expiry_reminder");
      if((action==="reminder"&&(!original||events.length!==0))||(action==="expired"&&(!reminder||reminder.state!=="accepted"||events.some((e:any)=>e.kind==="expired")||!future||original))){
        await client.query("ROLLBACK");return json({error:"Unexpected fixture stage; no change"},409);
      }
      const result=await client.query(`UPDATE exam_paid_access SET starts_at=NOW()-INTERVAL '1 day',
        expires_at=CASE WHEN $1='reminder' THEN NOW()+INTERVAL '1 day' ELSE NOW()-INTERVAL '1 minute' END
        WHERE id=$2 AND payment_request_id=1 AND user_id=$3 RETURNING starts_at,expires_at`,[action,r.access_id,admin.id]);
      if(result.rows.length!==1){await client.query("ROLLBACK");return json({error:"No exact fixture modified"},409)}
      await client.query("COMMIT");
      return json({ok:true,fixture:1,action,...result.rows[0]});
    }catch{try{await client.query("ROLLBACK")}catch{};return json({error:"QA fixture operation failed; inspect before retry"},500)}
    finally{client.release()}
  }catch(e){if(e instanceof Response)return e;return json({error:"QA fixture checks failed"},500)}
};
