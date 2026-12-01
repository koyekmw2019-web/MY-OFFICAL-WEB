import { env } from "./env.mts";
import { readDestination, CB_PAY_KEY, SBI_PUBLIC_EXCHANGE_URL } from "./payment-quote.mts";
export function japanBanks(): any[] {
  const raw = env("EXAM_BANK_ACCOUNTS_JSON");
  if (!raw) return [];
  const banks = JSON.parse(raw);
  if (!Array.isArray(banks)) throw new Error("Bank account configuration is invalid");
  return banks.filter(b => b && String(b.bank || b.name || b.key || "") !== CB_PAY_KEY && b.currency !== "MMK");
}
export function cbConfig() {
  const destination = readDestination(env("EXAM_CB_PAY_JSON"));
  const rateUrl = env("EXAM_SBI_RATE_FEED_URL") || "";
  const secret = env("EXAM_PAYMENT_QUOTE_SECRET") || "";
  if (env("EXAM_MMK_ENABLED") !== "true" || !destination || !rateUrl || secret.length < 32) return null;
  // Separate confirmation of source permission, bank-rate mapping and JST
  // semantics is mandatory for the publicly observed selector.
  let url: URL;
  try { url=new URL(rateUrl); } catch { return null; }
  if (url.protocol !== "https:" || url.username || url.password || url.port || !/(^|\.)remit\.co\.jp$/i.test(url.hostname)) return null;
  if (url.href === SBI_PUBLIC_EXCHANGE_URL && env("EXAM_SBI_PUBLIC_FEED_VERIFIED") !== "true") return null;
  return {destination,rateUrl,secret};
}
/** Feature is unavailable until staged migration is explicitly approved/applied. */
export async function quoteSchemaReady(db: any) {
  const rows = await db.sql`SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='exam_payment_requests' AND column_name='payment_quote' AND data_type='jsonb') AND to_regclass('exam_payment_quote_unique') IS NOT NULL AS ready`;
  return rows[0]?.ready === true;
}
