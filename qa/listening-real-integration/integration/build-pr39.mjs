import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync } from 'node:fs';
import { isQAHostedBuild } from './guard-ci-build.mjs';
import { buildListeningRelease } from '../../../features/listening/integration/apply-listening-ui.mjs';

assert(isQAHostedBuild(), 'This harness requires the existing private Listening QA deployment.');
execFileSync('npm', ['run', 'build'], { stdio: 'inherit' });
const result = buildListeningRelease('dist', { releaseCandidate: true });
console.log('PR 39 Listening UI', result);

// Preserve the release entry point in source. Bundle the existing, independently
// fingerprinted QA adapter only for this site's published host and Identity.
cpSync('netlify/functions', 'netlify/qa39-functions', { recursive: true });
cpSync('qa/listening-real-integration/runtime/listening-access.mts', 'netlify/qa39-functions/listening-access.mts');
