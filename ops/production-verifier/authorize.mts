// Private operator process. FD 3 = vault-provided admin Ed25519 PEM.
// FD 4 = independent, owner-approved CB destination JSON. Never use the deployed CB secret here.
import { createPrivateKey, randomBytes, sign, type KeyObject } from "node:crypto";
import { readFileSync } from "node:fs";
import { isatty } from "node:tty";
import { pathToFileURL } from "node:url";
import { DEPLOY_ID, destinationDigest, MAX_SECONDS, PURPOSE, SITE, STORE } from "./approval.mts";

export function signApproval(key: KeyObject, expected: string, deploy: string, now: number) {
  if (key.type !== "private" || key.asymmetricKeyType !== "ed25519" ||
      !DEPLOY_ID.test(deploy) || !Number.isSafeInteger(now)) throw new Error("Invalid authorization");
  const salt = randomBytes(32).toString("hex");
  const destination = destinationDigest(expected, salt);
  if (!destination) throw new Error("Invalid reference");
  const approval = { purpose: PURPOSE, site: SITE, context: "production", deploy,
    iat: now, exp: now + MAX_SECONDS, salt, destination };
  const payload = Buffer.from(JSON.stringify(approval)).toString("base64url");
  return payload + "." + sign(null, Buffer.from(payload, "ascii"), key).toString("base64url");
}

const API = "https://api.netlify.com";

export async function checkPublishedTarget(token: string, deploy: string, request: typeof fetch) {
  if (!DEPLOY_ID.test(deploy)) throw new Error("Invalid deploy");
  const get = async (path: string) => {
    const response = await request(API + "/api/v1/" + path, { redirect: "error", cache: "no-store",
      signal: AbortSignal.timeout(5000), headers: { Authorization: "Bearer " + token } });
    if (!response.ok) throw new Error("Cannot confirm target");
    return response.json();
  };
  const [site, candidate] = await Promise.all([get("sites/" + SITE), get("deploys/" + deploy)]);
  if (site.id !== SITE || site.published_deploy?.id !== deploy || candidate.id !== deploy ||
      candidate.site_id !== SITE || candidate.context !== "production" || candidate.state !== "ready") {
    throw new Error("Unexpected target");
  }
}

async function publish() {
  const [deploy] = process.argv.slice(2);
  const token = process.env.NETLIFY_AUTH_TOKEN;
  if (!token || !deploy || isatty(3) || isatty(4) || process.env.NETLIFY_BLOBS_CONTEXT ||
      globalThis.netlifyBlobsContext || process.env.NODE_TLS_REJECT_UNAUTHORIZED === "0") {
    throw new Error("Missing isolated operator context");
  }
  await checkPublishedTarget(token, deploy, fetch);
  const { getDeployStore } = await import("@netlify/blobs");
  const control = getDeployStore({ name: STORE, siteID: SITE, deployID: deploy, token, apiURL: API,
    consistency: "strong", fetch: (input, options) => {
      const url = new URL(String(input));
      if (url.protocol !== "https:" || url.username || url.password ||
          (new Headers(options?.headers).has("authorization") && url.origin !== API)) {
        throw new Error("Unexpected storage destination");
      }
      return fetch(input, { ...options, redirect: "error", signal: AbortSignal.timeout(5000) });
    } });
  const pem = readFileSync(3);
  let key: KeyObject;
  try { key = createPrivateKey(pem); } finally { pem.fill(0); }
  const reference = readFileSync(4, "utf8");
  const permit = signApproval(key, reference, deploy, Math.floor(Date.now() / 1000));
  const { modified } = await control.set("approval", permit, { onlyIfNew: true });
  if (modified !== true) throw new Error("Approval already exists");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await publish();
    console.info("One-time approval recorded");
  } catch {
    console.error("Approval not confirmed");
    process.exitCode = 1;
  }
}
