/** JLPT V2 Phase 04: reuse generated, audited grammar content + reading renderer. */
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
const read=p=>readFileSync(p,'utf8');
const path='dist/assets/yk-jlpt-learning-v782-page.js',page='dist/study/jlpt-learning.html';
let list=read(path),html=read(page);
const detail=read('dist/assets/yk88-grammar-detail.js');
const once=(s,a,b)=>{assert.equal(s.split(a).length,2,'Grammar V2 anchor: '+a.slice(0,80));return s.replace(a,()=>b)};
const renderer=detail.match(/const YK7877_READINGS=[\s\S]*?(?=\s*function initFurigana\()/)?.[0];
const url=detail.match(/fetch\('([^']*yk88-grammar-details\.json[^']*)'\)/)?.[1];
assert(renderer&&renderer.includes('function markSentenceWithRuby(e)')&&url,'Audited detail renderer missing');
const content=JSON.parse(read('dist/assets/jlpt-learning-v782-content.json')),extras=JSON.parse(read('dist/assets/yk88-grammar-details.json'));
const all=Object.values(content.levels).flatMap(l=>l.grammar);
assert.equal(all.length,524);assert.equal(Object.keys(extras.items).length,524);
for(const g of all){const x=extras.items[g.id];assert(x?.formation&&x.explanationJa&&x.explanationMy&&x.explanationEn&&x.more.length===2,g.id);assert([{ja:g.example,my:g.exampleMy,en:x.originalEnglish,focus:x.originalFocus},...x.more].every(e=>e.ja&&e.my&&e.en&&e.focus&&e.ja.includes(e.focus)),g.id)}
const fragment=read('qa/jlpt-ux-v2/grammar-inline.fragment.js').replace('__READING_RENDERER__',()=>renderer).replace('__DETAIL_URL__',()=>JSON.stringify(url));
list=once(list,' function itemHtml(item){',fragment+'\n function itemHtml(item){');
list=once(list,"  if(type==='vocabulary')","  if(type==='grammar')return grammarRow(item);\n  if(type==='vocabulary')");
list=once(list," function setTab(next){"," function setTab(next){grammarOpen='';grammarSearch='';");
list=once(list," function setLevel(next){"," function setLevel(next){grammarOpen='';grammarSearch='';");
list=once(list,"  if(action==='bookmark'){","  if(['grammar-toggle','grammar-retry','grammar-furigana'].includes(action)){grammarToggle(id,action);return}\n  if(action==='bookmark'){");
list=once(list,"\n }\n const hash=", "\n  if(tab==='grammar'){$('yk82Content').insertAdjacentHTML('afterbegin','<label class=\"yk-jv2-search-label\" for=\"ykJv2GrammarSearch\">文法検索 · Grammar search</label><input id=\"ykJv2GrammarSearch\" type=\"search\" placeholder=\"日本語・မြန်မာ\" value=\"'+fmt(grammarSearch)+'\"><p id=\"ykJv2GrammarEmpty\" hidden>မတွေ့ပါ။</p>');grammarFilter()}\n }\n const hash=");
html=once(html,'</head>','<link rel="stylesheet" href="/assets/yk-grammar-v7877.css?v=7877batch02"><link rel="stylesheet" href="/assets/yk-jlpt-grammar-v2.css?v=20261209p4"></head>');
// Preserve prior audited input cache contract; bump only the modified UI script URL.
html=once(html,'/assets/yk-jlpt-learning-v782-page.js?v=7880rc1audited','/assets/yk-jlpt-learning-v782-page.js?v=7880rc1audited-v2p4');
writeFileSync(path,list);writeFileSync(page,html);
console.log('PASS JLPT V2 compact Grammar: 524 original IDs and detail data, shared ruby renderer, lazy details');
