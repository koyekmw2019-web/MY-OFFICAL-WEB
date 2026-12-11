import { randomUUID } from "node:crypto";
import { readDestination, signQuote, verifyQuote } from "../../netlify/functions/_shared/payment-quote.mts";
import { destinationDigest, matchesDigest, type Approval } from "./approval.mts";

export type ReadEnv = (key: string) => string | undefined;
const SEND_SCOPE = "https://www.googleapis.com/auth/gmail.send";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const INFO_URL = "https://oauth2.googleapis.com/tokeninfo";
const SCOPE_UNKNOWN = "NOT_VERIFIED";

function onlySend(scope: unknown) {
  return typeof scope === "string" && scope.trim() === SEND_SCOPE;
}

export async function checkGmail(read: ReadEnv, request: typeof fetch) {
  const result = { gmailRefresh: SCOPE_UNKNOWN, gmailScope: SCOPE_UNKNOWN };
  try {
    const client = read("EXAM_CUSTOMER_EMAIL_GMAIL_CLIENT_ID");
    const secret = read("EXAM_CUSTOMER_EMAIL_GMAIL_CLIENT_SECRET");
    const refresh = read("EXAM_CUSTOMER_EMAIL_GMAIL_REFRESH_TOKEN");
    if (!client || !secret || !refresh) return result;
    const options = { method: "POST", redirect: "error", cache: "no-store" } as const;
    const response = await request(TOKEN_URL, {
      ...options, signal: AbortSignal.timeout(3500),
      body: new URLSearchParams({ grant_type: "refresh_token", client_id: client,
        client_secret: secret, refresh_token: refresh }),
    });
    if (!response.ok) {
      if (response.status === 400 || response.status === 401) result.gmailRefresh = "FAIL";
      return result;
    }
    const token = await response.json();
    if (typeof token.access_token !== "string" || !token.access_token ||
        String(token.token_type).toLowerCase() !== "bearer" || !(Number(token.expires_in) > 0)) return result;
    result.gmailRefresh = "PASS";
    if (token.scope !== undefined && !onlySend(token.scope)) {
      result.gmailScope = "FAIL";
      return result;
    }
    // Google's auth library uses a POST with a bearer header. Never put a token in a URL.
    const info = await request(INFO_URL, {
      ...options, headers: { Authorization: "Bearer " + token.access_token,
        "Content-Type": "application/x-www-form-urlencoded" },
      signal: AbortSignal.timeout(3500),
    });
    if (!info.ok) return result;
    const grant = await info.json();
    if (typeof grant.scope !== "string" || typeof grant.aud !== "string") return result;
    result.gmailScope = onlySend(grant.scope) && grant.aud === client &&
      (grant.azp === undefined || grant.azp === client) ? "PASS" : "FAIL";
  } catch {
    // Responses and provider exceptions may contain credentials. Keep only completed checks.
  }
  return result;
}

export function checkCb(read: ReadEnv, approval: Approval) {
  const result = { cbDestination: SCOPE_UNKNOWN, cbHmac: SCOPE_UNKNOWN };
  try {
    const raw = read("EXAM_CB_PAY_JSON");
    if (raw) result.cbDestination = matchesDigest(destinationDigest(raw, approval.salt), approval.destination)
      ? "PASS" : "FAIL";
  } catch { /* The other check is independent. */ }
  try {
    const secret = read("EXAM_PAYMENT_QUOTE_SECRET");
    if (!secret) return result;
    // An unregistered subject, a fake destination, and a long-expired clock make this unusable at checkout.
    const user = "ykoc-verifier:" + randomUUID();
    const at = Date.UTC(2000, 0, 1);
    const dummy = readDestination('{"holder":"SYNTHETIC ONLY","phone":"09000000000","number":"0000-0000-0000-0000"}')!;
    result.cbHmac = "FAIL";
    const { token, quote } = signQuote(user, "week", dummy, secret, at);
    const checked = verifyQuote(token, user, "week", secret, at);
    if (checked.id !== quote.id) return result;
    const [payload, signature] = token.split(".");
    const wrong = Buffer.from(signature, "base64url");
    wrong[0] ^= 1;
    try {
      verifyQuote(payload + "." + wrong.toString("base64url"), user, "week", secret, at);
    } catch {
      result.cbHmac = "PASS";
    }
  } catch { /* Never propagate a parsed quote, destination or HMAC. */ }
  return result;
}
