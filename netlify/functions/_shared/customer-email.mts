import { createHash } from "node:crypto";
import { env } from "./env.mts";
import { CB_PAY_KEY, validStoredQuote } from "./payment-quote.mts";

export const KINDS = ["received","approved","rejected","expiry_reminder","expired"] as const;
export type Kind = typeof KINDS[number];
type Db = { query(sql:string, params?:any[]): Promise<{ rows:any[] }> };
type SiteContext = {site?:{id?:string;url?:string};deploy?:{context?:string;published?:boolean};waitUntil?:(promise:Promise<unknown>)=>void};
type Settings = {siteId:string; mode:"qa"|"live"; oauth:{clientId:string;clientSecret:string;refreshToken:string}; from:string; replyTo:string; qaTo:string; startAt:string; appUrl:string};
type EventRow = {payment_id:string;kind:Kind;user_email:string;plan_code:string;amount_yen:number;bank_key:string|null;payment_quote:unknown;starts_at:string|null;expires_at:string|null};
type Mail = {from:string;to:string[];reply_to:string;subject:string;html:string;text:string};
const GMAIL_SENDER="studyingwithyekun@gmail.com";
const FROM="STUDYING WITH YE KUN <"+GMAIL_SENDER+">";
const SEND_SCOPE="https://www.googleapis.com/auth/gmail.send";
const PROD_SITE_ID = "357cec84-2ad8-49b4-924b-2f5cb4325c15";
const PROD_URL = "https://yekun-mryethemenstyle.netlify.app/";
const PLAN:Record<string,string> = {week:"1 Week",month:"1 Month","3months":"3 Months",year:"1 Year"};
const mailbox = (x:string) => /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(x) && x.length<=254 && !/[\r\n]/.test(x);
const esc = (x:unknown) => String(x??"").replace(/[&<>'"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;","'":"&#39;",'"':"&quot;"}[c]||c));
const date = (v:string|null) => v ? new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Tokyo",dateStyle:"medium",timeStyle:"short"}).format(new Date(v))+" JST" : "-";

export function settings(context:SiteContext|undefined, read=env):Settings|null {
  // Never use the existing admin notification credentials or test sender.
  try {
    if(read("EXAM_CUSTOMER_EMAIL_ENABLED")!=="true")return null;
    const siteId=read("EXAM_CUSTOMER_EMAIL_SITE_ID")||"";
    const mode=read("EXAM_CUSTOMER_EMAIL_MODE");
    if(read("EXAM_CUSTOMER_EMAIL_PROVIDER")!=="gmail")return null;
    const oauth={clientId:read("EXAM_CUSTOMER_EMAIL_GMAIL_CLIENT_ID")||"",
      clientSecret:read("EXAM_CUSTOMER_EMAIL_GMAIL_CLIENT_SECRET")||"",
      refreshToken:read("EXAM_CUSTOMER_EMAIL_GMAIL_REFRESH_TOKEN")||""};
    const from=read("EXAM_CUSTOMER_EMAIL_FROM")||"";
    const replyTo=read("EXAM_CUSTOMER_EMAIL_REPLY_TO")||"";
    const qaTo=(read("EXAM_CUSTOMER_EMAIL_QA_TO")||"").toLowerCase();
    const startAt=read("EXAM_CUSTOMER_EMAIL_START_AT")||"";
    if (!siteId||siteId!==context?.site?.id||!oauth.clientId.endsWith(".apps.googleusercontent.com")||
      !oauth.clientSecret||!oauth.refreshToken||from!==FROM||replyTo!==GMAIL_SENDER)return null;
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(startAt)||!Number.isFinite(Date.parse(startAt)))return null;
    if(context?.deploy?.context!=="production"||context?.deploy?.published!==true)return null;
    if(mode==="live"&&(siteId!==PROD_SITE_ID||qaTo))return null;
    if(mode==="qa"&&(siteId===PROD_SITE_ID||!mailbox(qaTo)))return null;
    if(mode!=="live"&&mode!=="qa")return null;
    return {mode,siteId,oauth,from,replyTo,qaTo,startAt,appUrl:PROD_URL};
  } catch {return null}
}

const headings:Record<Kind,string> = {
  received:"Payment Request Received",approved:"Payment Approved",rejected:"Payment Needs Review",
  expiry_reminder:"Plan Expiry Reminder",expired:"Plan Expired"
};
const messages:Record<Kind,string> = {
  received:"ငွေပေးချေမှုတောင်းဆိုချက်ကို လက်ခံရရှိပါပြီ။ Admin မှ စစ်ဆေးအတည်ပြုနေပါသည်။",
  approved:"ငွေပေးချေမှုကို အတည်ပြုပြီးပါပြီ။ သတ်မှတ်ထားသော Plan အတိုင်း YKOC Premium ကို အသုံးပြုနိုင်ပါပြီ။",
  rejected:"ငွေပေးချေမှုကို အတည်ပြုနိုင်ခြင်း မရှိသေးပါ။ အကောင့်အခြေအနေကို စစ်ဆေးပြီး လိုအပ်ပါက Support ထံ ဆက်သွယ်ပေးပါ။",
  expiry_reminder:"ဝယ်ယူထားသော Plan သက်တမ်း မကြာမီ ကုန်ဆုံးပါမည်။ ဆက်လက်အသုံးပြုလိုပါက YKOC တွင် Plan အခြေအနေကို စစ်ဆေးပါ။",
  expired:"ဝယ်ယူထားသော Plan သက်တမ်း ကုန်ဆုံးပါပြီ။ အခြားအသက်ဝင်နေသော Plan သို့မဟုတ် ကျောင်းသား Access ရှိပါက သက်ရောက်မှုမရှိပါ။"
};
export function renderMail(s:Settings, r:EventRow):Mail|null {
  if (!mailbox(r.user_email)||!Object.hasOwn(PLAN,r.plan_code)||!KINDS.includes(r.kind)||!/^\d+$/.test(r.payment_id))return null;
  if(s.mode==="qa"&&r.user_email.toLowerCase()!==s.qaTo)return null;
  if(s.mode==="qa"&&s.siteId===PROD_SITE_ID)return null;
  if((r.kind==="approved"||r.kind==="expiry_reminder"||r.kind==="expired")&&
    (!r.starts_at||!r.expires_at||!Number.isFinite(Date.parse(r.starts_at))||!Number.isFinite(Date.parse(r.expires_at))||Date.parse(r.starts_at)>=Date.parse(r.expires_at)))return null;
  if(!Number.isSafeInteger(r.amount_yen)||r.amount_yen<=0)return null;
  // Use the committed, server-validated quote, never today's rate or a
  // client-supplied amount. A missing/mismatched CB Pay quote must not fall
  // back to JPY. A legacy Japan bank row has no payment_quote.
  let price=["Plan price (JPY)","¥"+r.amount_yen.toLocaleString("en-US")];
  if(r.bank_key===CB_PAY_KEY){
    if(!validStoredQuote(r.payment_quote,r.plan_code,r.amount_yen))return null;
    price=["Plan price (MMK)",(r.payment_quote as {amountMMK:number}).amountMMK.toLocaleString("en-US")+" MMK"];
  }else if(r.payment_quote!==null||(r.bank_key!==null&&typeof r.bank_key!=="string"))return null;
  const heading=headings[r.kind], msg=messages[r.kind], plan=PLAN[r.plan_code];
  const dates=r.starts_at&&r.expires_at ? [["Starts (JST)",date(r.starts_at)],["Expires (JST)",date(r.expires_at)]] : [];
  const details=[["Request ID","#"+r.payment_id],["Membership",plan+" Plan"],price,...dates];
  const subject=(s.mode==="qa"?"[QA] ":"")+"YKOC · "+heading+" #"+r.payment_id;
  const text=["STUDYING WITH YE KUN / YKOC",heading,msg,...details.map(([k,v])=>k+": "+v),
    ...(s.mode==="qa"?["QA test — not a live membership notice."]:["YKOC: "+s.appUrl]),
    "Support: "+s.replyTo,"Thank you for studying with us."].join("\n");
  const html='<div lang="my" style="background:#f4f4f5;padding:24px;font-family:Arial,sans-serif;color:#202124"><div style="max-width:520px;margin:auto;background:white;border-radius:16px;padding:24px"><div style="color:#b91c38;font-weight:bold;letter-spacing:1px">STUDYING WITH YE KUN</div><div style="color:#555;font-size:13px">YKOC · Membership Service</div><hr style="border:0;border-top:1px solid #ddd"><h2 style="color:#b91c38">'+esc(heading)+'</h2><p style="line-height:1.8">'+esc(msg)+'</p><table style="width:100%;border-collapse:collapse">'+details.map(([k,v])=>'<tr><td style="padding:10px 0;border-bottom:1px solid #eee;color:#555">'+esc(k)+'</td><td style="text-align:right;padding:10px 0;border-bottom:1px solid #eee;font-weight:bold">'+esc(v)+'</td></tr>').join("")+'</table>'+
    (s.mode==="live"?'<p style="margin-top:24px"><a style="display:inline-block;background:#b91c38;color:#fff;padding:13px 20px;border-radius:8px;text-decoration:none" href="'+esc(s.appUrl)+'">Open YKOC</a></p>':'<p><b>QA TEST ONLY</b></p>')+
    '<p style="font-size:13px;color:#555">Support: '+esc(s.replyTo)+'</p><p>Thank you for studying with us.</p></div></div>';
  return {from:s.from,to:[r.user_email],reply_to:s.replyTo,subject,html,text};
}

// Send-only Gmail OAuth transport. No inbox/read or delete permissions requested.
// A Message-ID is useful for operator review but is NOT provider idempotency.
export function gmailRaw(s:Settings,mail:Mail,paymentId:string,kind:Kind){
  if(mail.from!==FROM||mail.reply_to!==GMAIL_SENDER||mail.to.length!==1||!mailbox(mail.to[0])||
    !/^\d+$/.test(paymentId)||!KINDS.includes(kind)||/[\r\n]/.test(mail.subject)||
    (s.mode==="qa"&&mail.to[0].toLowerCase()!==s.qaTo))throw Error("invalid mail");
  const id=createHash("sha256").update(s.siteId+"/"+paymentId+"/"+kind).digest("hex");
  const boundary="ykoc_"+id.slice(0,40);
  const encode=(value:string)=>Buffer.from(value,"utf8").toString("base64").match(/.{1,76}/g)?.join("\r\n")||"";
  // Split encoded words by Unicode character (never split UTF-8 bytes).
  const words=[];let part="";
  for(const c of mail.subject){
    if(Buffer.byteLength(part+c)>42){words.push(part);part=""}
    part+=c;
  }
  if(part)words.push(part);
  const subject=words.map(x=>"=?UTF-8?B?"+Buffer.from(x,"utf8").toString("base64")+"?=").join("\r\n ");
  const content=[
    "From: "+FROM,"To: "+mail.to[0],"Reply-To: "+GMAIL_SENDER,"Subject: "+subject,
    "Date: "+new Date().toUTCString(),"Message-ID: <ykoc."+id+"@gmail.com>",
    "MIME-Version: 1.0",'Content-Type: multipart/alternative; boundary="'+boundary+'"',"",
    "--"+boundary,'Content-Type: text/plain; charset=UTF-8',"Content-Transfer-Encoding: base64","",encode(mail.text),
    "--"+boundary,'Content-Type: text/html; charset=UTF-8',"Content-Transfer-Encoding: base64","",encode(mail.html),
    "--"+boundary+"--",""
  ].join("\r\n");
  return Buffer.from(content,"utf8").toString("base64url");
}
type Outcome={state:"accepted"|"retry"|"review";result:string;providerId:string|null};
export async function deliverGmail(s:Settings,mail:Mail,paymentId:string,kind:Kind,send:typeof fetch):Promise<Outcome>{
  const stop=(state:"retry"|"review",result:string):Outcome=>({state,result,providerId:null});
  let raw:string;
  try{raw=gmailRaw(s,mail,paymentId,kind)}catch{return stop("review","invalid_mime")}
  let token:string;
  // Errors here are safe to retry: no Gmail send has started.
  try{
    const resp=await send("https://oauth2.googleapis.com/token",{method:"POST",redirect:"error",
      headers:{"Content-Type":"application/x-www-form-urlencoded"},
      body:new URLSearchParams({client_id:s.oauth.clientId,client_secret:s.oauth.clientSecret,
        refresh_token:s.oauth.refreshToken,grant_type:"refresh_token"}).toString(),signal:AbortSignal.timeout(3500)});
    if(!resp.ok)return stop(resp.status===429||resp.status>=500?"retry":"review","oauth_http_"+resp.status);
    const body=await resp.json();
    if(typeof body.access_token!=="string"||!body.access_token||String(body.token_type).toLowerCase()!=="bearer")
      return stop("review","oauth_invalid_response");
    // Do not use broad permissions. Scope may be omitted in refresh responses.
    if(body.scope!==undefined&&body.scope!==SEND_SCOPE)return stop("review","oauth_scope_mismatch");
    token=body.access_token;
  }catch{return stop("retry","oauth_transport_error")}
  // Gmail send is non-idempotent. Never retry automatically after any send
  // attempt with uncertain outcome, including network errors and malformed 2xx.
  try{
    const resp=await send("https://gmail.googleapis.com/gmail/v1/users/"+encodeURIComponent(GMAIL_SENDER)+"/messages/send",{
      method:"POST",redirect:"error",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
      body:JSON.stringify({raw}),signal:AbortSignal.timeout(4500)});
    if(!resp.ok)return stop("review","gmail_http_"+resp.status);
    const body=await resp.json();
    if(typeof body.id==="string"&&body.id.length>0&&body.id.length<=128)
      return {state:"accepted",result:"provider_accepted",providerId:body.id};
    return stop("review","gmail_unknown_response");
  }catch{return stop("review","gmail_transport_unknown")}
}

// Only committed payment/access state is a source of truth. The scheduled
// reconciliation also covers an interrupted function or an email outage.
const CANDIDATES = `
WITH eligible AS (
 SELECT p.id::text AS payment_id, 'received' AS kind, p.user_email,p.plan_code,p.amount_yen,p.bank_key,p.payment_quote,
        NULL::timestamptz starts_at,NULL::timestamptz expires_at,p.submitted_at event_time, 2 priority
 FROM exam_payment_requests p
 WHERE p.status='pending' AND p.deleted_at IS NULL AND p.submitted_at >= $1::timestamptz
   AND p.submitted_at >= NOW()-INTERVAL '2 days'
 UNION ALL
 SELECT p.id::text,'approved',p.user_email,p.plan_code,p.amount_yen,p.bank_key,p.payment_quote,a.starts_at,a.expires_at,p.approved_at,1
 FROM exam_payment_requests p JOIN exam_paid_access a ON a.payment_request_id=p.id AND a.user_id=p.user_id
 WHERE p.status='approved' AND p.deleted_at IS NULL AND p.approved_at >= $1::timestamptz
   AND p.approved_at >= NOW()-INTERVAL '2 days'
 UNION ALL
 SELECT p.id::text,'rejected',p.user_email,p.plan_code,p.amount_yen,p.bank_key,p.payment_quote,NULL,NULL,p.rejected_at,1
 FROM exam_payment_requests p
 WHERE p.status='rejected' AND p.deleted_at IS NULL AND p.rejected_at >= $1::timestamptz
   AND p.rejected_at >= NOW()-INTERVAL '2 days'
 UNION ALL
 SELECT p.id::text,CASE WHEN a.expires_at > NOW() THEN 'expiry_reminder' ELSE 'expired' END,
        p.user_email,p.plan_code,p.amount_yen,p.bank_key,p.payment_quote,a.starts_at,a.expires_at,a.expires_at,3
 FROM exam_payment_requests p JOIN exam_paid_access a ON a.payment_request_id=p.id AND a.user_id=p.user_id
 WHERE p.status='approved' AND p.deleted_at IS NULL AND p.approved_at >= $1::timestamptz
   AND a.starts_at <= NOW() AND a.expires_at >= NOW()-INTERVAL '2 days'
   AND a.expires_at <= NOW()+INTERVAL '3 days'
   AND NOT EXISTS(SELECT 1 FROM exam_paid_access b WHERE b.user_id=a.user_id AND b.starts_at<=NOW()
     AND (b.expires_at>a.expires_at OR (b.expires_at=a.expires_at AND b.id>a.id)))
)
SELECT e.* FROM eligible e LEFT JOIN exam_customer_email_events n ON n.payment_id=e.payment_id::bigint AND n.kind=e.kind
WHERE ($2::bigint IS NULL OR e.payment_id::bigint=$2::bigint)
 AND ($3::text='' OR lower(e.user_email)=$3)
 AND ($4::text IS NULL OR e.kind=$4)
 AND (n.payment_id IS NULL OR (n.state='retry' AND n.next_attempt_at<=NOW() AND n.attempts<6
     AND n.first_attempt_at>NOW()-INTERVAL '20 hours')
     OR (n.state='sending' AND n.attempts=$6::integer))
ORDER BY e.priority,e.event_time,e.payment_id LIMIT $5
`;

export async function dispatch(db:Db,s:Settings, opts:{paymentId?:string;kind?:Kind;limit?:number;send?:typeof fetch}={}){
  const send=opts.send||fetch;
  // Never replay a stale in-flight Gmail attempt. A completed send may have
  // been followed by a worker crash. Only pre-send OAuth failures are retried.
  await db.query(`UPDATE exam_customer_email_events SET state='review',payload='{}'::jsonb,last_result=CASE WHEN state='sending' THEN 'gmail_inflight_unknown' ELSE 'retry_window_closed' END,updated_at=NOW()
      WHERE next_attempt_at<=NOW() AND (state='sending' OR (state='retry' AND (attempts>=6 OR first_attempt_at<=NOW()-INTERVAL '20 hours')))
        AND ($1::text='' OR EXISTS(SELECT 1 FROM exam_payment_requests p
          WHERE p.id=exam_customer_email_events.payment_id AND lower(p.user_email)=$1))`,[s.qaTo||""]);
  const {rows}=await db.query(CANDIDATES,[s.startAt,opts.paymentId||null,s.qaTo||"",opts.kind||null,Math.min(3,Math.max(1,opts.limit||3)),null]);
  let accepted=0,retry=0,review=0,skipped=0;
  for(const r of rows as EventRow[]){
    const mail=renderMail(s,r);
    if(!mail){
      await db.query(`INSERT INTO exam_customer_email_events(payment_id,kind,state,payload,attempts,next_attempt_at,last_result)
        VALUES($1,$2,'review','{}'::jsonb,1,NOW(),'invalid_event_payload')
        ON CONFLICT(payment_id,kind) DO UPDATE SET state='review',payload='{}'::jsonb,last_result='invalid_event_payload',updated_at=NOW(),next_attempt_at=NOW()
        WHERE exam_customer_email_events.state='retry' AND exam_customer_email_events.next_attempt_at<=NOW()`,[r.payment_id,r.kind]);
      skipped++;continue
    }
    // Atomic claim; conflict updates respect the current lease. Payload remains
    // immutable across retries, including a concurrent deployment.
    const {rows:owned}=await db.query(`INSERT INTO exam_customer_email_events(payment_id,kind,state,payload,attempts,next_attempt_at)
        VALUES($1,$2,'sending',$3::jsonb,1,NOW()+INTERVAL '90 seconds')
        ON CONFLICT(payment_id,kind) DO UPDATE SET state='sending',attempts=exam_customer_email_events.attempts+1,
          next_attempt_at=NOW()+INTERVAL '90 seconds',updated_at=NOW()
        WHERE exam_customer_email_events.state='retry' AND exam_customer_email_events.next_attempt_at<=NOW()
          AND exam_customer_email_events.attempts<6 AND exam_customer_email_events.first_attempt_at>NOW()-INTERVAL '20 hours'
        RETURNING payload,attempts`,[r.payment_id,r.kind,JSON.stringify(mail)]);
    if(!owned.length){skipped++;continue}
    const payload=owned[0].payload as Mail;
    const attempts=Number(owned[0].attempts);
    // Do not replay if the customer address or sender was changed, or QA is not
    // the exact allowlisted synthetic account. No list-wide or fallback send.
    let state:"accepted"|"retry"|"review"="review",result="configuration_changed",providerId:string|null=null;
    if(payload?.from===s.from&&payload.reply_to===s.replyTo&&payload.to?.length===1&&payload.to[0]===r.user_email&&
      (s.mode==="qa"?payload.to[0].toLowerCase()===s.qaTo:s.mode==="live")){
      // Recheck eligibility after the claim before transmitting. The ledger
      // claim prevents simultaneous delivery; uncertain sends go to review.
      const {rows:eligible}=await db.query(CANDIDATES,[s.startAt,r.payment_id,s.qaTo||"",r.kind,1,attempts]);
      if(!eligible.length){result="event_no_longer_eligible"}
      else {
        // Old retry payloads may have been rendered before the MMK fix, or
        // the committed amount/plan/access dates may have changed. Do not
        // rewrite an immutable payload or transmit stale content: review it.
        const current=renderMail(s,eligible[0] as EventRow);
        if(!current||payload.to[0]!==current.to[0]||payload.subject!==current.subject||payload.text!==current.text||payload.html!==current.html){
          result="event_content_changed";
        }else{
          const outcome=await deliverGmail(s,payload,r.payment_id,r.kind,send);
          state=outcome.state;result=outcome.result;providerId=outcome.providerId;
        }
      }
    }
    if(state==="retry"&&attempts>=6){state="review";result="retry_limit_"+result}
    await db.query(`UPDATE exam_customer_email_events SET state=$4,provider_id=$5,last_result=$6,
        updated_at=NOW(),payload=CASE WHEN $4 IN ('accepted','review') THEN '{}'::jsonb ELSE payload END,
        accepted_at=CASE WHEN $4='accepted' THEN NOW() ELSE NULL END,
        next_attempt_at=NOW()+($7::integer * INTERVAL '1 minute')
      WHERE payment_id=$1 AND kind=$2 AND attempts=$3 AND state='sending'`,
      [r.payment_id,r.kind,attempts,state,providerId,result,15*Math.pow(2,attempts-1)]);
    if(state==="accepted")accepted++;else if(state==="retry")retry++;else review++;
  }
  return {accepted,retry,review,skipped};
}

export function afterPaymentCommit(db:{pool:Db},context:SiteContext|undefined,paymentId:string|number,kind:Kind){
  // Never introduce a DB/network dependency on the completed payment response.
  // The scheduled worker is the reconciliation fallback.
  try {
    const s=settings(context);
    if(!s||!context?.waitUntil)return;
    context.waitUntil(dispatch(db.pool,s,{paymentId:String(paymentId),kind,limit:1}).catch(()=>undefined));
  }catch{/* payment has already committed */}
}
