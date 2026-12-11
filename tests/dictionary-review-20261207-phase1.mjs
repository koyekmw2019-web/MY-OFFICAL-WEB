/** Dictionary-only AI editorial batch. Historical source records remain unchanged. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {parse} from 'csv-parse/sync';
import {lazyDictionaryHTML} from '../scripts/_dictionary-lazy-v7863.mjs';
import {packDictionary} from '../scripts/_dictionary-packer-v7841.mjs';
const read=p=>fs.readFileSync(p,'utf8');
const rows=parse(read('translations/20261207_dictionary_review_phase1.csv'),{bom:true,columns:true});
const meta=JSON.parse(read('QA_DICTIONARY_20261207_PHASE1.json'));
const catalog=JSON.parse(read('DICTIONARY_v7_83_FULL_CATALOG.json'));
const baseScript=read('assets/yk-dictionary-v778-complete-draft.js');
const completeOverlay=read('assets/yk-dictionary-v783-overlay.js');
const overlay=completeOverlay.split('/* dictionary-review-20261207-phase2:')[0].trimEnd()+'\n';
const marker='/* dictionary-review-20261207-phase1:';
assert.equal(overlay.split(marker).length,2);
const original=overlay.split(marker)[0].trimEnd();
const html=read('index.html');
const key=w=>w.jp+'¦'+w.reading;
const byKey=new Map(rows.map(r=>[key(r),r]));
const status='editorial_draft_v783_not_expert_verified';
let passes=0;
function test(name,fn){fn();++passes;console.log('PASS '+name)}
function inspect(script,patch,data=baseScript){
  const hook="  const input = document.getElementById('dictionarySearch');";
  assert.equal(script.split(hook).length,2);
  const ctx=vm.createContext({window:{},document:{},console});
  vm.runInContext(data,ctx);vm.runInContext(patch,ctx);
  vm.runInContext(script.replace(hook,'window.__terms=terms;return;\n'+hook),ctx);
  return JSON.parse(JSON.stringify(ctx.window.__terms));
}
const begin=html.indexOf('<script>',html.indexOf('<!-- ===== V7.18 Dictionary pronunciation restore:'))+8;
const runtime=html.slice(begin,html.indexOf('</script>',begin));
const oldTerms=inspect(runtime,original), newTerms=inspect(runtime,overlay);
test('Dataset has exactly 461 distinct nonlegacy review entries with before/after traceability',()=>{
  assert.equal(rows.length,461);assert.equal(byKey.size,461);assert.equal(catalog.length,8542);
  assert.equal(catalog.filter(w=>w.translation_review_status==='review_required').length,5776);
  assert.equal(catalog.filter(w=>!w.mm.trim()).length,0);
  const legacyHook='const incomingV769 =';
  const ctx=vm.createContext({window:{},document:{},console});
  vm.runInContext(runtime.replace(legacyHook,'window.__legacy=terms;return;'+legacyHook),ctx);
  const legacyKeys=new Set(ctx.window.__legacy.map(key));
  for(const r of rows){
    const w=catalog[Number(r.index)];
    assert.equal(key(w),key(r));assert.equal(w.level,r.level);
    assert.equal(w.mm,r.old_mm);assert.equal(w.translation_review_status,'review_required');
    assert(!legacyKeys.has(key(r)));
    assert.equal(catalog.filter(c=>key(c)===key(r)).length,1);
    assert(r.new_mm.trim()&&/[\u1000-\u109f]/u.test(r.new_mm));
    assert(!/[\ufffd\x00\uac00-\ud7af]/u.test(r.new_mm));
    assert.equal(r.translation_review_status,status);
    assert.equal(r.action,r.old_mm===r.new_mm?'meaning_retained_after_review':'meaning_corrected');
  }
  assert.equal(meta.updated_meanings,428);assert.equal(meta.retained_meanings,33);
  assert.equal(meta.machine_review_queue_after,5315);assert.equal(meta.expert_verified_by_this_batch,0);
});
test('Actual runtime preserves every catalog/legacy term, order, key, reading, categories and unrelated data',()=>{
  assert.equal(newTerms.length,oldTerms.length);
  let seen=0;
  for(let i=0;i<oldTerms.length;i++){
    const before=oldTerms[i],after=newTerms[i];assert.equal(key(before),key(after));
    const row=byKey.get(key(before));
    if(!row){assert.deepEqual(after,before,key(before));continue;}
    seen++;
    assert.equal(after.mm,row.new_mm);assert.equal(after.translation_review_status,status);
    const expected={...before,mm:row.new_mm,translation_review_status:status,qa_note:after.qa_note};
    if(before.mm!==row.new_mm)expected._v783_original_mm=before.mm;
    assert.deepEqual(after,expected,key(before));
  }
  assert.equal(seen,rows.length);
  assert.equal(newTerms.filter(t=>t.mm?.trim()).length,oldTerms.filter(t=>t.mm?.trim()).length);
});
test('Public packed dictionary and lazy loader apply identical review data; old PWA cache key changed',()=>{
  const optimized=lazyDictionaryHTML(html.replace('yk-dictionary-v778-complete-draft.js?v=778qa20261105','yk-dictionary-v778-complete-draft.js?v=7841packed'));
  assert(/yk-dictionary-v783-overlay\.js\?v=783qa20261109-review20261207p(?:[123456789]|10)(?!\d)/.test(optimized.html));
  assert(!optimized.html.includes("yk-dictionary-v783-overlay.js?v=783qa20261109'"));
  const packed=packDictionary(baseScript);
  assert.deepEqual(inspect(optimized.code,overlay,packed.code),newTerms);
});
test('Historical overlay patches, example metadata and legacy edits retained',()=>{
  const before={window:{}},after={window:{}};
  vm.runInNewContext(original,before);vm.runInNewContext(overlay,after);
  const a=JSON.parse(JSON.stringify(before.window.YK_DICTIONARY_V783_PATCH));
  const b=JSON.parse(JSON.stringify(after.window.YK_DICTIONARY_V783_PATCH));
  assert.deepEqual(a.legacy,b.legacy);assert.deepEqual(a.metrics,b.metrics);
  const map=new Map(b.patches.map(p=>[key(p),p]));assert.equal(map.size,b.patches.length);
  for(const p of a.patches){
    const updated=map.get(key(p));assert(updated);
    if(!byKey.has(key(p)))assert.deepEqual(updated,p);
    else for(const field of Object.keys(p))if(!['mm','translation_review_status','qa_note'].includes(field))assert.deepEqual(updated[field],p[field]);
  }
  assert.equal(b.editorialBatch20261207.processed,461);
  assert.equal(b.editorialBatch20261207.expertVerified,false);
});
test('Representative wrong translations now use the intended meaning, with existing review notice',()=>{
  for(const [jp,reading,mm] of [
    ['乗車','じょうしゃ','ရထား၊ ဘတ်စ်ကား၊ ကား စသည့် ယာဉ်ပေါ်တက်စီးခြင်း'],
    ['首都','しゅと','နိုင်ငံ၏ မြို့တော်'],
    ['貯金','ちょきん','ငွေစုခြင်း၊ စုဆောင်းထားသောငွေ'],
    ['乗り込む','のりこむ','ယာဉ်ပေါ် တက်စီးသည်၊ နေရာတစ်ခုထဲသို့ ရည်ရွယ်ချက်ရှိရှိ ဝင်ရောက်သည်'],
    ['角','つの','တိရစ္ဆာန်၏ ဦးချို']
  ]){
    const w=newTerms.find(t=>key(t)===jp+'¦'+reading);
    assert.equal(w.mm,mm);assert.equal(w.translation_review_status,status);
  }
  assert(runtime.includes("t.translation_review_status==='editorial_draft_v783_not_expert_verified'"));
  assert(runtime.includes('Expert Review လိုအပ်နေဆဲ'));
  assert(runtime.includes("t.translation_review_status='admin_approved_override'"));
});
console.log('TOTAL DICTIONARY REVIEW PHASE1: '+passes+' PASS; runtime terms '+newTerms.length);

if(process.argv.includes('--release')){
  const generatedRuntime=read('dist/assets/yk-dictionary-runtime-v7863.js');
  const generatedBase=read('dist/assets/yk-dictionary-v778-complete-draft.js');
  const generatedOverlay=read('dist/assets/yk-dictionary-v783-overlay.js');
  assert(generatedOverlay.startsWith(overlay));
  assert(/yk-dictionary-v783-overlay\.js\?v=783qa20261109-review20261207p(?:[123456789]|10)(?!\d)/.test(read('dist/index.html')));
  const terms=inspect(generatedRuntime,generatedOverlay,generatedBase);
  assert.equal(terms.length,newTerms.length);
  for(const t of terms)if(byKey.has(key(t)))assert.equal(t.mm,byKey.get(key(t)).new_mm);
  class El {
    constructor(){this.listeners={};this.value='';this.innerHTML='';this.textContent='';this.style={};this.dataset={};this.classList={toggle(){}};}
    addEventListener(type,fn){this.listeners[type]=fn;}
    querySelectorAll(){return [];}
  }
  const ids=['dictionarySearch','dictionaryResults','dictionaryEmpty','dictionaryToolsV7','dictFavMode','dictRecentV7','dictCountV7','dictionaryLoadMore','dictionaryReportModal','dictionaryReportForm','dictReportStatus','dictReportSend','dictReportWord','dictReportCurrent','dictReportCancel'];
  const elems=Object.fromEntries(ids.map(id=>[id,new El()]));
  const saved=new Map([['yekun_dictionary_favorites_v7',JSON.stringify(['v769¦乗車¦じょうしゃ'])]]);
  let resolveOverrides;
  const overrides=new Promise(resolve=>{resolveOverrides=resolve;});
  const ctx=vm.createContext({window:{location:{hash:'#driving-dictionary',search:'?yk_dictionary_q='+encodeURIComponent('乗車')}},document:{getElementById:id=>elems[id]||null,querySelectorAll:()=>[]},localStorage:{getItem:k=>saved.get(k)||null,setItem:(k,v)=>saved.set(k,v)},fetch:()=>overrides,console,setTimeout(){},clearTimeout(){},navigator:{},URLSearchParams,SpeechSynthesisUtterance:function(){}});
  for(const script of [generatedBase,generatedOverlay,generatedRuntime])vm.runInContext(script,ctx);
  assert.equal(elems.dictionarySearch.value,'乗車');
  assert(elems.dictionaryResults.innerHTML.includes(byKey.get('乗車¦じょうしゃ').new_mm));
  assert(elems.dictionaryResults.innerHTML.includes('Expert Review လိုအပ်နေဆဲ'));
  assert(elems.dictionaryResults.innerHTML.includes('★ Saved'));
  elems.dictionarySearch.value='နိုင်ငံ၏ မြို့တော်';elems.dictionarySearch.listeners.input();
  assert(elems.dictionaryResults.innerHTML.includes('首都'));
  elems.dictionarySearch.value='乗車';elems.dictionarySearch.listeners.input();
  resolveOverrides({ok:true,json:async()=>({overrides:[{word_id:'乗車¦じょうしゃ',mm:'ယာဉ်ပေါ်သို့ တက်စီးခြင်း (Admin QA)'}]})});
  await new Promise(resolve=>setImmediate(resolve));
  assert(elems.dictionaryResults.innerHTML.includes('ယာဉ်ပေါ်သို့ တက်စီးခြင်း (Admin QA)'));
  assert(!elems.dictionaryResults.innerHTML.includes(byKey.get('乗車¦じょうしゃ').new_mm));
  console.log('PASS generated release: all 461 meanings, Japanese and Burmese search, stable Favorites, admin overrides precedence and cache-busting');
}
