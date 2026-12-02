import { env } from "./env.mts";
import { readDestination, CB_PAY_KEY } from "./payment-quote.mts";
export function japanBanks(): any[] {
  const raw = env("EXAM_BANK_ACCOUNTS_JSON");
  if (!raw) return [];
  const banks = JSON.parse(raw);
  if (!Array.isArray(banks)) throw new Error("Bank account configuration is invalid");
  return banks.filter(b => b && String(b.bank || b.name || b.key || "") !== CB_PAY_KEY && b.currency !== "MMK");
}
export function cbConfig() {
  const destination = readDestination(env("EXAM_CB_PAY_JSON"));
  const secret = env("EXAM_PAYMENT_QUOTE_SECRET") || "";
  if (env("EXAM_MMK_ENABLED") !== "true" || !destination || secret.length < 32) return null;
  return {destination,secret};
}
/** Feature is unavailable until staged migration is explicitly approved/applied. */
export async function quoteSchemaReady(db: any) {
  const rows = await db.sql`SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='exam_payment_requests' AND column_name='payment_quote' AND data_type='jsonb') AND to_regclass('exam_payment_quote_unique') IS NOT NULL AS ready`;
  return rows[0]?.ready === true;
}
