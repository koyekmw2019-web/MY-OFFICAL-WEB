import { getDatabase } from "@netlify/database";
import type { Context } from "@netlify/functions";
import { requireAdmin } from "./_shared/auth.mts";
import { env } from "./_shared/env.mts";
import { KINDS, settings } from "./_shared/customer-email.mts";

// Read-only operational view. Never query customer identities, message bodies,
// provider IDs or raw errors into the response; never retry or modify a payment.
const MAIN = "357cec84-2ad8-49b4-924b-2f5cb4325c15";
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers });
const healthSql = `WITH scoped AS (
  SELECT n.payment_id, n.kind, n.state, n.attempts, n.updated_at, n.last_result,
    (n.state='sending' AND n.next_attempt_at<=NOW()) OR
    (n.state='retry' AND (n.attempts>=6 OR n.first_attempt_at<=NOW()-INTERVAL '20 hours')) AS stale
  FROM exam_customer_email_events n
  WHERE ($1::text='' OR EXISTS (SELECT 1 FROM exam_payment_requests p
    WHERE p.id=n.payment_id AND lower(p.user_email)=$1))
), recent AS (
  SELECT payment_id::text AS request_id, kind, state, updated_at,
    CASE WHEN stale THEN 'stale' WHEN last_result LIKE 'oauth_%' THEN 'oauth'
    WHEN last_result LIKE 'gmail_%' THEN 'gmail' ELSE 'manual_review' END AS reason
  FROM scoped WHERE state='review' OR stale
  ORDER BY updated_at DESC, payment_id DESC, kind LIMIT 12
)
SELECT COUNT(*) FILTER (WHERE state='review')::int AS review,
       COUNT(*) FILTER (WHERE state='retry' AND NOT stale)::int AS retry,
       COUNT(*) FILTER (WHERE state='sending' AND NOT stale)::int AS in_flight,
       COUNT(*) FILTER (WHERE stale)::int AS stale,
       COALESCE((SELECT jsonb_agg(to_jsonb(recent) ORDER BY updated_at DESC, request_id, kind) FROM recent), '[]'::jsonb) AS issues
FROM scoped`;

export default async (req: Request, context: Context) => {
  if (req.method !== "GET") return reply({ error: "Method not allowed" }, 405);
  try { await requireAdmin(); } catch (e) {
    const code = e instanceof Response && [401,403].includes(e.status) ? e.status : 503;
    return reply({ error: code === 401 ? "Unauthorized" : code === 403 ? "Forbidden" : "Status unavailable" }, code);
  }
  try {
    const enabled = env("EXAM_CUSTOMER_EMAIL_ENABLED") === "true";
    const siteId = env("EXAM_CUSTOMER_EMAIL_SITE_ID") || "";
    const mode = env("EXAM_CUSTOMER_EMAIL_MODE");
    const qaTo = (env("EXAM_CUSTOMER_EMAIL_QA_TO") || "").toLowerCase();
    // Inspect a configured QA ledger even when sending is disabled. A misbound
    // site/preview is never allowed to read the ledger, even with admin role.
    const scoped = !!siteId && siteId === context?.site?.id && context?.deploy?.context === "production" && context?.deploy?.published === true &&
      ((mode === "live" && siteId === MAIN && !qaTo) ||
       (mode === "qa" && siteId !== MAIN && qaTo.length <= 254 && /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(qaTo)));
    const config = enabled ? (settings(context) ? "active" : "misconfigured") : "disabled";
    if (!scoped) return reply({ config: enabled ? "misconfigured" : "disabled", inspected: false, counts: null, issues: [] });
    const { rows } = await getDatabase().pool.query(healthSql, [mode === "qa" ? qaTo : ""]);
    const row = rows[0];
    if (!row) throw Error("missing health summary");
    const counts = { review: Number(row.review), retry: Number(row.retry), inFlight: Number(row.in_flight), stale: Number(row.stale) };
    if (Object.values(counts).some(n => !Number.isSafeInteger(n) || n < 0) || !Array.isArray(row.issues)) throw Error("invalid health summary");
    const issues = row.issues.slice(0,12).map((r:any) => ({ requestId: String(r.request_id), kind: r.kind, state: r.state,
      reason: ["oauth","gmail","stale","manual_review"].includes(r.reason) ? r.reason : "manual_review",
      updatedAt: new Date(r.updated_at).toISOString() }));
    if (issues.some((r:any) => !/^\d+$/.test(r.requestId) || !KINDS.includes(r.kind) || !["review","sending","retry"].includes(r.state))) throw Error("invalid health issue");
    return reply({ config, inspected: true, counts, issues, checkedAt: new Date().toISOString() });
  } catch {
    // Database errors can reveal schema/customer details. No raw error logging.
    return reply({ error: "Customer email status unavailable" }, 503);
  }
};
