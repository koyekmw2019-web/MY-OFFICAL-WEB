import test from 'node:test';
import assert from 'node:assert/strict';
import {assertDisposableBuild,assertListeningBuild,isQAHostedBuild,QA_SITE,QA_BRANCH} from '../integration/guard-ci-build.mjs';
test('hosted builds blocked even when local flag is set',()=>{
 for(const key of ['NETLIFY','SITE_ID','DEPLOY_ID','DATABASE_URL','NETLIFY_DATABASE_URL'])assert.throws(()=>assertDisposableBuild({YKOC_LISTENING_LOCAL_QA:'1',[key]:'true'}));
 assert.throws(()=>assertDisposableBuild({}));
 assert.throws(()=>assertDisposableBuild({GITHUB_ACTIONS:'true',GITHUB_REPOSITORY:'koyekmw2019-web/MY-OFFICAL-WEB',GITHUB_REF:'refs/heads/main'}));
 assert.doesNotThrow(()=>assertDisposableBuild({GITHUB_ACTIONS:'true',GITHUB_REPOSITORY:'koyekmw2019-web/MY-OFFICAL-WEB',GITHUB_REF:'refs/heads/qa/listening-main-parity-20261205'}));
});

test('owner-approved hosted build permits only the exact isolated published QA branch',()=>{
 const qa={NETLIFY:'true',SITE_ID:QA_SITE,BRANCH:QA_BRANCH,CONTEXT:'production'};
 assert(isQAHostedBuild(qa));assert.doesNotThrow(()=>assertListeningBuild(qa));
 assert.throws(()=>assertDisposableBuild(qa));
 for(const override of [{SITE_ID:'357cec84-2ad8-49b4-924b-2f5cb4325c15'},{BRANCH:'main'},{CONTEXT:'deploy-preview'},{CONTEXT:'branch-deploy'},{NETLIFY:'false'},{SITE_ID:''}])assert.throws(()=>assertListeningBuild({...qa,...override,YKOC_LISTENING_LOCAL_QA:'1'}));
});
