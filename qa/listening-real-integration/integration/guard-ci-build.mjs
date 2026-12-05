import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
// Disposable tests remain isolated; hosted builds are authorized only on the exact QA project.
export const QA_SITE="56d19e67-cc2c-4bfe-802e-ce3c198494a3";
export const QA_BRANCH="qa/listening-main-parity-20261205";
export function isQAHostedBuild(env=process.env){
 return env.NETLIFY==="true"&&env.SITE_ID===QA_SITE&&env.BRANCH===QA_BRANCH&&env.CONTEXT==="production";
}
export function assertListeningBuild(env=process.env){
 if(isQAHostedBuild(env))return;
 assertDisposableBuild(env);
}
export function assertDisposableBuild(env=process.env){
 assert(!env.NETLIFY&&!env.SITE_ID&&!env.DEPLOY_ID&&!env.NETLIFY_DATABASE_URL&&!env.DATABASE_URL,'Disposable CI must never use a hosted database');
 const ci=env.GITHUB_ACTIONS==='true'&&env.GITHUB_REPOSITORY==='koyekmw2019-web/MY-OFFICAL-WEB'&&env.GITHUB_REF==='refs/heads/qa/listening-main-parity-20261205';
 assert(ci||env.YKOC_LISTENING_LOCAL_QA==='1','Listening candidate may build only on its disposable CI or explicit local QA');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))assertListeningBuild();
