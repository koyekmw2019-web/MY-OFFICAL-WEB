import { getDatabase } from "@netlify/database";
import { getStore } from "@netlify/blobs";
import { randomUUID } from "node:crypto";
import { requireUser, asResponse } from "./_shared/auth.mts";
import { PLAN_PRICE } from "./_shared/security.mts";
import { verifyRequestOrigin } from "@netlify/identity";
import { env } from "./_shared/env.mts";
import { japanBanks, quoteSchemaReady } from "./_shared/payment-config.mts";
import { CB_PAY_KEY, verifyQuote, type Quote } from "./_shared/payment-quote.mts";
import type { Context } from "@netlify/functions";
import { afterPaymentCommit } from "./_shared/customer-email.mts";
import { sendAdminPaymentEmail } from "./_shared/notify.mts";

export default async (req: Request, context?: Context) => {
  try {
    if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
    const user = await requireUser();
    const form = await req.formData();
    const plan = String(form.get("plan") || "");
    const name = String(form.get("name") || "").trim();
    const bankKey = String(form.get("bank") || "").trim();
    const transferDate = String(form.get("transferDate") || "").trim();
    const receipt = form.get("receipt");
    if (!Object.hasOwn(PLAN_PRICE,plan) || !name || !bankKey || !(receipt instanceof File) || receipt.size === 0) return Response.json({ error: "Missing or invalid payment fields" }, { status: 400 });
    let quote: Quote | null = null;
    const db = getDatabase();
    if (bankKey === CB_PAY_KEY) {
      verifyRequestOrigin(req);
      try {
        // Already issued quotes may be submitted during the receipt grace period,
        // even if the plan price changes or new MMK quotes are disabled.
        quote = verifyQuote(String(form.get("quoteToken") || ""),user.id,plan,env("EXAM_PAYMENT_QUOTE_SECRET") || "");
      } catch { return Response.json({error:"Invalid or expired CB Pay quote. If already transferred, contact Admin."},{status:400}); }
      if (!await quoteSchemaReady(db)) return Response.json({error:"Myanmar payment is temporarily unavailable"},{status:503});
      if (!/^\d{4}-\d{2}-\d{2}$/.test(transferDate) || !Number.isFinite(Date.parse(transferDate))) return Response.json({error:"Transfer date required"},{status:400});
      const existing = await db.sql<any>`SELECT id,status FROM exam_payment_requests WHERE user_id=${user.id} AND payment_quote->>'id'=${quote.id} LIMIT 1`;
      if (existing.length) return Response.json({ok:true,paymentId:existing[0].id,status:existing[0].status,duplicate:true});
    } else {
      if (String(form.get("quoteToken") || "")) return Response.json({error:"Invalid payment method"},{status:400});
      let banks:any[];
      try { banks = japanBanks(); } catch { return Response.json({error:"Bank account configuration is invalid"},{status:500}); }
      if (!banks.some((b:any)=>String(b.bank || b.name || b.key || "") === bankKey)) return Response.json({error:"Invalid bank selection"},{status:400});
    }
    if (receipt.size > 4_500_000) return Response.json({ error: "Receipt file is too large (max about 4.5 MB)" }, { status: 413 });
    if (!receipt.type.startsWith("image/") && receipt.type !== "application/pdf") return Response.json({ error: "Receipt must be an image or PDF" }, { status: 400 });
    const safeName = receipt.name.replace(/[^a-zA-Z0-9._-]/g,"_");
    const key = `${user.id}/${randomUUID()}-${safeName}`;
    const store = getStore({ name: "payment-receipts", consistency: "strong" });
    await store.set(key, receipt, { metadata: { userId: user.id, plan, uploadedAt: Date.now() } });
    let row:any;
    const lateSubmission = quote ? Date.now() > quote.expiresAt : false;
    try {
      if (quote) {
        const record = {...quote,lateSubmission};
        [row] = await db.sql<any>`INSERT INTO exam_payment_requests(user_id,user_email,payer_name,plan_code,amount_yen,bank_key,transfer_date,receipt_blob_key,payment_quote) VALUES(${user.id},${user.email ?? ""},${name},${plan},${PLAN_PRICE[plan]},${bankKey},${transferDate},${key},${JSON.stringify(record)}::jsonb) ON CONFLICT ((payment_quote->>'id')) WHERE payment_quote IS NOT NULL DO NOTHING RETURNING id,submitted_at`;
        if (!row) {
          await store.delete(key);
          const [prior] = await db.sql<any>`SELECT id,status FROM exam_payment_requests WHERE user_id=${user.id} AND payment_quote->>'id'=${quote.id} LIMIT 1`;
          if (!prior) throw new Error("Duplicate payment quote");
          return Response.json({ok:true,paymentId:prior.id,status:prior.status,duplicate:true});
        }
      } else {
        [row] = await db.sql<any>`INSERT INTO exam_payment_requests(user_id,user_email,payer_name,plan_code,amount_yen,bank_key,transfer_date,receipt_blob_key) VALUES(${user.id},${user.email ?? ""},${name},${plan},${PLAN_PRICE[plan]},${bankKey},${transferDate || null},${key}) RETURNING id,submitted_at`;
      }
    } catch (e) {
      // An interrupted response may hide a committed insert. Preserve the
      // receipt for audit rather than deleting a possibly referenced blob.
      throw e;
    }
    afterPaymentCommit(db, context, row.id, "received");
    // A mail outage must not cause a successful request to be resubmitted.
    let email;
    try { email = await sendAdminPaymentEmail({id:row.id,name,email:user.email ?? "",plan,amount:PLAN_PRICE[plan],transferDate,amountMMK:quote?.amountMMK,pricingSource:quote?.source,rate:quote?.rate,lateSubmission}); }
    catch { email={sent:false,reason:"email_unavailable"}; }
    return Response.json({ok:true,paymentId:row.id,status:"pending",adminEmailNotification:email,lateSubmission});

  } catch (e) { return asResponse(e); }
};
