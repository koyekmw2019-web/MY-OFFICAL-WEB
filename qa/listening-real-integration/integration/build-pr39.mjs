import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync } from 'node:fs';
import { isQAHostedBuild } from './guard-ci-build.mjs';
import { buildListeningRelease } from '../../../features/listening/integration/apply-listening-ui.mjs';


import { resolveCatalog } from '../../../netlify/functions/_shared/listening-access.mjs';

async function logStreamDurations() {
  const account = process.env.CLOUDFLARE_ACCOUNT_ID;
  const token = process.env.CLOUDFLARE_STREAM_API_TOKEN;
  assert(account && /^[a-f0-9]{32}$/i.test(account) && token, 'Private QA Stream configuration is unavailable');
  const url = new URL('https://api.cloudflare.com/client/v4/accounts/' + account + '/stream');
  url.searchParams.set('limit', '1000');
  const response = await fetch(url, {
    headers: { authorization: 'Bearer ' + token },
    redirect: 'error',
    signal: AbortSignal.timeout(20000),
  });
  assert(response.ok, 'Stream metadata read failed with HTTP ' + response.status);
  const data = await response.json();
  assert(data.success && Array.isArray(data.result), 'Stream catalog unavailable');
  const map = resolveCatalog(data.result);
  const byId = new Map(data.result.map(video => [video.uid, video.duration]));
  const groups = {};
  for (const [key, uid] of map) {
    const duration = byId.get(uid);
    assert(typeof duration === 'number' && Number.isFinite(duration) && duration > 0, 'Missing duration for ' + key);
    const [category] = key.split('-');
    (groups[category] ??= []).push(duration);
  }
  for (const [category, seconds] of Object.entries(groups)) {
    console.log('YKOC_STREAM_SECONDS', category, JSON.stringify(seconds));
  }
}

assert(isQAHostedBuild(), 'This harness requires the existing private Listening QA deployment.');
await logStreamDurations();
execFileSync('npm', ['run', 'build'], { stdio: 'inherit' });
const result = buildListeningRelease('dist', { releaseCandidate: true });
console.log('PR 39 Listening UI', result);

// Preserve the release entry point in source. Bundle the existing, independently
// fingerprinted QA adapter only for this site's published host and Identity.
cpSync('netlify/functions', 'netlify/qa39-functions', { recursive: true });
cpSync('qa/listening-real-integration/runtime/listening-access.mts', 'netlify/qa39-functions/listening-access.mts');
