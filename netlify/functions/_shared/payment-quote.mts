/** Dual-currency checkout. The browser never supplies a price or an FX rate.
 * The official SBI data contract must be verified/configured before enabling MMK.
 * All rate fixtures are test-only; production has NO built-in rate or recipient.
 */
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { PLAN_PRICE } from "./security.mts";

export const SBI_PUBLIC_EXCHANGE_URL = "https://www.remit.co.jp/en/kaigaisoukin/exchangeratecommission/exchange/";
export const CB_PAY_KEY = "cb-pay-mmk";
export const QUOTE_MS = 30 * 60_000;
// SBI publishes reference rates hourly. Allow at most two publication
// intervals (one delayed interval); beyond that, fail closed. Cache lifetime
// is separate: a valid quote must always use the most recent fetched rate.
export const MAX_RATE_AGE_MS = 120 * 60_000;
const RATE_CACHE_MS = 5 * 60_000;
// The official read-only selector took 5.65s during QA. Allow a bounded
// 12s response window; stale/future rate checks remain unchanged.
export const RATE_FETCH_TIMEOUT_MS = 12_000;
export const RECEIPT_GRACE_MS = 24 * 60 * 60_000;
export type Destination = {bank: "CB Pay"; key: typeof CB_PAY_KEY; currency: "MMK"; type: "Digital Account"; holder: string; phone: string; number: string};
export type Rate = {source: "SBI Remit"; direction: "JPY/MMK"; method: "bank"; rate: string; updatedAt: string};
export type Quote = {id: string; userId: string; plan: string; currency: "MMK"; amountYen: number; amountMMK: number; rate: string; source: "SBI Remit"; rateUpdatedAt: string; issuedAt: number; expiresAt: number; destination: Destination};

export function readDestination(raw?: string): Destination | null {
  try {
    const b = JSON.parse(raw || "null");
    if (!b || typeof b.holder !== "string" || !b.holder.trim() ||
      typeof b.phone !== "string" || !/^09\d{7,10}$/.test(b.phone) ||
      typeof b.number !== "string" || !/^\d{4}-\d{4}-\d{4}-\d{4}$/.test(b.number)) return null;
    return {bank:"CB Pay", key:CB_PAY_KEY, currency:"MMK", type:"Digital Account", holder:b.holder.trim(), phone:b.phone, number:b.number};
  } catch { return null; }
}
export function rateUnits(rate: unknown): number {
  // Six decimal places; fixed point to avoid monetary floating-point errors.
  if (typeof rate !== "string" || !/^\d{1,3}(?:\.\d{1,6})?$/.test(rate)) throw new Error("Invalid exchange rate");
  const [whole, decimal=""] = rate.split(".");
  const units = Number(whole)*1_000_000 + Number(decimal.padEnd(6,"0"));
  if (!Number.isSafeInteger(units) || units < 1_000_000 || units > 100_000_000) throw new Error("Invalid exchange rate");
  return units;
}
export function validateRate(raw: unknown, now = Date.now()): Rate {
  const r = raw as Rate;
  if (!r || r.source !== "SBI Remit" || r.direction !== "JPY/MMK" || r.method !== "bank") throw new Error("Unexpected exchange rate source");
  rateUnits(r.rate);
  if (typeof r.updatedAt !== "string" || !/T.*(?:Z|[+-]\d\d:\d\d)$/.test(r.updatedAt)) throw new Error("Invalid rate timestamp");
  const updated = Date.parse(r.updatedAt);
  if (!Number.isFinite(updated) || updated > now || now - updated > MAX_RATE_AGE_MS) throw new Error("Exchange rate unavailable or stale");
  return {source:r.source,direction:r.direction,method:r.method,rate:r.rate,updatedAt:new Date(updated).toISOString()};
}
export function calculateMMK(plan: string, rate: string): number {
  if (!Object.hasOwn(PLAN_PRICE,plan)) throw new Error("Invalid plan");
  return Math.ceil(PLAN_PRICE[plan] * rateUnits(rate) / 1_000_000);
}
let cached: {url:string;rate:Rate;at:number} | null = null;
/** SBI page's own public, read-only currency selector was observed to return
 * JSON for currency=MMK, base=JPY, mode=1week. Its rate method, timezone and
 * permission for ongoing use must be confirmed before this adapter is enabled.
 * No credentials, user data or actual remittance instruction is sent.
 * A separately authorized structured bank-rate feed is supported as well.
 */
