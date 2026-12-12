import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, verify } from 'node:crypto';
import { createHandler, files, keys, freeKeys, MAX_LEASE_SECONDS } from '../../../netlify/functions/_shared/listening-access.mjs';

const origin = 'https://listening.example';
const now = 1_800_000_000_000;
function request(body) {
  return new Request(origin, {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

test('status uses only the authenticated session and server entitlement', async () => {
  for (const [name, until, expired, available] of [
    ['paid', now + 20000, false, keys],
    ['expired', now - 1000, true, freeKeys],
    ['free', null, false, freeKeys],
  ]) {
    const handler = createHandler({
      siteId: 'unit', origin, now: () => now,
      authenticate: async () => ({ id: 'member' }),
      getEntitlement: async () => ({ authenticated: true, until, expired }),
    });
    const context = { site: { id: 'unit' } };
    const reply = await handler(request({ action: 'status' }), context);
    assert.equal(reply.status, 200);
    const data = await reply.json();
    assert.equal(data.mode, name);
    assert.deepEqual(data.available, available);
    assert.equal(data.qaFixture, false);
    if (name === 'expired') {
      const denied = await handler(request({ action: 'play', category: 'BUS', video: 10 }), context);
      assert.equal(denied.status, 403);
    }
  }
});

test('only regular production requests are accepted', async () => {
  const handler = createHandler({ siteId: 'unit', origin, authenticate: async () => null });
  for (const body of [{ action: 'audit' }, { action: 'status', scenario: 'paid' }]) {
    const result = await handler(request(body), { site: { id: 'unit' } });
    assert.equal(result.status, 400);
  }
});

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const keyId = 'test-key';
const privateJwk = privateKey.export({ format: 'jwk' });
const streamSecret = (jwk, id = keyId) => JSON.stringify({
  id, jwk: Buffer.from(JSON.stringify(jwk)).toString('base64'),
});
const videos = Object.values(files).flat().map((name, i) => ({
  uid: (i + 1).toString(16).padStart(32, '0'),
  meta: { name }, requireSignedURLs: true, readyToStream: true,
}));
const bus = videos.find(v => v.meta.name === files.BUS[0]);

async function play({
  settings = {}, memberEnd = now + 600_000, sessionEnd = now + 600_000,
  getEntitlement = async () => ({ authenticated: true, until: memberEnd }),
  videoMetadata = bus, metadataStatus = 200, clip = { category: 'BUS', video: 1 },
} = {}) {
  const account = 'a'.repeat(32);
  const api = 'https://api.cloudflare.com/client/v4/accounts/' + account + '/stream';
  const env = {
    CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_STREAM_CUSTOMER_HOST: 'customer-unit.cloudflarestream.com',
    CLOUDFLARE_STREAM_METADATA_TOKEN: 'unit-metadata-read',
    CLOUDFLARE_STREAM_SIGNING_KEY: streamSecret(privateJwk), ...settings,
  };
  const calls = [];
  const handler = createHandler({
    siteId: 'unit', origin, now: () => now, getEnv: key => env[key], getEntitlement,
    authenticate: async () => ({ id: 'member', expiresAt: sessionEnd }),
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      assert.equal(options.method, 'GET');
      assert.equal(options.redirect, 'error');
      assert.equal(options.body, undefined);
      assert.deepEqual(options.headers, { authorization: 'Bearer unit-metadata-read' });
      if (url === api + '?limit=1000') return Response.json({ success: true, result: videos });
      assert.equal(url, api + '/' + bus.uid);
      return Response.json({ success: metadataStatus === 200, result: videoMetadata }, { status: metadataStatus });
    },
  });
  const response = await handler(request({ action: 'play', ...clip }), { site: { id: 'unit' } });
  return { response, body: await response.json(), calls };
}

test('play signs locally with RS256 using only two metadata GETs and no download grant', async () => {
  const { response, body, calls } = await play();
  assert.equal(response.status, 200);
  assert.match(response.headers.get('cache-control'), /no-store/);
  assert.equal(calls.length, 2);
  const playback = new URL(body.iframeUrl);
  assert.equal(playback.origin, 'https://customer-unit.cloudflarestream.com');
  const [, token, target] = playback.pathname.split('/');
  assert.equal(target, 'iframe');
  const [header, payload, signature] = token.split('.');
  assert(verify('RSA-SHA256', Buffer.from(header + '.' + payload), publicKey, Buffer.from(signature, 'base64url')));
  assert.deepEqual(JSON.parse(Buffer.from(header, 'base64url')), { alg: 'RS256', kid: keyId });
  assert.deepEqual(JSON.parse(Buffer.from(payload, 'base64url')), {
    sub: bus.uid, kid: keyId, exp: now / 1000 + MAX_LEASE_SECONDS, downloadable: false,
  });
  assert.equal(body.expiresAt, now + 180_000);
  assert.equal(body.leaseMs, 180_000);
});

test('the signed lease ends at the earlier of membership or session expiry', async () => {
  for (const [member, session] of [[37, 91], [92, 28]]) {
    const { body } = await play({ memberEnd: now + member * 1000, sessionEnd: now + session * 1000 });
    const token = new URL(body.iframeUrl).pathname.split('/')[1];
    const { exp } = JSON.parse(Buffer.from(token.split('.')[1], 'base64url'));
    assert.equal(exp * 1000, now + Math.min(member, session) * 1000);
    assert.equal(body.expiresAt, exp * 1000);
  }
});

test('private, ready metadata and a fresh entitlement remain necessary before signing', async () => {
  let reads = 0;
  const lastAccess = async () => ({ authenticated: true, until: ++reads === 1 ? now + 60_000 : now - 1 });
  for (const [options, expected] of [
    [{ metadataStatus: 403 }, 502],
    [{ videoMetadata: { ...bus, requireSignedURLs: false } }, 412],
    [{ videoMetadata: { ...bus, readyToStream: false } }, 412],
    [{ videoMetadata: { ...bus, uid: videos[0].uid } }, 412],
    [{ getEntitlement: lastAccess }, 403],
    [{ sessionEnd: now + 2_000 }, 403],
  ]) {
    const { response, body } = await play(options);
    assert.equal(response.status, expected);
    assert.equal(body.iframeUrl, undefined);
  }
});

test('missing, invalid or mismatched signing keys fail closed, including across rotation', async () => {
  const oldGrant = { CLOUDFLARE_STREAM_API_TOKEN: 'unit-obsolete-write-token' };
  for (const secret of [
    undefined, '{', JSON.stringify({ id: keyId, jwk: 'bad' }),
    streamSecret(publicKey.export({ format: 'jwk' })),
    streamSecret({ ...privateJwk, kid: 'other-key' }),
    streamSecret({ ...privateJwk, alg: 'PS256' }),
  ]) {
    const { response, body, calls } = await play({ settings: { ...oldGrant, CLOUDFLARE_STREAM_SIGNING_KEY: secret } });
    assert.equal(response.status, 503);
    assert.equal(body.iframeUrl, undefined);
    assert(calls.every(({ options }) => options.method === 'GET'));
  }
  const noRead = await play({ settings: { ...oldGrant, CLOUDFLARE_STREAM_METADATA_TOKEN: undefined } });
  assert.equal(noRead.response.status, 503);
  assert.equal(noRead.calls.length, 0);
  const next = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const { body } = await play({
    settings: { CLOUDFLARE_STREAM_SIGNING_KEY: streamSecret(next.privateKey.export({ format: 'jwk' }), 'next-key') },
  });
  const [h, p, s] = new URL(body.iframeUrl).pathname.split('/')[1].split('.');
  assert.equal(JSON.parse(Buffer.from(h, 'base64url')).kid, 'next-key');
  assert(verify('RSA-SHA256', Buffer.from(h + '.' + p), next.publicKey, Buffer.from(s, 'base64url')));
  assert.equal(verify('RSA-SHA256', Buffer.from(h + '.' + p), publicKey, Buffer.from(s, 'base64url')), false);
});

test('admin status and play use verified entitlement with session expiry cap',async()=>{
 const {body}=await play({getEntitlement:async()=>({authenticated:true,admin:true}),sessionEnd:now+27000});
 assert.equal(body.mode,'admin');assert.equal(body.expiresAt,now+27000);
 const handler=createHandler({siteId:'unit',origin,now:()=>now,authenticate:async()=>({id:'admin'}),getEntitlement:async()=>({authenticated:true,admin:true})});
 const res=await handler(request({action:'status'}),{site:{id:'unit'}});
 assert.deepEqual((await res.json()).available,keys);
});
test('cover of a locked lesson is only JPEG bytes, never token or playback grant',async()=>{
 const account='a'.repeat(32),host='customer-unit.cloudflarestream.com';
 const env={CLOUDFLARE_ACCOUNT_ID:account,CLOUDFLARE_STREAM_CUSTOMER_HOST:host,CLOUDFLARE_STREAM_METADATA_TOKEN:'read',CLOUDFLARE_STREAM_SIGNING_KEY:streamSecret(privateJwk)};
 const jpeg=Uint8Array.from([255,216,1,2,255,217]);
 const handler=createHandler({siteId:'unit',origin,now:()=>now,getEnv:k=>env[k],authenticate:async()=>({id:'free',expiresAt:now+60000}),getEntitlement:async()=>({authenticated:true}),fetchImpl:async(url,opts)=>{
  if(url.startsWith('https://api.cloudflare.com/'))return Response.json({success:true,result:videos});
  const target=new URL(url);assert.equal(target.hostname,host);assert.equal(opts.redirect,'error');
  assert.match(target.pathname,/^\/[A-Za-z0-9_.-]+\/thumbnails\/thumbnail\.jpg$/);
  assert.equal(opts.headers,undefined);
  return new Response(jpeg,{headers:{'content-type':'image/jpeg'}});
 }});
 const ctx={site:{id:'unit'}};
 const result=await handler(request({action:'cover',category:'BUS',video:1}),ctx);
 assert.equal(result.status,200);assert.equal(result.headers.get('content-type'),'image/jpeg');assert.deepEqual(new Uint8Array(await result.arrayBuffer()),jpeg);
 assert.equal((await handler(request({action:'play',category:'BUS',video:1}),ctx)).status,403);
 assert.equal((await handler(request({action:'cover',category:'BUS',video:11}),ctx)).status,400);
});
