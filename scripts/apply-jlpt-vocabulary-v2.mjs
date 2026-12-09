/** Phase 05: derive a read-only level index from the same built Dictionary
 * runtime (legacy merge + packed bank + editorial overlay). No independent
 * authored vocabulary, DB changes or curriculum/state ID changes. */
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const read=p=>readFileSync(p,'utf8'),assets='dist/assets/';
const code=read(assets+'yk-dictionary-runtime-v7863.js');
const anchor="  const input = document.getElementById('dictionarySearch');";
assert.equal(code.split(anchor).length,2,'Dictionary merge boundary changed');
const window={};const context={window};
for(const name of ['yk-dictionary-v778-complete-draft.js','yk-dictionary-v783-overlay.js'])runInNewContext(read(assets+name),context,{timeout:10000});
runInNewContext(code.split(anchor)[0]+'\nwindow.__JLPT_V2_TERMS=terms;\n})();',context,{timeout:10000});
assert.equal(window.YK_DICTIONARY_V778.length,8542);
const terms=window.__JLPT_V2_TERMS;
assert(Array.isArray(terms)&&terms.length>=8542);
const index=new Map();
for(const t of terms){
 if(!t.jp)continue;
 const id=(t.jp||'')+'¦'+(t.reading||'');
 const levels=['N5','N4','N3','N2','N1'].filter(l=>(t.sources||[]).some(s=>String(s).startsWith('JLPT '+l)));
 if(!levels.length)continue;
 const previous=index.get(id);
 // Match the runtime's last-key lookup, preserving union of recorded memberships.
 index.set(id,{...t,id,levels:[...new Set([...(previous?.levels||[]),...levels])]});
}
const rows=[...index.values()];
const counts={};
for(const lv of ['N5','N4','N3','N2','N1']){
 const words=rows.filter(r=>r.levels.includes(lv));
 assert(words.length>0,lv);
 counts[lv]={words:words.length,examples:words.filter(w=>w.example_ja&&w.example_my).length};
 writeFileSync(assets+'jlpt-dictionary-v2-'+lv+'.json',JSON.stringify({source:'Dictionary Bank runtime and approved static overlay',level:lv,words}));
}
console.log('PASS JLPT V2 dictionary shared-runtime index',JSON.stringify(counts));
const p=assets+'yk-jlpt-learning-v782-page.js',h='dist/study/jlpt-learning.html';
let js=read(p),html=read(h);
const once=(s,a,b)=>{assert.equal(s.split(a).length,2,'Vocab V2 anchor '+a.slice(0,80));return s.replace(a,()=>b)};
js=once(js,' function drawLessons(){',read('qa/jlpt-ux-v2/vocabulary.fragment.js')+'\n function drawLessons(){if(tab==="vocabulary"&&!vocabLegacy){drawDictionaryVocabulary();return}');
js=once(js," function setTab(next){grammarOpen='';grammarSearch='';"," function setTab(next){resetVocab();grammarOpen='';grammarSearch='';");
js=once(js," function setLevel(next){grammarOpen='';grammarSearch='';"," function setLevel(next){resetVocab();grammarOpen='';grammarSearch='';");
js=once(js,"  if(['grammar-toggle','grammar-retry','grammar-furigana'].includes(action))","  if(action.startsWith('vocab-')){vocabAction(action,b);return}\n  if(['grammar-toggle','grammar-retry','grammar-furigana'].includes(action))");
js=once(js,"\n  if(tab==='grammar'){$('yk82Content').insertAdjacentHTML", "\n  if(tab==='vocabulary'&&vocabLegacy)$('yk82Content').insertAdjacentHTML('afterbegin','<button type=\"button\" class=\"yk82-action\" data-action=\"vocab-bank\">← Dictionary Bank</button><p class=\"yk82-sub\">Original lessons · existing learning progress</p>');\n  if(tab==='grammar'){$('yk82Content').insertAdjacentHTML");
html=once(html,'</head>','<link rel="stylesheet" href="/assets/yk-jlpt-vocabulary-v2.css?v=20261209p5"></head>');
html=once(html,'/assets/yk-jlpt-learning-v782-page.js?v=7880rc1audited-v2p4','/assets/yk-jlpt-learning-v782-page.js?v=7880rc1audited-v2p5');
writeFileSync(p,js);writeFileSync(h,html);
