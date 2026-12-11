/** Phase 10: exact-key N1 translation edits, preserving source and prior batches. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {parse} from 'csv-parse/sync';
import {packDictionary} from '../scripts/_dictionary-packer-v7841.mjs';
import {lazyDictionaryHTML} from '../scripts/_dictionary-lazy-v7863.mjs';
const read=p=>fs.readFileSync(p,'utf8');
const csv=n=>parse(read('translations/20261207_dictionary_review_phase'+n+'.csv'),{bom:true,columns:true});
const prior=[...csv(1),...csv(2),...csv(3),...csv(4),...csv(5),...csv(6),...csv(7),...csv(8),...csv(9)], rows=csv(10);
const catalog=JSON.parse(read('DICTIONARY_v7_83_FULL_CATALOG.json'));
const meta=JSON.parse(read('QA_DICTIONARY_20261207_PHASE10.json'));
const base=read('assets/yk-dictionary-v778-complete-draft.js');
const overlay=read('assets/yk-dictionary-v783-overlay.js');
const marker='/* dictionary-review-20261207-phase10:';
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
test('581 N1 entries reviewed, exactly 1 uncertain source rows deferred; all prior data traceable',()=>{
 const priorIds=new Set(prior.map(r=>Number(r.index))),ids=new Set(rows.map(r=>Number(r.index)));
 const previousDeferred=new Set([6,7,8,9].flatMap(n=>JSON.parse(read('QA_DICTIONARY_20261207_PHASE'+n+'.json')).deferred_source_review.map(r=>r.index)));
 const pending=catalog.flatMap((w,i)=>w.level==='N1'&&w.translation_review_status==='review_required'&&!priorIds.has(i)&&!previousDeferred.has(i)?[i]:[]);
 const deferred=meta.deferred_source_review.map(r=>r.index);
 assert.deepEqual([...ids,...deferred].sort((a,b)=>a-b),pending.slice(0,582));
 assert.equal(priorIds.size,5176);assert.equal(ids.size,581);assert.equal(byKey.size,581);assert.equal(deferred.length,1);
 assert.equal(catalog.length,8542);assert.equal(catalog.filter(w=>!w.mm.trim()).length,0);
 for(const r of rows){
  const w=catalog[Number(r.index)];
  assert(!priorIds.has(Number(r.index)));assert.equal(key(w),key(r));assert.equal(w.level,'N1');
  assert.equal(w.mm,r.old_catalog_mm);assert.equal(w.translation_review_status,'review_required');
  assert.equal(catalog.filter(e=>key(e)===key(r)).length,1);
  assert(r.new_mm.trim()&&/[\u1000-\u109f]/u.test(r.new_mm));
  assert(!/[\ufffd\x00\uac00-\ud7af\u0e00-\u0e7f\u0400-\u04ff]/u.test(r.new_mm));
  assert.equal(r.translation_review_status,status);
 }
 assert.equal(meta.phase10_actual_runtime_meaning_changes,579);
 assert.equal(meta.phase10_runtime_meanings_retained,2);
 assert.equal(meta.cumulative_processed,5757);assert.equal(meta.machine_review_queue_remaining,19);
 assert.equal(meta.by_primary_level.N1.remaining,9);assert.equal(meta.by_primary_level.N2.remaining,10);
 assert.deepEqual(catalog.flatMap((w,i)=>w.translation_review_status==='review_required'&&!priorIds.has(i)&&!ids.has(i)?[i]:[]).sort((a,b)=>a-b),[119,460,483,601,1479,2090,2200,2793,3134,3881,3905,3952,3958,4056,4380,4480,4655,5096,5181]);assert.equal(meta.expert_verified_by_this_batch,0);
 assert.equal(meta.prior_deferred_carried_forward,18);assert.equal(meta.reference_checked_rows.length,8);
 assert(meta.reference_checked_rows.every(r=>ids.has(r.index)&&r.reference_url.startsWith('https://')));
});
test('Preserves all 10,126 runtime entries and all prior 5,176 edits; exact 581 N1 updates only',()=>{
 assert.equal(next.length,old.length);assert.equal(old.length,10126);
 let seen=0;
 for(let i=0;i<old.length;i++){
  const a=old[i],b=next[i];assert.equal(key(a),key(b));
  const row=byKey.get(key(a));
  if(!row){assert.deepEqual(b,a,key(a));continue;}
  seen++;assert.equal(a.mm,row.old_runtime_mm);assert.equal(b.mm,row.new_mm);
  assert.equal(b.translation_review_status,status);
  const expected={...a,mm:row.new_mm,translation_review_status:status,qa_note:b.qa_note};
  if(a.mm!==row.new_mm)expected._v783_original_mm=a.mm;
  assert.deepEqual(b,expected,key(a));
 }
 assert.equal(seen,581);const m=new Map(next.map(w=>[key(w),w]));
 for(const r of prior){const t=m.get(key(r));assert.equal(t.mm,r.new_mm);assert.equal(t.translation_review_status,status);}
});
test('All pre-existing legacy meanings are retained; historical duplicate 許可 is untouched',()=>{
 const ctx=vm.createContext({window:{},document:{},console});
 vm.runInContext(runtime.replace('const incomingV769 =','window.__legacy=terms;return;const incomingV769 ='),ctx);
 const keys=new Set(ctx.window.__legacy.map(key));const hit=rows.filter(r=>keys.has(key(r)));
 assert.equal(hit.length,2);assert(hit.every(r=>r.action==='legacy_meaning_retained'&&r.new_mm===r.old_runtime_mm));
 assert(!byKey.has('許可¦きょか'));
 assert.deepEqual(old.filter(w=>key(w)==='許可¦きょか'),next.filter(w=>key(w)==='許可¦きょか'));
});
test('Existing overlay examples, historical data, prior batches, packed data and cache key preserved',()=>{
 const a={window:{}},b={window:{}};vm.runInNewContext(previous,a);vm.runInNewContext(overlay,b);
 const x=JSON.parse(JSON.stringify(a.window.YK_DICTIONARY_V783_PATCH));
 const y=JSON.parse(JSON.stringify(b.window.YK_DICTIONARY_V783_PATCH));
 for(const k of ['legacy','metrics','editorialBatch20261207','editorialBatch20261207Phase2','editorialBatch20261207Phase3','editorialBatch20261207Phase4','editorialBatch20261207Phase5','editorialBatch20261207Phase6','editorialBatch20261207Phase7','editorialBatch20261207Phase8','editorialBatch20261207Phase9'])assert.deepEqual(y[k],x[k]);
 const m=new Map(y.patches.map(p=>[key(p),p]));assert.equal(m.size,y.patches.length);
 for(const t of x.patches){const q=m.get(key(t));assert(q);if(!byKey.has(key(t)))assert.deepEqual(q,t);else for(const k of Object.keys(t))if(!['mm','translation_review_status','qa_note'].includes(k))assert.deepEqual(q[k],t[k]);}
 assert.deepEqual(y.editorialBatch20261207Phase10,{processed:581,expertVerified:false});
 const packed=packDictionary(base);
 const optimized=lazyDictionaryHTML(html.replace('yk-dictionary-v778-complete-draft.js?v=778qa20261105','yk-dictionary-v778-complete-draft.js?v=7841packed'));
 assert(optimized.html.includes('yk-dictionary-v783-overlay.js?v=783qa20261109-review20261207p10'));
 assert.deepEqual(inspect(optimized.code,overlay,packed.code),next);
});
test('Corrected transport and everyday meanings, distinguishing homophones',()=>{
 const m=new Map(next.map(t=>[key(t),t]));
 for(const [jp,reading,mm] of [
 ["仏", "ふつ", "ပြင်သစ်နိုင်ငံကို ကိုယ်စားပြုသော အတိုကောက် ကန်ဂျိ (ふつ)။"],
 ["赴任", "ふにん", "တာဝန်သစ်ထမ်းဆောင်ရန် နေရာသစ်သို့ သွားရောက်ခြင်း။"],
 ["不便", "ふびん", "(ရှေးသုံး ふびん) သနားစရာကောင်းသော၊ ကရုဏာသက်ဖွယ် (通常 不憫)။"],
 ["扶養", "ふよう", "မိသားစုဝင်တို့၏ စားဝတ်နေရေးကို ထောက်ပံ့စောင့်ရှောက်ခြင်း။"],
 ["付録", "ふろく", "စာအုပ်၊ မဂ္ဂဇင်း၏ ဖြည့်စွက်စာ သို့မဟုတ် အပိုလက်ဆောင်ပစ္စည်း။"],
 ["保障", "ほしょう", "ဘဝ၊ အခွင့်အရေး၊ လုံခြုံမှု စသည်ကို အာမခံကာကွယ်ပေးခြင်း။"],
 ["補償", "ほしょう", "ဆုံးရှုံးနစ်နာမှုအတွက် လျော်ကြေးပေးဖြည့်ဆည်းခြင်း။"],
 ["見積り", "みつもり", "ကုန်ကျစရိတ်၊ အချိန် စသည်ကို ကြိုတင်တွက်ချက် ခန့်မှန်းခြင်း၊ ဈေးနှုန်းခန့်မှန်းစာ။"],
 ["社", "やしろ", "ဂျပန်ရှင်တိုဘာသာ နတ်ကွန်း၊ နတ်ကျောင်း (やしろ)။"],
 ["養成", "ようせい", "အသိပညာ၊ စွမ်းရည်ရှိလာစေရန် သင်ကြားလေ့ကျင့်ပျိုးထောင်ခြင်း။"]
 ]){const t=m.get(jp+'¦'+reading);assert.equal(t.mm,mm);assert.equal(t.translation_review_status,status);}
 assert(runtime.includes("t.translation_review_status==='editorial_draft_v783_not_expert_verified'"));
 assert(runtime.includes("t.translation_review_status='admin_approved_override'"));
});
console.log('TOTAL DICTIONARY REVIEW PHASE10: '+passes+' PASS; runtime terms '+next.length);
if(process.argv.includes('--release')){
 const r=read('dist/assets/yk-dictionary-runtime-v7863.js'),data=read('dist/assets/yk-dictionary-v778-complete-draft.js'),patch=read('dist/assets/yk-dictionary-v783-overlay.js');
 assert.equal(patch,overlay);assert(read('dist/index.html').includes('yk-dictionary-v783-overlay.js?v=783qa20261109-review20261207p10'));
 const terms=inspect(r,patch,data);assert.equal(terms.length,next.length);
 const tm=new Map(terms.map(t=>[key(t),t]));
 for(const row of [...prior,...rows])assert.equal(tm.get(key(row)).mm,row.new_mm);
 class El{
  constructor(){this.listeners={};this.value='';this.innerHTML='';this.textContent='';this.style={};this.dataset={};this.classList={toggle(){}};}
  addEventListener(type,fn){this.listeners[type]=fn;}
  querySelectorAll(){return [];}
 }
 const ids=['dictionarySearch','dictionaryResults','dictionaryEmpty','dictionaryToolsV7','dictFavMode','dictRecentV7','dictCountV7','dictionaryLoadMore','dictionaryReportModal','dictionaryReportForm','dictReportStatus','dictReportSend','dictReportWord','dictReportCurrent','dictReportCancel'];
 const el=Object.fromEntries(ids.map(id=>[id,new El()]));
 const saved=new Map([['yekun_dictionary_favorites_v7',JSON.stringify(['v769¦扶養¦ふよう'])]]);
 let resolveOverrides;const overrides=new Promise(resolve=>{resolveOverrides=resolve;});
 const ctx=vm.createContext({window:{location:{hash:'#driving-dictionary',search:'?yk_dictionary_q='+encodeURIComponent('扶養')}},document:{getElementById:id=>el[id]||null,querySelectorAll:()=>[]},localStorage:{getItem:k=>saved.get(k)||null,setItem:(k,v)=>saved.set(k,v)},fetch:()=>overrides,console,setTimeout(){},clearTimeout(){},navigator:{},URLSearchParams,SpeechSynthesisUtterance:function(){}});
 for(const js of [data,patch,r])vm.runInContext(js,ctx);
 assert.equal(el.dictionarySearch.value,'扶養');
 assert(el.dictionaryResults.innerHTML.includes(byKey.get('扶養¦ふよう').new_mm));
 assert(el.dictionaryResults.innerHTML.includes('★ Saved'));assert(el.dictionaryResults.innerHTML.includes('Expert Review လိုအပ်နေဆဲ'));
 el.dictionarySearch.value='ထောက်ပံ့စောင့်ရှောက်ခြင်း';el.dictionarySearch.listeners.input();assert(el.dictionaryResults.innerHTML.includes('扶養'));
 el.dictionarySearch.value='扶養';el.dictionarySearch.listeners.input();
 resolveOverrides({ok:true,json:async()=>({overrides:[{word_id:'扶養¦ふよう',mm:'မိသားစု ထောက်ပံ့ခြင်း (Admin QA)'}]})});
 await new Promise(resolve=>setImmediate(resolve));
 assert(el.dictionaryResults.innerHTML.includes('မိသားစု ထောက်ပံ့ခြင်း (Admin QA)'));
 console.log('PASS generated release: all 5,757 exact cumulative meanings, JP/MM search, Favorites, review notice, Admin override priority');
}
