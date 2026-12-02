import assert from 'node:assert/strict';
import {readFileSync,readdirSync,existsSync} from 'node:fs';
import {join} from 'node:path';
const read=p=>readFileSync(join('dist',p),'utf8');
const home=read('index.html'),center=read('study/jlpt-center.html'),lesson=read('study/jlpt-learning.html');
assert(home.includes('id="yk82Hub" class="yk-jc-teaser"'));
assert(!home.includes('id="yk82HubLevels"')&&!home.includes('id="yk822HubCountdown"'));
assert(!/<article class="[^"]*study-jlpt-card/.test(home));
assert(home.includes('id="jlpt-study-cards"'));
assert(home.includes('href="/study/jlpt-center.html"'));
assert(center.includes('id="jlpt-center"')&&center.includes('id="siteMenu"')&&center.includes('id="yk-mobile-nav"'));
assert.equal((center.match(/data-jc-level="/g)||[]).length,5);
assert.equal((center.match(/class="yk-jc-tile"/g)||[]).length,6);
assert.equal((center.match(/id="ykJcCountdown"/g)||[]).length,1);
assert(center.includes('yk-jlpt-reading-v7822.js')&&center.includes('yk-jlpt-center-mobile.js'));
assert(center.includes('rel="canonical" href="https://yekun-mryethemenstyle.netlify.app/study/jlpt-center.html"'));
assert(!center.includes('yk-jlpt-learning-v782-page.js')&&!center.includes('yk-jlpt-learning-v782-state.js'));
assert(lesson.includes('id="yk82Levels"')&&lesson.includes('id="yk82Tabs"')&&lesson.includes('id="yk82Content"'));
assert(lesson.includes('yk-jlpt-learning-v782-page.js')&&lesson.includes('yk-jlpt-learning-v782-state.js')&&lesson.includes('class="yk-jc-lesson-back"'));
for(const n of [1,2,3,4,5]){assert(existsSync('dist/exams/jlpt_n'+n+'.html'));assert(existsSync('dist/study/jlpt-n'+n+'.html'));}
function* walk(dir){for(const e of readdirSync(dir,{withFileTypes:true})){const p=join(dir,e.name);if(e.isDirectory())yield* walk(p);else if(p.endsWith('.html'))yield p;}}
let pages=0;
for(const p of walk('dist')){
 const html=readFileSync(p,'utf8');const menu=html.match(/<a\b[^>]*data-menu-search="JLPT N5 N4 N3 N2 N1 日本語"[^>]*>/);
 assert(menu&&menu[0].includes('href="/study/jlpt-center.html"'),p+': incorrect JLPT menu destination');pages++;
}
assert(pages>=35);
assert(read('sitemap.xml').includes('https://yekun-mryethemenstyle.netlify.app/study/jlpt-center.html'));
console.log('JLPT center: compact Home card, 5 levels, 6 categories, valid exams, retained lessons, '+pages+' menu targets and sitemap PASS');
// Exercise the real selector/controller without loading Identity or writing an
// exam or learning record. The browser layout still needs separate visual QA.
const {runInNewContext}=await import('node:vm');
const levels=['N5','N4','N3','N2','N1'],sections=['vocabulary','grammar','kanji','reading','listening','mock','daily','saved','reading','dictionary','guide'];
const node=(dataset={})=>({dataset,attrs:{},events:{},setAttribute(k,v){this.attrs[k]=v},getAttribute(k){return this.attrs[k]},addEventListener(k,f){this.events[k]=f},click(){this.events.click?.()},textContent:''});
const b=levels.map(jcLevel=>node({jcLevel})),a=sections.map(jcSection=>Object.assign(node({jcSection}),{badge:node(),querySelector(){return this.badge}}));
const cont=node(),copy=node(),langButtons=['my','en','ja'].map(lang=>node({lang}));
copy.attrs={'data-jc-my':'မြန်မာ','data-jc-en':'English','data-jc-ja':'日本語'};
const main={querySelectorAll(q){return q==='[data-jc-level]'?b:q==='[data-jc-section]'?a:[copy]},querySelector(){return cont}};
const storage=new Map([['yk_jlpt_hub_level_v782','N3'],['yk_lang','en']]);
const root={lang:'my'};
runInNewContext(read('assets/yk-jlpt-center-mobile.js'),{
 document:{getElementById:()=>main,querySelector:()=>({querySelectorAll:()=>langButtons}),documentElement:root},
 localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},URLSearchParams,location:{search:''},
 MutationObserver:class{observe(){}}
});
assert.equal(b[2].attrs['aria-pressed'],'true');assert.equal(copy.textContent,'English');
for(const [i,level] of levels.entries()){
 b[i].click();assert.equal(storage.get('yk_jlpt_hub_level_v782'),level);
 assert.equal(b.filter(x=>x.attrs['aria-pressed']==='true').length,1);
 for(const item of a){const s=item.dataset.jcSection,n=level[1];
  assert.equal(item.href,s==='mock'?'/exams/jlpt_n'+n+'.html':s==='guide'?'/study/jlpt-n'+n+'.html':s==='dictionary'?'/?jlpt_vocab='+level+'#driving-dictionary':'/study/jlpt-learning.html?level='+level+'&section='+s);
  assert.equal(item.badge.textContent,level);
 }
 assert.equal(cont.href,'/study/jlpt-learning.html?level='+level);
}
for(const button of langButtons){button.click();assert.equal(root.lang,button.dataset.lang);assert.equal(storage.get('yk_lang'),button.dataset.lang);assert.equal(copy.textContent,copy.attrs['data-jc-'+button.dataset.lang]);}
assert.deepEqual([...storage.keys()].sort(),['yk_jlpt_hub_level_v782','yk_lang']);
console.log('JLPT center controller: 55 category destinations, 5 level states, 3 languages and preference-only storage PASS');
assert.match(read('assets/yk-jlpt-center-mobile.css'),/html\[data-yk-ui-theme="light"\] \.yk-jc-levels button\[aria-pressed="true"\]\{color:#fff!important;background:#b9183c!important/);
assert(!existsSync('dist/jlpt-viewport-qa.htm'),'Temporary viewport harness must not ship');
