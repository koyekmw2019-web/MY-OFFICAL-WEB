/** Generated UI contract: no backend changes, all existing route actions retained. */
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
const read=p=>readFileSync(p,'utf8');
const types=['truck','taxi','bus','maintenance','car','motorcycle','moped','jlpt_n1','jlpt_n2','jlpt_n3','jlpt_n4','jlpt_n5'];
const paths=['mock-second-license.html',...types.map(t=>'exams/'+t+'.html')];
for(const p of paths){
 const s=read('dist/'+p);
 assert.match(s,/<body class="[^"]*yk-exam-start-ui"/,p);
 assert.equal(s.split('src="/assets/yk-exam-start-ui.js?v=5"').length,2,p);
 assert.equal(s.split('href="/assets/yk-exam-start-ui.css?v=6"').length,2,p);
 const toolbar=s.match(/<div class="exam-feature-row-v7[^"]*"[^>]*>([\s\S]*?)<\/div>/)?.[1];
 assert(toolbar,p+' must contain a shared toolbar');
 for(const id of ['furiganaToggleV7','examHistoryBtnV7','examBookmarkListBtnV7']) assert.equal(toolbar.split('id="'+id+'"').length,2,p+' missing or duplicated '+id);
 if(p==='mock-second-license.html'){
  assert(s.includes('id="startSecond"')&&s.includes('yk-ordinary-second-online.js'));
  assert.equal(s.split('id="furiganaToggleV7"').length,2,'ordinary-second must contain exactly one start switch');
  assert(s.includes('id="rubyToggle"')&&s.includes('setFurigana(e.target.checked)')&&s.includes("FURIGANA_PREFERENCE='yk_furigana_v7'"),'ordinary-second switch must share the actual question renderer preference');
  assert(s.includes('id="examBookmarkV7"')&&s.includes('id="examHistoryPanelV7"')&&s.includes('yk-ordinary-second-online.js?v=7890tools2'));
  assert(!s.includes('QA PREVIEW / NOT PRODUCTION'));
 }else{
  assert(s.includes('id="furiganaToggleV7"')&&s.includes('id="examHistoryBtnV7"')&&s.includes('id="examBookmarkListBtnV7"'));
  assert(s.includes('id="examPanel"')&&s.includes('id="examAccountV735"'));
  assert(s.includes("if(r.res.status===409&&r.data?.reason==='resume_other')"));
  assert.equal((s.match(/data-exam-v728=/g)||[]).length,1);
 }
}
for(const p of ['index.html','mock-exams.html','login.html','dashboard.html','member-dashboard.html','admin-dashboard.html'])
 assert(!read('dist/'+p).includes('yk-exam-start-ui'),p+' must not receive exam page styles');
const center=read('dist/mock-exams.html');
assert.equal((center.match(/data-exam-v728=/g)||[]).length,12,'directory original launch buttons');
assert(center.includes('examAccountV735')&&center.includes('furiganaToggleV7'),'directory original access and tools');
const client=read('assets/yk-exam-start-ui.js');
assert(!/method\s*:\s*["'](?:POST|PUT|DELETE|PATCH)/.test(client),'Presentation must use read-only requests');
assert(!client.includes('localStorage'),'Do not persist checkpoint or account data');
const css=read('assets/yk-exam-start-ui.css');
assert(css.includes('yk872-single-exam')&&css.includes('[data-yk-access-state="admin"]')&&css.includes('[data-yk-access-state="student"]')&&css.includes('[data-yk-access-state="paid"]'));
assert(css.includes('#examPanel.active .exam-toolbar')&&css.includes('position:relative!important;top:auto!important')&&css.includes('#examView.open')&&css.includes('> .yk-mobile-nav-space'),'Active exam mobile spacing contract');
const engine=read('assets/jlpt-native-v750.js');
assert(engine.includes('vocabulary:36,grammar:24,reading:20,listening:20'),'100 question metrics must match original native engine');
console.log('PASS exam UI contract: 13 dedicated exam types; directory and Home excluded; original Start, tools, role gates and fallback conflict action intact');

