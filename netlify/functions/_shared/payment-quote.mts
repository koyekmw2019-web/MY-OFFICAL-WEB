/** Fixed MMK checkout. Prices and destination are server-owned; quote HMAC
 * binds the issued amount, account, plan and recipient until receipt review.
 * Legacy SBI quotes are verified offline only. No exchange-rate requests.
 */
import {createHmac, randomUUID, timingSafeEqual} from "node:crypto";
import {PLAN_PRICE} from "./security.mts";

export const CB_PAY_KEY = "cb-pay-mmk";
export const QUOTE_MS = 30 * 60_000;
export const RECEIPT_GRACE_MS = 24 * 60 * 60_000;
export const FIXED_MMK_PRICES: Readonly<Record<string,number>> = Object.freeze({
  week:30000, month:60000, "3months":90000, year:150000
});
export const FIXED_PRICE_VERSION = "2026-12-01-fixed-v1";
export type Destination = {bank:"CB Pay"; key:typeof CB_PAY_KEY; currency:"MMK"; type:"Digital Account"; holder:string; phone:string; number:string};
type QuoteBase = {id:string;userId:string;plan:string;currency:"MMK";amountYen:number;amountMMK:number;issuedAt:number;expiresAt:number;destination:Destination};
export type Quote = QuoteBase & ({source:"YKOC Fixed";priceVersion:string;rate?:never;rateUpdatedAt?:never}|{source:"SBI Remit";rate:string;rateUpdatedAt:string;priceVersion?:never});

export function readDestination(raw?:string):Destination|null {
  try {
    const b=JSON.parse(raw||"null");
    if(!b||typeof b.holder!=="string"||!b.holder.trim()||
      typeof b.phone!=="string"||!/^09\d{7,10}$/.test(b.phone)||
      typeof b.number!=="string"||!/^\d{4}-\d{4}-\d{4}-\d{4}$/.test(b.number))return null;
    return {bank:"CB Pay",key:CB_PAY_KEY,currency:"MMK",type:"Digital Account",holder:b.holder.trim(),phone:b.phone,number:b.number};
  }catch{return null}
}
export function fixedMMK(plan:string):number{
  if(!Object.hasOwn(FIXED_MMK_PRICES,plan)||!Object.hasOwn(PLAN_PRICE,plan))throw new Error("Invalid plan");
  return FIXED_MMK_PRICES[plan];
}
// Historical issued SBI quotes may still be submitted/reviewed until their
// existing deadline. This calculation never contacts an external source.
export function calculateLegacyMMK(plan:string,rate:unknown):number {
  if(!Object.hasOwn(PLAN_PRICE,plan)||typeof rate!=="string"||!/^\d{1,3}(?:\.\d{1,6})?$/.test(rate))throw new Error("Invalid historical quote");
  const [whole,decimal=""]=rate.split(".");
  const units=Number(whole)*1_000_000+Number(decimal.padEnd(6,"0"));
  if(!Number.isSafeInteger(units)||units<1_000_000||units>100_000_000)throw new Error("Invalid historical quote");
  return Math.ceil(PLAN_PRICE[plan]*units/1_000_000);
}
export function validStoredQuote(q:any,plan:string,amountYen:number):boolean {
  if(!q||!Object.hasOwn(PLAN_PRICE,plan)||q.plan!==plan||q.currency!=="MMK"||
     q.amountYen!==amountYen||!Number.isSafeInteger(q.amountMMK)||q.amountMMK<=0)return false;
  // A previously signed and persisted amount does not change if the price
  // table is updated in a future release. Approval checks the receipt against it.
  if(q.source==="YKOC Fixed")return typeof q.priceVersion==="string"&&/^\d{4}-\d{2}-\d{2}-fixed-v\d+$/.test(q.priceVersion)&&q.rate===undefined&&q.rateUpdatedAt===undefined;
  if(q.source==="SBI Remit"){try{return q.amountMMK===calculateLegacyMMK(plan,q.rate)}catch{return false}}
  return false;
}
export function signQuote(userId:string,plan:string,destination:Destination,secret:string,now=Date.now()):{quote:Quote;token:string}{
  if(secret.length<32||!userId||!readDestination(JSON.stringify(destination)))throw new Error("Quote configuration unavailable");
  const amountMMK=fixedMMK(plan);
  const quote:Quote={id:randomUUID(),userId,plan,currency:"MMK",amountYen:PLAN_PRICE[plan],amountMMK,source:"YKOC Fixed",priceVersion:FIXED_PRICE_VERSION,issuedAt:now,expiresAt:now+QUOTE_MS,destination};
  const payload=Buffer.from(JSON.stringify(quote)).toString("base64url");
  return {quote,token:payload+"."+createHmac("sha256",secret).update(payload).digest("base64url")};
}
export function verifyQuote(token:string,userId:string,plan:string,secret:string,now=Date.now()):Quote{
  if(!secret||secret.length<32||token.length>8192)throw new Error("Invalid payment quote");
  const parts=token.split(".");
  if(parts.length!==2)throw new Error("Invalid payment quote");
  const [payload,signature]=parts;
  const expected=createHmac("sha256",secret).update(payload).digest();
  const actual=Buffer.from(signature,"base64url");
  if(actual.length!==expected.length||!timingSafeEqual(actual,expected))throw new Error("Invalid payment quote");
  const q=JSON.parse(Buffer.from(payload,"base64url").toString("utf8")) as Quote;
  if(!q||q.userId!==userId||!validStoredQuote(q,plan,PLAN_PRICE[plan])||
     !readDestination(JSON.stringify(q.destination))||
     typeof q.id!=="string"||!/^[-a-f0-9]{36}$/i.test(q.id)||
     !Number.isSafeInteger(q.issuedAt)||q.issuedAt>now||q.expiresAt!==q.issuedAt+QUOTE_MS||
     now>q.expiresAt+RECEIPT_GRACE_MS)throw new Error("Invalid or expired payment quote");
  return q;
}
export function publicQuote(q:Quote){const {userId,destination,...safe}=q;return safe}
