import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { getDeployStore, setEnvironmentContext } from "@netlify/blobs";
import { BlobsServer } from "@netlify/blobs/server";
import { DEPLOY_ID, readApproval, SITE, STORE } from "../ops/production-verifier/approval.mts";
import { checkPublishedTarget, signApproval } from "../ops/production-verifier/authorize.mts";
import { checkCb, checkGmail } from "../ops/production-verifier/checks.mts";
import { run } from "../ops/production-verifier/runtime.mts";
import handler, { config } from "../ops/production-verifier/ykoc-credential-check.mts";

const now = Date.UTC(2026, 11, 11, 0, 30) / 1000;
const deploy = "0123456789abcdef01234567";
const other = "1123456789abcdef01234567";
const context = { site: { id: SITE }, deploy: { id: deploy, context: "production", published: true } };
const admin = generateKeyPairSync("ed25519");
const spki = admin.publicKey.export({ type: "spki", format: "der" }).toString("base64");
const dest = { holder: "QA DEMO", phone: "09000000001", number: "0000-0000-0000-0001" };
const expected = JSON.stringify(dest);
const permit = signApproval(admin.privateKey, expected, deploy, now);
const valid = readApproval(permit, spki, deploy, now);
const scope = "https://www.googleapis.com/auth/gmail.send";
const vars = {
  YKOC_VERIFIER_ENABLED: "true", YKOC_VERIFIER_ADMIN_SPKI: spki,
  LISTENING_RELEASE_ENABLED: "false", EXAM_MMK_ENABLED: "false", EXAM_CUSTOMER_EMAIL_ENABLED: "false",
  EXAM_CUSTOMER_EMAIL_GMAIL_CLIENT_ID: "synthetic-client", EXAM_CUSTOMER_EMAIL_GMAIL_CLIENT_SECRET: "fixture-secret",
  EXAM_CUSTOMER_EMAIL_GMAIL_REFRESH_TOKEN: "fixture-refresh", EXAM_CB_PAY_JSON: expected,
  EXAM_PAYMENT_QUOTE_SECRET: "qa-only-quote-integrity-fixture-of-sufficient-length",
};
const goodToken = { access_token: "fixture-access", token_type: "Bearer", expires_in: 3600 };
const goodInfo = { scope, aud: vars.EXAM_CUSTOMER_EMAIL_GMAIL_CLIENT_ID };
const success = { event: "YKOC_VERIFIER_RESULT", gmailRefresh: "PASS", gmailScope: "PASS",
  cbDestination: "PASS", cbHmac: "PASS" };

function google(record = [], token = goodToken, info = goodInfo) {
  return async (url, options) => {
    assert.equal(options.method, "POST");
    assert.equal(options.redirect, "error");
    assert.equal(options.cache, "no-store");
    assert.ok(options.signal instanceof AbortSignal);
    record.push(url);
    if (url === "https://oauth2.googleapis.com/token") {
      assert.deepEqual(Object.fromEntries(options.body), { grant_type: "refresh_token",
        client_id: "synthetic-client", client_secret: "fixture-secret", refresh_token: "fixture-refresh" });
      return Response.json(token);
    }
    assert.equal(url, "https://oauth2.googleapis.com/tokeninfo");
    assert.equal(options.headers.Authorization, "Bearer fixture-access");
    return Response.json(info);
  };
}

function harness() {
  const events = [], reads = [], requests = [], env = { ...vars }, used = new Set();
  function claim(key) { if (used.has(key)) return false; used.add(key); return true; }
  const control = { approval: async () => permit, claimDeploy: async () => claim(deploy),
    claimHour: async hour => claim("hour/" + hour) };
  const ops = { read: k => { reads.push(k); return env[k]; }, controls: async () => control,
    request: google(requests), seconds: () => now, audit: e => events.push(e) };
  return { env, ops, control, events, reads, requests, used };
}

test("the scheduled adapter has no HTTP route and the review branch does not auto-discover it", async () => {
  assert.deepEqual(config, { schedule: "0 0 1 1 *" });
  const { readdir } = await import("node:fs/promises");
  const functions = new URL("../netlify/functions/", import.meta.url);
  assert.equal((await readdir(functions)).some(n => n.startsWith("ykoc-credential-check")), false);
});

