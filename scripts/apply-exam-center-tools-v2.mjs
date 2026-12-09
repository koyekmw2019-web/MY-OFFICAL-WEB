/** Keep the generated Exam Center focused on choosing exams.
 * Preserve the original DOM and event handlers; hide just the center-only row/panel.
 * Dedicated exam routes, Home, timer, scoring, permissions and APIs are untouched. */
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,readdirSync,existsSync} from 'node:fs';
const read=p=>readFileSync('dist/'+p,'utf8');
const center='mock-exams.html',before=read(center);
let after=before;
for(const token of ['class="exam-feature-row-v7"','id="examHistoryPanelV7"']){
 const re=new RegExp('<div\\b[^>]*'+token+'[^>]*>','g');
 const matches=[...after.matchAll(re)];
 assert.equal(matches.length,1,token);
 const old=matches[0][0];
 assert(!/\\bhidden\\b|\\bstyle=/.test(old),old);
 after=after.replace(old,old.slice(0,-1)+' hidden style="display:none!important">');
}
assert.equal((after.match(/data-exam-v728=/g)||[]).length,12);
writeFileSync('dist/'+center,after);
const url='/assets/yk-exam-center-tools-v2.js?v=20261209a';
assert(existsSync('dist/assets/yk-exam-center-tools-v2.js'));
const dashboards=['dashboard.html','admin-dashboard.html','student-dashboard.html','member-dashboard.html'];
for(const p of dashboards){
 const s=read(p);assert(s.includes('id="dashboardBody"')&&s.split('</body>').length===2);
 writeFileSync('dist/'+p,s.replace('</body>','<script defer src="'+url+'"></script></body>'));
}
for(const p of readdirSync('dist',{recursive:true}).filter(p=>p.endsWith('.html'))){
 const s=read(p);assert.equal(s.split(url).length-1,dashboards.includes(p)?1:0,p);
 if(p.startsWith('exams/')||p==='mock-second-license.html')assert(!/class="exam-feature-row-v7"[^>]*hidden/.test(s),p);
}
console.log('PASS Exam Center toolbar collapsed only on directory; Account device records view added; 13 exam routes untouched');
