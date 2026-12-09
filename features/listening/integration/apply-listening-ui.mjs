// Apply only the approved Listening feature to a completed Main build.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,readdirSync,existsSync,cpSync,mkdirSync} from 'node:fs';
import {resolve,join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const here=dirname(fileURLToPath(import.meta.url)), publicDir=resolve(here,'../public');
export const route='/study/listening-center.html';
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
export function buildListeningRelease(dist,opts={}){
 const out=resolve(dist);
 assert(opts.releaseCandidate===true,'Requires explicit release candidate flag');
 assert(existsSync(join(out,'index.html'))&&existsSync(join(out,'study/jlpt-center.html'))&&existsSync(join(out,'video-class.html')),'Expected exact YKOC generated Main layout');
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
  if(edited!==html)edits.push([f,edited]);
 }
 assert(edits.length>=35,'Unexpected published page count; fail closed');
 const html=readFileSync(join(publicDir,'study/listening-center.html'),'utf8');
 // Same-origin production route; no login or recovery overrides.
 mkdirSync(join(out,'listening-ui'),{recursive:true});
 for(const f of ['main-header.css','main-drawer.css','yk-logo.svg','listening.css','catalog.js','listening.js'])cpSync(join(publicDir,'listening-ui',f),join(out,'listening-ui',f));
 writeFileSync(join(out,'study/listening-center.html'),html);
 for(const [p,text] of edits)writeFileSync(p,text);
 return {releaseCandidate:true,drawerPages:edits.length,route,videoRoutePreserved:true,requiresStreamSecrets:true};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const enabled=process.env.LISTENING_RELEASE_ENABLED==='1';
 const canonical=process.env.SITE_ID==='357cec84-2ad8-49b4-924b-2f5cb4325c15'&&process.env.CONTEXT==='production'&&process.env.BRANCH==='main';
 if(process.argv[2]==='--candidate'&&process.env.NETLIFY!=='true') console.log(JSON.stringify(buildListeningRelease(process.argv[3]||'dist',{releaseCandidate:true})));
 else if(enabled&&canonical)console.log(JSON.stringify(buildListeningRelease('dist',{releaseCandidate:true})));
 else console.log('Listening release disabled; existing build unchanged.');
}
