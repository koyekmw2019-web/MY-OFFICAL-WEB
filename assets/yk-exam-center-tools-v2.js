/* Account-only view of existing device-local legacy exam records.
 * No mutations, no uploads, no claim these records belong to the signed-in account. */
(()=>{
'use strict';
const root=document.getElementById('dashboardBody');if(!root)return;
const copy={
 en:{history:'Score History (this browser)',bookmarks:'Bookmarked questions (this browser)',note:'Saved on this browser, not tied to your account. On a shared device these may include another user’s records. Scores here are not server-verified.',empty:'No saved records in this browser.',show:'Show saved records',pass:'PASS',review:'REVIEW'},
 my:{history:'စာမေးပွဲရမှတ်မှတ်တမ်း (ဤ Browser)',bookmarks:'မှတ်သားထားသော မေးခွန်းများ (ဤ Browser)',note:'ဤ Browser ထဲတွင်သာ သိမ်းထားသော မှတ်တမ်းများဖြစ်ပြီး Account နှင့် မချိတ်ဆက်ထားပါ။ အတူသုံးသော ဖုန်းတွင် အခြားသူ၏ မှတ်တမ်း ပါနိုင်ပါသည်။ ရမှတ်များကို Server မှ အတည်ပြုထားခြင်း မရှိပါ။',empty:'ဤ Browser တွင် မှတ်တမ်းမရှိသေးပါ။',show:'သိမ်းထားသော မှတ်တမ်းများ ကြည့်ရန်',pass:'အောင်',review:'ပြန်လေ့လာရန်'},
 ja:{history:'スコア履歴（このブラウザ）',bookmarks:'ブックマークした問題（このブラウザ）',note:'このブラウザ内の保存データです。アカウントとは連携していません。共有端末では他の利用者の記録が含まれる場合があります。スコアはサーバー未確認です。',empty:'このブラウザに保存された記録はありません。',show:'保存された記録を表示',pass:'合格',review:'復習'}
};
const lang=()=>copy[document.documentElement.lang]||copy.en;
function el(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;}
function read(key){try{const a=JSON.parse(localStorage.getItem(key)||'[]');return Array.isArray(a)?a:[]}catch{return []}}
function render(d){
 const l=lang(),kind=d.dataset.ykDeviceExam,host=d.querySelector('[data-device-records]');host.replaceChildren();
 const items=read(kind==='history'?'yk_exam_history_v7':'yk_exam_bookmarks_v7').slice(0,kind==='history'?24:120);
 const list=el('div','records');
 for(const item of items){
  if(kind==='bookmarks'){
   if(typeof item!=='string'||!item.trim())continue;
   list.append(el('article','record',item.slice(0,4000)));
  }else{
   if(!item||typeof item!=='object'||typeof item.type!=='string')continue;
   const row=el('article','record');const score=Number.isFinite(item.total)?String(item.total):'—';
   const type=item.type.slice(0,40).toUpperCase(),driving=['TRUCK','TAXI','BUS'].includes(type);
   row.append(el('b','',type+' · '+score+(driving?'/50':'')));
   const date=new Date(item.at),when=Number.isFinite(date.getTime())?date.toLocaleDateString(document.documentElement.lang||'en'):'—';
   row.append(el('p','muted',(item.pass===true?l.pass:item.pass===false?l.review:'—')+' · '+when));
   if(driving&&Number.isFinite(item.tc)&&Number.isFinite(item.pc))row.append(el('small','muted','学科 '+item.tc+'/30 · 実技 '+item.pc+'/20'));
   list.append(row);
  }
 }
 host.append(list.childElementCount?list:el('p','muted',l.empty));
}
function translate(d){const l=lang();d.querySelector('summary').textContent=l[d.dataset.ykDeviceExam];d.querySelector('[data-device-note]').textContent=l.note;d.querySelector('button').textContent=l.show;if(d.dataset.shown==='true')render(d)}
function attach(id,kind){
 const host=root.querySelector('#'+id+' > .yk7912-section-body');if(!host||host.querySelector('[data-yk-device-exam]'))return;
 const d=el('details','yk7912-subsection');d.dataset.ykDeviceExam=kind;
 const summary=el('summary'),note=el('p','muted'),button=el('button','btn'),records=el('div');
 note.dataset.deviceNote='';button.type='button';records.dataset.deviceRecords='';records.style.overflowWrap='anywhere';
 d.append(summary,note,button,records);translate(d);
 button.addEventListener('click',()=>{d.dataset.shown='true';render(d)});
 d.addEventListener('toggle',()=>{if(!d.open){delete d.dataset.shown;records.replaceChildren()}});
 host.append(d);
}
function mount(){if(document.body.dataset.dashboardView!=='personal')return;attach('yk7912Results','history');attach('yk7912Review','bookmarks')}
new MutationObserver(mount).observe(root,{childList:true,subtree:true});
// The existing translator writes lang on every DOM paint, even unchanged.
let lastLang=document.documentElement.lang;
new MutationObserver(()=>{
 const next=document.documentElement.lang;if(next===lastLang)return;lastLang=next;
 root.querySelectorAll('[data-yk-device-exam]').forEach(translate);
}).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
mount();
})();
