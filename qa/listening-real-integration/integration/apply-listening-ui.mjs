/** Add the approved Listening UI to a generated, isolated QA dist folder.
 * Not invoked by the Main build. Real access endpoint is separately fail-closed until isolated Identity/DB are configured.
 * Run only after the exact published Main build in a disposable QA checkout. */
import assert from 'node:assert/strict';
import {assertListeningBuild} from './guard-ci-build.mjs';
import {readFileSync,writeFileSync,readdirSync,existsSync,cpSync,mkdirSync} from 'node:fs';
import {resolve,join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const here=dirname(fileURLToPath(import.meta.url)), publicDir=resolve(here,'../public');
export const route='/study/listening-center.html';
// Recovery tokens belong to this isolated QA origin only. Send the fragment
// to the existing dedicated login page before the home app can consume it.
export function qaRecoveryDestination(location){
 if(location.origin!=='https://yekun-ordinary-second-qa.netlify.app'||!['/','/index.html'].includes(location.pathname))return null;
 const hash=location.hash;
 if(typeof hash!=='string'||hash[0]!=='#'||!new URLSearchParams(hash.slice(1)).get('recovery_token'))return null;
 return '/login.html'+hash;
}
export function patchQARecoveryHome(html){
 assert(!html.includes('data-qa-recovery-route'),'Recovery route already installed');
 const shim='<script data-qa-recovery-route>(function(){const destination=('+qaRecoveryDestination.toString()+')(location);if(destination){history.replaceState(null,"",location.pathname+location.search);location.replace(destination);}})();</script>';
 assert.equal((html.match(/<head\b[^>]*>/gi)||[]).length,1,'Expected one head');
 return html.replace(/<head\b[^>]*>/i,m=>m+shim);
}
export function patchQARecoveryLogin(html){
 assert(!html.includes('data-qa-auth-banner'),'QA login banner already installed');
 assert.equal((html.match(/<body\b[^>]*>/gi)||[]).length,1,'Expected one body');
 assert(html.includes('id="newPasswordForm"'),'Missing existing password recovery form');
 const banner='<div data-qa-auth-banner role="note" style="position:relative;text-align:center;background:#3d0a12;color:#fff;padding:10px 12px;font:700 14px/1.5 system-ui,sans-serif">PRIVATE QA · YKOC ACCOUNT RECOVERY — Main မဟုတ်ပါ</div>';
 return html.replace(/<title>/i,'<title>PRIVATE QA · ').replace(/<body\b[^>]*>/i,m=>m+banner);
}
const icon='<svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 14v-3a9 9 0 0 1 18 0v3M3 13h3a2 2 0 0 1 2 2v5H6a3 3 0 0 1-3-3zM21 13h-3a2 2 0 0 0-2 2v5h2a3 3 0 0 0 3-3z"/></svg>';
const tile='<a class="shortcut" data-menu-search="Listening Practice နားထောင်ရန် TRUCK TAXI BUS" data-listening-tile href="'+route+'"><span class="symbol">'+icon+'</span><span class="ja">နားထောင်ရန်</span><b>Listening Practice</b><small>35 Videos · 70 Questions</small></a>';
export function patchDrawer(html,{preservePortal=false}={}){
 const old=/<a\b(?=[^>]*class="shortcut")(?=[^>]*data-menu-search="Portal YE KUN ポータル")[^>]*>[\s\S]*?<\/a>/g;
 assert.equal((html.match(old)||[]).length,1,'Expected exactly one existing Portal shortcut; fail closed');
 const edited=html.replace(old,tile);
 // No existing nav label/link or anything outside the Portal shortcut may change.
 assert.equal(edited.replace(tile,html.match(old)[0]),html);
 if(!preservePortal)return edited;
 // Portal remains in its existing home section and is also reachable from More resources.
 const resources=/<details class="yk-other-resources">\s*<summary[^>]*>[\s\S]*?<\/summary>/g;
 assert.equal((edited.match(resources)||[]).length,1,'Missing existing resource group');
 return edited.replace(resources,m=>m+html.match(old)[0]);
}
export function buildListeningQA(dist,opts={}){
 const out=resolve(dist);
 assert(opts.qaOnly===true,'Requires explicit QA-only flag');
 assert(existsSync(join(out,'index.html'))&&existsSync(join(out,'study/jlpt-center.html'))&&existsSync(join(out,'video-class.html')),'Expected exact YKOC generated QA layout');
 assert(!existsSync(join(out,'study/listening-center.html')),'Listening route already exists; no overwrite');
 assert(existsSync(join(out,'login.html')),'Expected existing dedicated login page');
 const pages=readdirSync(out,{recursive:true}).filter(p=>p.endsWith('.html'));
 const edits=[];
 for(const path of pages){
  const f=join(out,path),html=readFileSync(f,'utf8');
  let edited=html;
  if(html.includes('id="siteMenu"')){
   assert(html.includes('id="yk-mobile-nav"'),'Existing dock absent in '+path);
   edited=patchDrawer(html,{preservePortal:true});
  }
  if(path==='index.html')edited=patchQARecoveryHome(edited);
  if(path==='login.html')edited=patchQARecoveryLogin(edited);
  if(edited!==html)edits.push([f,edited]);
 }
 assert(edits.length>=35,'Unexpected published page count; fail closed');
 const html=readFileSync(join(publicDir,'study/listening-center.html'),'utf8').replace('data-listening-view="center"','data-listening-view="center" data-integrated="true"').replace('</head>','<script type="module" src="/assets/identity.bundle.js"></script></head>');
 // Source shell keeps the route links on the QA origin instead of opening Main.
 mkdirSync(join(out,'listening-ui'),{recursive:true});
 for(const f of ['main-header.css','main-drawer.css','yk-logo.svg','listening.css','catalog.js','listening.js'])cpSync(join(publicDir,'listening-ui',f),join(out,'listening-ui',f));
 writeFileSync(join(out,'study/listening-center.html'),html);
 for(const [p,text] of edits)writeFileSync(p,text);
 return {qaOnly:true,drawerPages:edits.length,route,videoRoutePreserved:true,requiresStreamSecrets:true};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 assertListeningBuild();
 assert(process.argv[2]==='--qa-only'&&process.argv[3],'Usage: node apply-listening-ui.mjs --qa-only path/to/generated-QA-dist');
 console.log(JSON.stringify(buildListeningQA(process.argv[3],{qaOnly:true})));
}
