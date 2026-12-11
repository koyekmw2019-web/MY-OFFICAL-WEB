import { createHash, createPublicKey, timingSafeEqual, verify } from "node:crypto";
import { readDestination } from "../../netlify/functions/_shared/payment-quote.mts";

export const SITE = "357cec84-2ad8-49b4-924b-2f5cb4325c15";
export const PURPOSE = "ykoc-production-gmail-and-cb-check-v1";
export const STORE = "ykoc-private-credential-check-v1";
export const MAX_SECONDS = 120;
export const DEPLOY_ID = /^[a-f0-9]{24}$/;

// Match the actual checkout interpretation and reject contradictory explicit labels.
export function destinationDigest(raw: string | undefined, salt: string) {
  const dest = readDestination(raw);
  if (!dest || !/^[a-f0-9]{64}$/.test(salt)) return null;
  const supplied = JSON.parse(raw!);
  for (const field of ["bank", "key", "currency", "type"] as const) {
    if (Object.hasOwn(supplied, field) && supplied[field] !== dest[field]) return null;
  }
  const fields = [PURPOSE, salt, dest.bank, dest.key, dest.currency, dest.type,
    dest.holder, dest.phone, dest.number];
  return createHash("sha256").update(JSON.stringify(fields)).digest("hex");
}

export function matchesDigest(observed: string | null, expected: string) {
  return observed !== null && /^[a-f0-9]{64}$/.test(expected) &&
    timingSafeEqual(Buffer.from(observed, "hex"), Buffer.from(expected, "hex"));
}

export type Approval = {
  purpose: string; site: string; context: string; deploy: string;
  iat: number; exp: number; salt: string; destination: string;
};

export function inApprovalWindow(p: Approval, now: number) {
  return Number.isSafeInteger(now) && Number.isSafeInteger(p.iat) && Number.isSafeInteger(p.exp) &&
    p.iat <= now && now < p.exp && p.exp - p.iat <= MAX_SECONDS;
}

export function readApproval(raw: string | null, spki: string, deploy: string, now: number): Approval | null {
  if (!raw || raw.length > 2048 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{86}$/.test(raw)) return null;
  try {
    const [payload, signature] = raw.split(".");
    const key = createPublicKey({ key: Buffer.from(spki, "base64"), type: "spki", format: "der" });
    if (key.asymmetricKeyType !== "ed25519" ||
        !verify(null, Buffer.from(payload, "ascii"), key, Buffer.from(signature, "base64url"))) return null;
    const p = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!p || p.purpose !== PURPOSE || p.site !== SITE || p.context !== "production" ||
        p.deploy !== deploy || !DEPLOY_ID.test(deploy) || !inApprovalWindow(p, now) ||
        typeof p.salt !== "string" || !/^[a-f0-9]{64}$/.test(p.salt) ||
        typeof p.destination !== "string" || !/^[a-f0-9]{64}$/.test(p.destination)) return null;
    return p;
  } catch {
    return null;
  }
}
