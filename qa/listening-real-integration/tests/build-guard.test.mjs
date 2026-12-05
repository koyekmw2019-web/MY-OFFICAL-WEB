import test from 'node:test';
import assert from 'node:assert/strict';
import {assertDisposableBuild} from '../integration/guard-ci-build.mjs';
test('hosted builds blocked even when local flag is set',()=>{
 for(const key of ['NETLIFY','SITE_ID','DEPLOY_ID','DATABASE_URL','NETLIFY_DATABASE_URL'])assert.throws(()=>assertDisposableBuild({YKOC_LISTENING_LOCAL_QA:'1',[key]:'true'}));
 assert.throws(()=>assertDisposableBuild({}));
 assert.throws(()=>assertDisposableBuild({GITHUB_ACTIONS:'true',GITHUB_REPOSITORY:'koyekmw2019-web/MY-OFFICAL-WEB',GITHUB_REF:'refs/heads/main'}));
 assert.doesNotThrow(()=>assertDisposableBuild({GITHUB_ACTIONS:'true',GITHUB_REPOSITORY:'koyekmw2019-web/MY-OFFICAL-WEB',GITHUB_REF:'refs/heads/qa/listening-main-parity-20261205'}));
});