export function parsePublicSbiRate(raw:unknown,now=Date.now()):Rate {
  const data=raw as {rate:unknown;last_update:unknown;rates?:Record<string,unknown>};
  if(!data || typeof data.last_update!=="string" || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(data.last_update)) throw new Error("Unexpected SBI timestamp");
  // The activation gate requires confirmation that this timestamp is JST and
  // that the MMK selector represents the bank transfer rate.
  const local=data.last_update;
  const updatedAt=local.replace(" ","T")+"+09:00";
  return validateRate({source:"SBI Remit",direction:"JPY/MMK",method:"bank",rate:data.rate,updatedAt},now);
}
export async function fetchSbiRate(url: string, fetcher: typeof fetch = fetch, now=Date.now()): Promise<Rate> {
  const u = new URL(url);
  if (u.protocol !== "https:" || u.username || u.password || u.port || !(/(^|\.)remit\.co\.jp$/i.test(u.hostname))) throw new Error("Invalid SBI source URL");
  if (cached?.url === u.href && now - cached.at < RATE_CACHE_MS) {
    try { return validateRate(cached.rate, now); } catch { cached = null; }
  }
  const publicPage=u.href===SBI_PUBLIC_EXCHANGE_URL;
  const res = await fetcher(u, {redirect:"error", cache:"no-store", signal:AbortSignal.timeout(RATE_FETCH_TIMEOUT_MS), headers:{accept:"application/json",...(publicPage?{"content-type":"application/x-www-form-urlencoded"}:{})},...(publicPage?{method:"POST",body:"currency=MMK&base=JPY&mode=1week"}:{})});
  if (!res.ok) throw new Error("SBI rate unavailable");
  // The public form may respond as text despite returning JSON; strict JSON
  // parsing, exact endpoint and schema are required instead of HTML scraping.
  if(!publicPage&&!res.headers.get("content-type")?.includes("application/json")) throw new Error("SBI rate unavailable");
  const raw = await res.text();
  if (raw.length > 32_768) throw new Error("SBI response too large");
  const rate = publicPage?parsePublicSbiRate(JSON.parse(raw),now):validateRate(JSON.parse(raw), now);
  cached = {url:u.href,rate,at:now};
  return rate;
}
export function signQuote(userId:string, plan:string, rate:Rate, destination:Destination, secret:string, now=Date.now()): {quote:Quote;token:string} {
  if (secret.length < 32 || !userId) throw new Error("Quote configuration unavailable");
  const r = validateRate(rate,now);
  const amountMMK = calculateMMK(plan,r.rate);
  const quote:Quote = {id:randomUUID(),userId,plan,currency:"MMK",amountYen:PLAN_PRICE[plan],amountMMK,rate:r.rate,source:"SBI Remit",rateUpdatedAt:r.updatedAt,issuedAt:now,expiresAt:now+QUOTE_MS,destination};
  const payload = Buffer.from(JSON.stringify(quote)).toString("base64url");
  return {quote,token:payload+"."+createHmac("sha256",secret).update(payload).digest("base64url")};
}
export function verifyQuote(token:string,userId:string,plan:string,secret:string,now=Date.now()): Quote {
  if (!secret || secret.length < 32 || token.length > 8192) throw new Error("Invalid payment quote");
  const parts = token.split(".");
  if (parts.length !== 2) throw new Error("Invalid payment quote");
  const [payload,signature] = parts;
  const expected = createHmac("sha256",secret).update(payload).digest();
  const actual = Buffer.from(signature,"base64url");
  if (actual.length !== expected.length || !timingSafeEqual(actual,expected)) throw new Error("Invalid payment quote");
  const q = JSON.parse(Buffer.from(payload,"base64url").toString("utf8")) as Quote;
  if (q.userId !== userId || q.plan !== plan || q.currency !== "MMK" ||
      q.source !== "SBI Remit" || q.amountYen !== PLAN_PRICE[plan] ||
      q.amountMMK !== calculateMMK(plan,q.rate) || !readDestination(JSON.stringify(q.destination)) ||
      !Number.isSafeInteger(q.issuedAt) || q.issuedAt > now || q.expiresAt !== q.issuedAt+QUOTE_MS ||
      now > q.expiresAt+RECEIPT_GRACE_MS) throw new Error("Invalid or expired payment quote");
  return q;
}
export function publicQuote(q:Quote) {
  const {userId,destination,...safe} = q;
  return safe;
}
