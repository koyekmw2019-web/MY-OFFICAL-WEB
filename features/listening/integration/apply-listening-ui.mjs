// Apply only the approved Listening feature to a completed Main build.
import assert from 'node:assert/strict';
import {cpSync, existsSync, mkdirSync} from 'node:fs';
import {resolve,join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const here=dirname(fileURLToPath(import.meta.url)), publicDir=resolve(here,'../public');
export const route='/study/listening-center.html';
export function buildListeningRelease(dist,opts={}){
 const out=resolve(dist);
 assert(opts.releaseCandidate===true,'Requires explicit release candidate flag');
 assert(existsSync(join(out,'index.html'))&&existsSync(join(out,'study/jlpt-center.html'))&&existsSync(join(out,'video-class.html')),'Expected exact YKOC generated Main layout');
 assert(!existsSync(join(out,'study/listening-center.html')),'Listening route already exists; no overwrite');
 assert(existsSync(join(out,'login.html')),'Expected existing dedicated login page');
 mkdirSync(join(out,'listening-ui'),{recursive:true});
 for(const f of ['main-header.css','main-drawer.css','yk-logo.svg','listening.css','catalog.js','listening.js'])cpSync(join(publicDir,'listening-ui',f),join(out,'listening-ui',f));
 cpSync(join(publicDir,'study/listening-center.html'),join(out,'study/listening-center.html'));
 return {releaseCandidate:true,drawerPages:0,route,videoRoutePreserved:true,requiresStreamSecrets:true};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const enabled=process.env.LISTENING_RELEASE_ENABLED==='1';
 const canonical=process.env.SITE_ID==='357cec84-2ad8-49b4-924b-2f5cb4325c15'&&process.env.CONTEXT==='production'&&process.env.BRANCH==='main';
 if(process.argv[2]==='--candidate'&&process.env.NETLIFY!=='true') console.log(JSON.stringify(buildListeningRelease(process.argv[3]||'dist',{releaseCandidate:true})));
 else if(enabled&&canonical)console.log(JSON.stringify(buildListeningRelease('dist',{releaseCandidate:true})));
 else console.log('Listening release disabled; existing build unchanged.');
}