test("disabled, wrong site or context, unpublished, unsafe flags and annual trigger fail before storage or secrets", async () => {
  const cases = [
    [{}, {}, now], [{ ...context, site: { id: "another-site" } }, {}, now],
    ...[{ context: "deploy-preview" }, { context: "branch-deploy" }, { id: "bad" }, { published: false }]
      .map(d => [{ ...context, deploy: { ...context.deploy, ...d } }, {}, now]),
    [context, { YKOC_VERIFIER_ENABLED: undefined }, now], [context, { YKOC_VERIFIER_ADMIN_SPKI: "" }, now],
    ...["LISTENING_RELEASE_ENABLED", "EXAM_MMK_ENABLED", "EXAM_CUSTOMER_EMAIL_ENABLED"]
      .map(k => [context, { [k]: "true" }, now]),
    [context, { EXAM_MMK_ENABLED: "unexpected" }, now], [context, {}, Date.UTC(2027, 0, 1, 12) / 1000],
  ];
  for (const [ctx, changes, at] of cases) {
    const h = harness();
    Object.assign(h.env, changes); h.ops.seconds = () => at;
    h.ops.controls = async () => { throw new Error("control should not open"); };
    await run(ctx, h.ops);
    assert.deepEqual(h.events, []); assert.deepEqual(h.requests, []);
    assert.ok(!h.reads.includes("EXAM_CB_PAY_JSON"));
  }
});

test("signed authorization enforces issuer, algorithm, purpose, audience, deploy and bounded time", () => {
  assert.ok(valid); assert.match(deploy, DEPLOY_ID);
  const encode = (p, signer = admin.privateKey, algorithm = null) => {
    const b = Buffer.from(JSON.stringify(p)).toString("base64url");
    return b + "." + sign(algorithm, Buffer.from(b), signer).toString("base64url");
  };
  for (const bad of [null, "broken", "x".repeat(2049), permit + ".x", permit.replace(/^./, "A"),
    encode({ ...valid, iat: now + 1 }), encode({ ...valid, exp: now }),
    encode({ ...valid, exp: now + 121 }), encode({ ...valid, iat: "yesterday" }),
    encode({ ...valid, deploy: other }), encode({ ...valid, purpose: "something-else" }),
    encode({ ...valid, site: "other" }), encode({ ...valid, context: "qa" }),
    encode({ ...valid, salt: "" }), encode({ ...valid, destination: "" }),
    encode(valid, generateKeyPairSync("ed25519").privateKey)]) {
    assert.equal(readApproval(bad, spki, deploy, now), null);
  }
  assert.equal(readApproval(permit, spki, deploy, now + 120), null);
  const ec = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  assert.equal(readApproval(encode(valid, ec.privateKey, "sha256"),
    ec.publicKey.export({ type: "spki", format: "der" }).toString("base64"), deploy, now), null);
  assert.throws(() => signApproval(admin.privateKey, "{}", deploy, now));
});

test("the operator checks both records at the canonical Netlify API before signing", async () => {
  const site = { id: SITE, published_deploy: { id: deploy } };
  const release = { id: deploy, site_id: SITE, context: "production", state: "ready" };
  for (const [s, d, ok] of [[site, release, true], [{ ...site, id: "other" }, release, false],
    [{ ...site, published_deploy: { id: other } }, release, false], [site, { ...release, id: other }, false],
    [site, { ...release, context: "deploy-preview" }, false], [site, { ...release, site_id: "other" }, false],
    [site, { ...release, state: "building" }, false]]) {
    const req = async (url, options) => {
      assert.equal(options.headers.Authorization, "Bearer synthetic-operator");
      assert.equal(options.redirect, "error");
      if (url === "https://api.netlify.com/api/v1/sites/" + SITE) return Response.json(s);
      assert.equal(url, "https://api.netlify.com/api/v1/deploys/" + deploy);
      return Response.json(d);
    };
    const check = checkPublishedTarget("synthetic-operator", deploy, req);
    if (ok) await check; else await assert.rejects(check);
  }
});

test("parallel invocations and cold starts consume only one authorization", async () => {
  const h = harness();
  await Promise.all(Array.from({ length: 32 }, () => run(context, { ...h.ops })));
  await run(context, { ...h.ops });
  assert.deepEqual(h.events, [success]); assert.equal(h.requests.length, 2);
  assert.equal(h.used.size, 2);
});

test("a second deploy in the same UTC hour is rate limited before any credential is read", async () => {
  const h = harness();
  await run(context, h.ops);
  h.reads.length = 0;
  h.control.approval = async () => signApproval(admin.privateKey, expected, other, now);
  h.control.claimDeploy = async () => true;
  await run({ site: context.site, deploy: { ...context.deploy, id: other } }, h.ops);
  assert.deepEqual(h.events, [success, { event: "YKOC_VERIFIER_RATE_LIMITED" }]);
  assert.equal(h.requests.length, 2); assert.ok(!h.reads.includes("EXAM_CB_PAY_JSON"));
});

test("missing approval, storage outage, uncertain claim or expiry during admission fails closed", async () => {
  for (const failed of ["approval", "claimDeploy", "claimHour", "expired", "missing"]) {
    const h = harness();
    if (failed === "expired") h.control.claimHour = async () => { h.ops.seconds = () => now + 120; return true; };
    else if (failed === "missing") h.control.approval = async () => null;
    else h.control[failed] = async () => { throw new Error("never log fixture-secret"); };
    await run(context, h.ops);
    assert.ok(!h.reads.includes("EXAM_CB_PAY_JSON")); assert.deepEqual(h.requests, []);
    assert.ok(!JSON.stringify(h.events).includes("fixture-secret"));
  }
});

