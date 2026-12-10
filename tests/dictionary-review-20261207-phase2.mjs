/** Phase 2 N3 AI editorial review, independent of production/backend. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {parse} from 'csv-parse/sync';
import {packDictionary} from '../scripts/_dictionary-packer-v7841.mjs';
import {lazyDictionaryHTML} from '../scripts/_dictionary-lazy-v7863.mjs';
const read=p=>fs.readFileSync(p,'utf8');
const parseCsv=p=>parse(read(p),{bom:true,columns:true});
const p1=parseCsv('translations/20261207_dictionary_review_phase1.csv');
const rows=parseCsv('translations/20261207_dictionary_review_phase2.csv');
const meta=JSON.parse(read('QA_DICTIONARY_20261207_PHASE2.json'));
const catalog=JSON.parse(read('DICTIONARY_v7_83_FULL_CATALOG.json'));
const base=read('assets/yk-dictionary-v778-complete-draft.js');
const completeOverlay=read('assets/yk-dictionary-v783-overlay.js');
const overlay=completeOverlay.split('/* dictionary-review-20261207-phase3:')[0].trimEnd()+'\n';
const marker='/* dictionary-review-20261207-phase2:';
assert.equal(overlay.split(marker).length,2);
const previous=overlay.split(marker)[0];
const html=read('index.html');
const start=html.indexOf('<script>',html.indexOf('<!-- ===== V7.18 Dictionary pronunciation restore:'))+8;
const runtime=html.slice(start,html.indexOf('</script>',start));
const key=w=>w.jp+'¦'+w.reading;
const status='editorial_draft_v783_not_expert_verified';
const byKey=new Map(rows.map(r=>[key(r),r]));
let passes=0;
function test(name,fn){fn();++passes;console.log('PASS '+name)}
function inspect(script,patch,data=base){
 const hook="  const input = document.getElementById('dictionarySearch');";
 assert.equal(script.split(hook).length,2);
 const ctx=vm.createContext({window:{},document:{},console});
 vm.runInContext(data,ctx);vm.runInContext(patch,ctx);
 vm.runInContext(script.replace(hook,'window.__terms=terms;return;\n'+hook),ctx);
 return JSON.parse(JSON.stringify(ctx.window.__terms));
}
const old=inspect(runtime,previous), next=inspect(runtime,overlay);
test('All 568 remaining N3 machine draft rows included exactly once; Phase 1 retained',()=>{
 const p1Ids=new Set(p1.map(r=>Number(r.index)));
 const ids=new Set(rows.map(r=>Number(r.index)));
 assert.equal(p1Ids.size,461);assert.equal(ids.size,568);assert.equal(byKey.size,568);
 assert.equal(catalog.length,8542);assert.equal(catalog.filter(w=>!w.mm.trim()).length,0);
 assert.equal(catalog.filter(w=>w.translation_review_status==='review_required').length,5776);
 const remainingN3=catalog.flatMap((w,i)=>w.level==='N3'&&w.translation_review_status==='review_required'&&!p1Ids.has(i)?[i]:[]);
 assert.deepEqual([...ids].sort((a,b)=>a-b),remainingN3);
 for(const r of rows){
  const w=catalog[Number(r.index)];
  assert(!p1Ids.has(Number(r.index)));assert.equal(key(w),key(r));
  assert.equal(w.level,'N3');assert.equal(w.translation_review_status,'review_required');
  assert.equal(w.mm,r.old_catalog_mm);assert.equal(r.translation_review_status,status);
  assert(r.new_mm.trim()&&/[\u1000-\u109f]/u.test(r.new_mm));
  assert(!/[\ufffd\x00\uac00-\ud7af]/u.test(r.new_mm));
 }
 assert.equal(meta.phase2_actual_runtime_meaning_changes,522);
 assert.equal(meta.phase2_runtime_meanings_retained,46);
 assert.equal(meta.cumulative_processed,1029);assert.equal(meta.machine_review_queue_remaining,4747);
 assert.equal(meta.by_primary_level.N3.remaining,0);assert.equal(meta.expert_verified_by_this_batch,0);
});
test('Every actual merged runtime entry preserved and only exact N3 meanings/QA notes change',()=>{
 assert.equal(old.length,10126);assert.equal(next.length,old.length);
 let seen=0;
 for(let i=0;i<old.length;i++){
  const a=old[i],b=next[i];assert.equal(key(a),key(b));
  const r=byKey.get(key(a));
  if(!r){assert.deepEqual(b,a,key(a));continue;}
  seen++;
  assert.equal(a.mm,r.old_runtime_mm);assert.equal(b.mm,r.new_mm);assert.equal(b.translation_review_status,status);
  const expected={...a,mm:r.new_mm,translation_review_status:status,qa_note:b.qa_note};
  if(a.mm!==r.new_mm)expected._v783_original_mm=a.mm;
  assert.deepEqual(b,expected,key(a));
 }
 assert.equal(seen,568);
 for(const r of p1){const t=next.find(w=>key(w)===key(r));assert.equal(t.mm,r.new_mm);assert.equal(t.translation_review_status,status);}
});
test('Nine legacy meanings retained; only the specific accidental Korean token in 対象 corrected',()=>{
 const ctx=vm.createContext({window:{},document:{},console});
 vm.runInContext(runtime.replace('const incomingV769 =','window.__legacy=terms;return;const incomingV769 ='),ctx);
 const keys=new Set(ctx.window.__legacy.map(key));
 const hits=rows.filter(r=>keys.has(key(r)));
 assert.equal(hits.length,10);
 assert.equal(hits.filter(r=>r.action==='legacy_meaning_retained'&&r.old_runtime_mm===r.new_mm).length,9);
 const target=hits.find(r=>r.action==='legacy_mixed_script_corrected');
 assert.equal(key(target),'対象¦たいしょう');assert.equal(target.old_runtime_mm,'ရည်ညွှန်း 대상 / ပစ်မှတ်');
 assert.equal(target.new_mm,'ရည်ညွှန်းထားသော ပစ်မှတ်၊ အကျုံးဝင်သည့် အရာ');
});
test('Historical overlay, Phase 1 examples and legacy arrays preserved; packed runtime uses new cache key',()=>{
 const a={window:{}},b={window:{}};
 vm.runInNewContext(previous,a);vm.runInNewContext(overlay,b);
 const x=JSON.parse(JSON.stringify(a.window.YK_DICTIONARY_V783_PATCH));
 const y=JSON.parse(JSON.stringify(b.window.YK_DICTIONARY_V783_PATCH));
 assert.deepEqual(x.legacy,y.legacy);assert.deepEqual(x.metrics,y.metrics);
 assert.deepEqual(x.editorialBatch20261207,y.editorialBatch20261207);
 assert.equal(y.editorialBatch20261207Phase2.processed,568);assert.equal(y.editorialBatch20261207Phase2.expertVerified,false);
 const m=new Map(y.patches.map(p=>[key(p),p]));
 assert.equal(m.size,y.patches.length);
 for(const t of x.patches){const q=m.get(key(t));assert(q);if(!byKey.has(key(t)))assert.deepEqual(q,t);else for(const k of Object.keys(t))if(!['mm','translation_review_status','qa_note'].includes(k))assert.deepEqual(q[k],t[k]);}
 const packed=packDictionary(base);
 const optimized=lazyDictionaryHTML(html.replace('yk-dictionary-v778-complete-draft.js?v=778qa20261105','yk-dictionary-v778-complete-draft.js?v=7841packed'));
 assert(/yk-dictionary-v783-overlay\.js\?v=783qa20261109-review20261207p(?:[23456789]|10)(?!\d)/.test(optimized.html));
 assert(!/yk-dictionary-v783-overlay\.js\?v=783qa20261109-review20261207p1(?!\d)/.test(optimized.html));
 assert.deepEqual(inspect(optimized.code,overlay,packed.code),next);
});
test('Representative erroneous translations and homographs corrected without changing the reading',()=>{
 for(const [jp,reading,mm] of [
 ['額','ひたい','နဖူး'],['乗せる','のせる','လူ သို့မဟုတ် ပစ္စည်းကို ယာဉ်ပေါ်တင်သည်၊ စီးနင်းခွင့်ပေးသည်'],
 ['無駄','むだ','အကျိုးမရှိခြင်း၊ အလဟဿဖြုန်းတီးမှု'],['訳','やく','ဘာသာပြန်ချက်'],
 ['都','みやこ','မြို့တော်၊ မြို့ကြီး'],['ミス','ミス','အမှား၊ မှားယွင်းမှု၊ အမျိုးသမီးအမည်ရှေ့ ခေါ်ဝေါ်အသုံး']
 ]){const t=next.find(w=>key(w)===jp+'¦'+reading);assert.equal(t.mm,mm);assert.equal(t.translation_review_status,status);}
 assert(runtime.includes("t.translation_review_status==='editorial_draft_v783_not_expert_verified'"));
 assert(runtime.includes("t.translation_review_status='admin_approved_override'"));
});
console.log('TOTAL DICTIONARY REVIEW PHASE2: '+passes+' PASS; runtime terms '+next.length);
if(process.argv.includes('--release')){
 const r=read('dist/assets/yk-dictionary-runtime-v7863.js');
 const data=read('dist/assets/yk-dictionary-v778-complete-draft.js');
 const patch=read('dist/assets/yk-dictionary-v783-overlay.js');
 assert(patch.startsWith(overlay));
 assert(/yk-dictionary-v783-overlay\.js\?v=783qa20261109-review20261207p(?:[23456789]|10)(?!\d)/.test(read('dist/index.html')));
 const terms=inspect(r,patch,data);
 assert.equal(terms.length,next.length);
 const tm=new Map(terms.map(t=>[key(t),t]));
 for(const row of [...p1,...rows])assert.equal(tm.get(key(row)).mm,row.new_mm);
 class El{
  constructor(){this.listeners={};this.value='';this.innerHTML='';this.textContent='';this.style={};this.dataset={};this.classList={toggle(){}};}
  addEventListener(type,fn){this.listeners[type]=fn;}
  querySelectorAll(){return [];}
 }
 const ids=['dictionarySearch','dictionaryResults','dictionaryEmpty','dictionaryToolsV7','dictFavMode','dictRecentV7','dictCountV7','dictionaryLoadMore','dictionaryReportModal','dictionaryReportForm','dictReportStatus','dictReportSend','dictReportWord','dictReportCurrent','dictReportCancel'];
 const el=Object.fromEntries(ids.map(id=>[id,new El()]));
 const saved=new Map([['yekun_dictionary_favorites_v7',JSON.stringify(['v769¦対象¦たいしょう'])]]);
 let resolveOverrides;
 const overrides=new Promise(resolve=>{resolveOverrides=resolve;});
 const ctx=vm.createContext({window:{location:{hash:'#driving-dictionary',search:'?yk_dictionary_q='+encodeURIComponent('対象')}},document:{getElementById:id=>el[id]||null,querySelectorAll:()=>[]},localStorage:{getItem:k=>saved.get(k)||null,setItem:(k,v)=>saved.set(k,v)},fetch:()=>overrides,console,setTimeout(){},clearTimeout(){},navigator:{},URLSearchParams,SpeechSynthesisUtterance:function(){}});
 for(const js of [data,patch,r])vm.runInContext(js,ctx);
 assert.equal(el.dictionarySearch.value,'対象');
 assert(el.dictionaryResults.innerHTML.includes(byKey.get('対象¦たいしょう').new_mm));
 assert(el.dictionaryResults.innerHTML.includes('★ Saved'));
 assert(el.dictionaryResults.innerHTML.includes('Expert Review လိုအပ်နေဆဲ'));
 el.dictionarySearch.value='စာဖတ်ပုံ';el.dictionarySearch.listeners.input();
 assert(el.dictionaryResults.innerHTML.includes('読み'));
 el.dictionarySearch.value='対象';el.dictionarySearch.listeners.input();
 resolveOverrides({ok:true,json:async()=>({overrides:[{word_id:'対象¦たいしょう',mm:'ရည်ညွှန်းသောအရာ (Admin QA)'}]})});
 await new Promise(resolve=>setImmediate(resolve));
 assert(el.dictionaryResults.innerHTML.includes('ရည်ညွှန်းသောအရာ (Admin QA)'));
 assert(!el.dictionaryResults.innerHTML.includes(byKey.get('対象¦たいしょう').new_mm));
 console.log('PASS generated release: all 1,029 Phase 1+2 meanings, JP/MM search, Favorite migration, draft notice and Admin override priority');
}
