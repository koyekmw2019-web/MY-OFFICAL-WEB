import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
// Candidate review only. Never run a hosted build: repository migrations
// include a staged payment schema change requiring separate approval.
export function assertDisposableBuild(env=process.env){
 assert(!env.NETLIFY&&!env.SITE_ID&&!env.DEPLOY_ID&&!env.NETLIFY_DATABASE_URL&&!env.DATABASE_URL,'Hosted build is blocked pending separate QA database approval');
 const ci=env.GITHUB_ACTIONS==='true'&&env.GITHUB_REPOSITORY==='koyekmw2019-web/MY-OFFICAL-WEB'&&env.GITHUB_REF==='refs/heads/qa/listening-main-parity-20261205';
 assert(ci||env.YKOC_LISTENING_LOCAL_QA==='1','Listening candidate may build only on its disposable CI or explicit local QA');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))assertDisposableBuild();
