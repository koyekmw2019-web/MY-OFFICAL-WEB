import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync('dist/'+p,'utf8');
const l=read('study/jlpt-center.html'),e=read('study/jlpt-explore.html'),c=read('study/jlpt-learning.html');
assert(l.includes('yk-jv2-landing')&&l.includes('id="yk822LearningCountdown"')&&l.includes('yk821-outside-note'));
assert(l.includes('href="/study/jlpt-explore.html"')&&l.includes('href="/study/jlpt-learning.html?section=daily"'));
assert(!l.includes('id="yk82Levels"')&&!l.includes('id="yk82Content"')&&!l.includes('yk-jlpt-learning-v782-page.js'));
assert(e.includes('yk-jv2-explore')&&e.includes('href="/study/jlpt-center.html"'));
assert.equal((e.match(/data-jc-level="/g)||[]).length,5);
assert.equal((e.match(/class="yk-jc-tile"/g)||[]).length,6);
assert(!e.includes('id="ykJcCountdown"'));
assert(c.includes('yk-jv2-lessons')&&c.includes('id="yk82Content"')&&c.includes('id="yk82Levels"')&&c.includes('id="yk82Tabs"'));
assert(!c.includes('id="yk822LearningCountdown"')&&!c.includes('class="yk821-hero-actions"'));
for(const p of [l,e,c]){
 assert.equal((p.match(/id="yk-mobile-nav"/g)||[]).length,1);
 assert.equal((p.match(/class="yk-mobile-nav-space"/g)||[]).length,1);
 assert(p.includes('id="siteMenu"')&&p.includes('yk-jlpt-ux-v2.css?v=20261209p23'));
}
assert(read('sitemap.xml').includes('/study/jlpt-explore.html'));
console.log('PASS JLPT V2 route split, original lesson hooks, single dock spacer, sitemap');
