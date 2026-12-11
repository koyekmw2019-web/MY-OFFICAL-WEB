import { createPublicKey, verify } from "node:crypto";

export const SITE = "357cec84-2ad8-49b4-924b-2f5cb4325c15";
export const PURPOSE = "ykoc-production-gmail-check-v1";
export const STORE = "ykoc-private-credential-check-v1";
export const MAX_SECONDS = 120;
export const DEPLOY_ID = /^[a-f0-9]{24}$/;

export type Approval = {
  purpose: string; site: string; context: string; deploy: string;
  iat: number; exp: number;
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
        Object.keys(p).length !== 6) return null;
    return p;
  } catch {
    return null;
  }
}