test("refresh, scope and audience are evaluated independently from provider-held token information", async () => {
  for (const [token, info, refresh, result] of [
    [goodToken, goodInfo, "PASS", "PASS"], [{ ...goodToken, scope }, goodInfo, "PASS", "PASS"],
    [{ ...goodToken, scope: scope + " profile" }, goodInfo, "PASS", "FAIL"],
    [goodToken, { ...goodInfo, scope: scope + " profile" }, "PASS", "FAIL"],
    [goodToken, { ...goodInfo, aud: "wrong" }, "PASS", "FAIL"],
    [goodToken, { ...goodInfo, azp: "wrong" }, "PASS", "FAIL"],
    [goodToken, { scope }, "PASS", "NOT_VERIFIED"], [goodToken, {}, "PASS", "NOT_VERIFIED"],
    [{}, goodInfo, "NOT_VERIFIED", "NOT_VERIFIED"],
  ]) {
    assert.deepEqual(await checkGmail(k => vars[k], google([], token, info)),
      { gmailRefresh: refresh, gmailScope: result });
  }
  for (const status of [400, 401, 429, 500]) {
    assert.deepEqual(await checkGmail(k => vars[k], async () => new Response(null, { status })),
      { gmailRefresh: status < 429 ? "FAIL" : "NOT_VERIFIED", gmailScope: "NOT_VERIFIED" });
  }
  const h = harness();
  h.ops.request = async () => { throw new Error("Bearer fixture-access, fixture-refresh"); };
  await run(context, h.ops);
  assert.deepEqual(h.events, [{ ...success, gmailRefresh: "NOT_VERIFIED", gmailScope: "NOT_VERIFIED" }]);
});

test("the independently signed destination binds each account field and HMAC has a separate result", () => {
  for (const bad of [{ ...dest, holder: "OTHER" }, { ...dest, phone: "09000000002" },
    { ...dest, number: "0000-0000-0000-0002" }, { ...dest, bank: "another bank" },
    { ...dest, currency: "JPY" }, {}]) {
    assert.deepEqual(checkCb(k => k === "EXAM_CB_PAY_JSON" ? JSON.stringify(bad) : vars[k], valid),
      { cbDestination: "FAIL", cbHmac: "PASS" });
  }
  assert.deepEqual(checkCb(k => k === "EXAM_PAYMENT_QUOTE_SECRET" ? "short" : vars[k], valid),
    { cbDestination: "PASS", cbHmac: "FAIL" });
  assert.deepEqual(checkCb(() => undefined, valid), { cbDestination: "NOT_VERIFIED", cbHmac: "NOT_VERIFIED" });
});

test("the actual scheduled adapter uses local Blobs, ignores request credentials, redacts output and rejects replay", async t => {
  const dir = await mkdtemp(join(tmpdir(), "ykoc-verifier-test-"));
  const server = new BlobsServer({ directory: dir, token: "qa-only-blob-auth", logger() {} });
  t.after(async () => { await server.stop(); await rm(dir, { recursive: true, force: true }); });
  const { address } = await server.start();
  assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(new URL(address).hostname));
  const env = new Map(Object.entries(vars));
  const realFetch = globalThis.fetch;
  const logs = [], calls = [];
  t.mock.method(console, "info", line => logs.push(JSON.parse(line)));
  t.mock.method(Date, "now", () => now * 1000);
  const prior = Object.getOwnPropertyDescriptor(globalThis, "Netlify");
  Object.defineProperty(globalThis, "Netlify", { configurable: true, value: { env } });
  t.after(() => { if (prior) Object.defineProperty(globalThis, "Netlify", prior); else delete globalThis.Netlify; });
  const googleMock = google(calls);
  t.mock.method(globalThis, "fetch", (input, init) => {
    if (new URL(input).origin === new URL(address).origin) return realFetch(input, init);
    return googleMock(input, init);
  });
  setEnvironmentContext({ siteID: SITE, deployID: deploy, token: "qa-only-blob-auth", primaryRegion: "us-east-2",
    edgeURL: address, uncachedEdgeURL: address });
  const request = new Request("https://example.invalid/forged", { method: "POST",
    headers: { authorization: "Bearer ignored", "x-nf-site-id": SITE }, body: permit });
  const empty = await handler(request, context);
  assert.equal(empty.status, 204); assert.equal(await empty.text(), "");
  assert.deepEqual(calls, []); assert.deepEqual(logs, []);
  const store = getDeployStore({ name: STORE, consistency: "strong" });
  assert.equal((await store.set("approval", permit, { onlyIfNew: true })).modified, true);
  for (let i = 0; i < 2; i++) {
    const response = await handler(request, context);
    assert.equal(response.status, 204); assert.equal(await response.text(), "");
  }
  assert.equal(await store.get("used"), "1");
  assert.deepEqual(logs, [success]); assert.equal(calls.length, 2);
});
