/* Presentation-only start/resume status; the existing exam-access POST and
 * start handlers remain the sole authority for creating/resuming attempts. */
(()=>{
'use strict';
const $=(s,root=document)=>root.querySelector(s);
const root=$('body.yk-exam-start-ui');
if(!root||(!root.classList.contains('yk872-single-exam')&&!$('#examIntro')))return;
const names={truck:'Truck',taxi:'Taxi',bus:'Bus',maintenance:'自動車整備',car:'普通自動車',motorcycle:'二輪',moped:'原付',ordinary_second:'普通第二種免許',jlpt_n1:'JLPT N1',jlpt_n2:'JLPT N2',jlpt_n3:'JLPT N3',jlpt_n4:'JLPT N4',jlpt_n5:'JLPT N5'};
const label=(my,en,ja)=>({my,en,ja}[document.documentElement.lang]||my);
const minutes={truck:80,taxi:80,bus:80,maintenance:80,car:50,motorcycle:50,moped:30,ordinary_second:50,jlpt_n1:165,jlpt_n2:155,jlpt_n3:140,jlpt_n4:115,jlpt_n5:90};
const passes={jlpt_n1:100,jlpt_n2:90,jlpt_n3:95,jlpt_n4:90,jlpt_n5:80};
const path=type=>type==='ordinary_second'?'/mock-second-license.html':'/exams/'+type+'.html';
const entries=[];
function metrics(type){
 if(type.startsWith('jlpt_'))return [['100',label('မေးခွန်း','Questions','問題数')],[minutes[type],label('မိနစ်','Minutes','分')],[passes[type]+'/180',label('အောင်မှတ် (ရည်မှန်း)','Pass target','合格目安')]];
 if(type==='maintenance')return [['30 + 3',label('သီအိုရီ / Task','Theory / Tasks','学科 / 課題')],['60 + 20',label('မိနစ်','Minutes','分')],['65% / 60%',label('သီအိုရီ / လက်တွေ့','Theory / Practical','学科 / 実技')]];
 const transport=['truck','taxi','bus'].includes(type);
 const count=transport?50:type==='moped'?48:95;
 const pass=transport?'60%':type==='moped'?'45':type==='ordinary_second'?'90/100':'90';
 return [[count,label('မေးခွန်း','Questions','問題数')],[minutes[type],label('မိနစ်','Minutes','分')],[pass,transport?label('အပိုင်းတိုင်း','Each section','各セクション'):label('အောင်မှတ်','Pass mark','合格点')]];
}
function node(tag,cls){
 const el=document.createElement(tag);el.className=cls;return el;
}
function insertEntry(card,button,type){
 if(!Object.hasOwn(names,type))return;
 card.classList.add('yk-start-card');
 const metric=node('div','yk-start-metrics');
 const anchor=card.id==='examIntro'?$('.intro-top',card):$('.exam-rule-badge, .jlpt-card-metrics-v754',card);
 if(!anchor)return;
 if(card.id==='examIntro'){
   anchor.after(metric);
   const rule=metric.nextElementSibling;if(rule?.tagName==='P'&&rule.textContent.includes('95問'))rule.hidden=true;
 }else anchor.before(metric);
 const resume=node('p','yk-start-resume-info');resume.hidden=true;resume.setAttribute('aria-live','polite');
 button.before(resume);
 const notice=node('div','yk-start-notice');notice.hidden=true;notice.setAttribute('role','status');
 if(card.id==='examIntro')$('.intro-frame',card).after(notice);
 else card.after(notice);
 entries.push({type,card,button,metric,notice,resume});
}
for(const card of document.querySelectorAll('#online-mock-exam article.exam-category')){
 const button=$('.exam-launch-v728',card);
 if(button)insertEntry(card,button,button.dataset.examV728||(card.id==='yk-second-type-qa-card'?'ordinary_second':''));
}
const intro=$('#examIntro');
if(intro&&$('#startSecond'))insertEntry(intro,$('#startSecond'),'ordinary_second');
/* Measure the usable phone viewport instead of stacking document, nav
 * spacer and content padding. Lock only the intro; never lock a live exam.
 * Shared by all 13 dedicated routes including ordinary-second. */
function installStartScroll(){
 const port=root.classList.contains('yk872-single-exam')?root.querySelector(':scope > .wrap'):$('main.site-main');
 const nav=$('#yk-mobile-nav'),header=$('.top');
 if(!port||!nav)return;
 const media=window.matchMedia('(max-width:720px)');
 let raf=0;
 const release=()=>{
  if(root.classList.contains('yk-start-scroll-active'))root.classList.remove('yk-start-scroll-active');
  port.style.removeProperty('--yk-start-scroll-height');
 };
 const measure=()=>{
  raf=0;
  const blocked=root.classList.contains('menu-open')||root.classList.contains('yk872-running')||
   !!$('#examPanel.active,#examView.open,dialog[open],.exam-v728-overlay.open')||
   (intro&&intro.hidden)||nav.hidden||getComputedStyle(nav).display==='none';
  if(!media.matches||blocked||nav.getBoundingClientRect().height<20){release();return;}
  if(!root.classList.contains('yk-start-scroll-active'))root.classList.add('yk-start-scroll-active');
  const usable=Math.floor(nav.getBoundingClientRect().top-port.getBoundingClientRect().top-2);
  if(usable<120){release();return;}
  const next=usable+'px';
  if(port.style.getPropertyValue('--yk-start-scroll-height')!==next)port.style.setProperty('--yk-start-scroll-height',next);
 };
 const schedule=()=>{if(!raf)raf=requestAnimationFrame(measure);};
 if(media.addEventListener)media.addEventListener('change',schedule);else media.addListener?.(schedule);
 for(const event of ['resize','orientationchange','pageshow'])window.addEventListener(event,schedule,{passive:true});
 window.visualViewport?.addEventListener('resize',schedule,{passive:true});
 const resize=typeof ResizeObserver==='function'?new ResizeObserver(schedule):null;resize?.observe(nav);if(header)resize?.observe(header);
 const observer=new MutationObserver(records=>{
  if(records.some(({target})=>target===root||target===nav||target===intro||target.matches?.('#examPanel,#examView,dialog,.exam-v728-overlay')))schedule();
 });
 observer.observe(root,{subtree:true,attributes:true,attributeFilter:['class','open','hidden']});
 document.fonts?.ready?.then(schedule).catch(()=>{});
 schedule();
}
installStartScroll();
const access=$('#online-mock-exam .yk-approved-access');
const furi=$('#furiganaToggleV7');
if(furi){
 const sync=()=>{furi.setAttribute('role','switch');furi.setAttribute('aria-checked',String(furi.classList.contains('active')));};
 new MutationObserver(sync).observe(furi,{attributes:true,attributeFilter:['class']});sync();
}
let seq=0,controller=null,active=null,known=false,actualConflict=null,expiryTimer;
function renderMetrics(entry){
 entry.metric.replaceChildren(...metrics(entry.type).map(([value,description])=>{
  const cell=document.createElement('div'),b=document.createElement('b'),s=document.createElement('span');
  b.textContent=value;s.textContent=description;cell.append(b,s);return cell;
 }));
}
function savedProgress(cp){
 const snap=cp?.snapshot;if(!snap)return '';
 if(snap.engine==='jlpt'){
  const total=snap.type==='jlpt_n1'||snap.type==='jlpt_n2'?2:3;
  if(!Number.isInteger(cp.phase)||cp.phase<0||cp.phase>=total)return '';
  return label('ပြီးသောအပိုင်း ','Completed sections ','終了セクション ')+cp.phase+'/'+total;
 }
 const a=snap.answers;
 if(!Array.isArray(a)||!a.length)return '';
 const count=a.filter(v=>v!==null&&v!==undefined&&v!==''&&(!Array.isArray(v)||v.length>0&&v.every(x=>x!==null&&x!==undefined&&x!==''))).length;
 return label('သိမ်းထားသော အဖြေ ','Saved answers ','保存済み回答 ')+count+'/'+a.length;
}
function paint(entry,metric=false){
 if(metric)renderMetrics(entry);
 const {button,type,notice,resume}=entry;
 const same=active?.type===type;
 const other=(actualConflict?.requested===type?actualConflict.type:active?.type);
 const showOther=!!other&&other!==type;
 // If status is unavailable, never claim no saved attempt.
 const title=same?label('စာမေးပွဲ ဆက်ဖြေရန်','Continue exam','試験を再開'):
   known?label('စာမေးပွဲ စတင်ရန်','Start exam','試験を開始'):
   label('စာမေးပွဲ စတင် / ဆက်ဖြေရန်','Start / Resume exam','試験を開始・再開');
 if(!button.disabled){
  if(button.textContent!==title)button.textContent=title;
  const accessible=names[type]+' — '+title;
  if(button.getAttribute('aria-label')!==accessible)button.setAttribute('aria-label',accessible);
  if(button.dataset.ykResume!==String(same))button.dataset.ykResume=String(same);
 }
 const progress=same?savedProgress(active.cp):'';
 resume.hidden=!same;
 const desc=same?[label('သိမ်းထားသော စာမေးပွဲ','Saved exam','保存済みの試験'),progress].filter(Boolean).join(' · '):'';
 if(resume.textContent!==desc)resume.textContent=desc;
 notice.hidden=!showOther;
 if(showOther){
  const key=other+':'+document.documentElement.lang;
  if(notice.dataset.noticeKey!==key){
   notice.dataset.noticeKey=key;
   const title=document.createElement('strong'),text=document.createElement('p'),link=document.createElement('a');
   title.textContent=label('⚠ မပြီးသေးသော စာမေးပွဲ','⚠ Unfinished exam','⚠ 未完了の試験');
   text.textContent=label('အခြားစာမေးပွဲ '+names[other]+' ကို အရင်ဆက်ဖြေပါ။','Please resume '+names[other]+' first.','先に '+names[other]+' を再開してください。');
   text.style.margin='4px 0';link.href=path(other);link.textContent=label('စာမေးပွဲသို့','Open saved exam','保存済み試験へ');
   notice.replaceChildren(title,text,link);
  }
 }else{notice.replaceChildren();delete notice.dataset.noticeKey;}
}
function draw(metric=false){for(const entry of entries)paint(entry,metric);}
function reset(){
 seq++;controller?.abort();clearTimeout(expiryTimer);active=null;known=false;actualConflict=null;draw();
}
async function get(name,signal){
 const res=await fetch('/.netlify/functions/'+name,{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'},signal});
 if(!res.ok)throw Error('Read-only status unavailable: '+res.status);
 return res.json();
}
async function refresh(){
 reset();
 if(!entries.length)return;
 if(access){
  const state=access.dataset.ykAccessState;
  if(state==='guest'){known=true;draw();return;}
  if(!state||state==='loading'||state==='error')return;
 }
 const current=seq;controller=new AbortController();
 const requestController=controller;
 const signal=requestController.signal,watchdog=setTimeout(()=>requestController.abort(),10000);
 try{
  const data=await get('exam-my-activity',signal);
  if(current!==seq||!Array.isArray(data?.attempts))return;
  const candidates=data.attempts.filter(x=>x?.status==='started'&&Object.hasOwn(names,x.exam_type)&&Number.isSafeInteger(Number(x.id))&&Number(x.id)>0);
  // Same priority as exam-access: checkpoint first, otherwise unfinished free.
  const checked=await Promise.all(candidates.map(async row=>{
   try{
    const cp=await get('exam-checkpoint?attemptId='+encodeURIComponent(row.id),signal);
    const deadline=Date.parse(cp?.endsAt||'');
    if(cp?.ok!==true||cp.type!==row.exam_type||Number(cp.attemptId)!==Number(row.id)||!Number.isFinite(deadline))throw Error('Invalid checkpoint');
    if(deadline+60000<=Date.now()||(!cp.savedAt&&row.access_mode!=='free'))return null;
    return {type:row.exam_type,cp,deadline,saved:!!cp.savedAt};
   }catch{return undefined;}
  }));
  if(current!==seq)return;
  // No guessed progress/status if any required checkpoint lookup failed.
  if(checked.includes(undefined))return;
  active=checked.filter(Boolean).sort((a,b)=>Number(b.saved)-Number(a.saved))[0]||null;
  known=true;draw();
  if(active)expiryTimer=setTimeout(refresh,Math.max(0,Math.min(2147483647,active.deadline-Date.now()+60100)));
 }catch{/* Guest or offline: original Start / Resume remains usable. */ }
 finally{clearTimeout(watchdog);}
}
/* The page stays mounted when an exam is saved and closed. Re-read the
 * server's checkpoint when the intro becomes visible again, including a
 * bounded follow-up for a final autosave which is still in flight. This
 * deliberately does not flush, write, or infer saved answers locally. */
const panel=$('#examPanel');
const live=()=>intro?intro.hidden===true:!!panel?.classList.contains('active');
let wasLive=live(),returnTimers=[];
function checkReturn(){
 const running=live();
 if(running===wasLive)return;
 wasLive=running;
 returnTimers.forEach(clearTimeout);returnTimers=[];
 if(running)return;
 refresh();
 returnTimers=[setTimeout(()=>{if(!live()&&!actualConflict)refresh();},900),
   setTimeout(()=>{if(!live()&&!active&&!actualConflict)refresh();},2500)];
}
const returnTarget=intro||panel;
if(returnTarget)new MutationObserver(checkReturn).observe(returnTarget,{attributes:true,attributeFilter:[intro?'hidden':'class']});
if(access)new MutationObserver(refresh).observe(access,{attributes:true,attributeFilter:['data-yk-access-state']});
new MutationObserver(()=>draw(true)).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
// Ordinary-second's existing language and finally handlers can rewrite its label.
if(intro&&$('#startSecond'))new MutationObserver(()=>{
 const entry=entries.find(x=>x.card===intro);if(entry&&!intro.hidden)paint(entry);
}).observe($('#startSecond'),{childList:true,characterData:true,subtree:true,attributes:true,attributeFilter:['disabled']});
// Existing 409 response can give a more reliable signal than a read-only lookup.
document.addEventListener('yk-exam-resume-other',e=>{
 const {requested,type}=e.detail||{};
 if(!Object.hasOwn(names,requested)||!Object.hasOwn(names,type)||requested===type)return;
 reset();actualConflict={requested,type};draw();e.preventDefault();
});
window.addEventListener('pageshow',refresh);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refresh();});
draw(true);refresh();
})();
