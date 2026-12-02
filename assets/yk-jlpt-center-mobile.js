/* Presentation only: no account, learning-state, exam or payment writes. */
(()=>{
 'use strict';
 const main=document.getElementById('jlpt-center');
 if(!main)return;
 const allowed=['N5','N4','N3','N2','N1'],key='yk_jlpt_hub_level_v782';
 const header=document.querySelector('.yk-jc-header');
 let level='N5',hasChosen=false,lang='my';
 try{const saved=localStorage.getItem(key);if(allowed.includes(saved)){level=saved;hasChosen=true;}const l=localStorage.getItem('yk_lang');if(['my','en','ja'].includes(l))lang=l;}catch{}
 const query=new URLSearchParams(location.search).get('level');
 if(allowed.includes(query)){level=query;hasChosen=true;}
 const levels=[...main.querySelectorAll('[data-jc-level]')];
 const links=[...main.querySelectorAll('[data-jc-section]')];
 const lesson=(section)=>'/study/jlpt-learning.html?level='+level+(section?'&section='+section:'');
 function paintLevel(){
  levels.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.jcLevel===level)));
  links.forEach(a=>{const s=a.dataset.jcSection;
   a.href=s==='mock'?'/exams/jlpt_n'+level[1]+'.html':s==='dictionary'?'/?jlpt_vocab='+level+'#driving-dictionary':s==='guide'?'/study/jlpt-n'+level[1]+'.html':lesson(s);
   const v=a.querySelector('[data-jc-current]');if(v)v.textContent=level;
  });
  main.querySelector('[data-jc-continue]').href=hasChosen?lesson(''):'/study/jlpt-learning.html';
 }
 function paintLanguage(value,save=false){
  if(!['my','en','ja'].includes(value))return;
  lang=value;
  document.documentElement.lang=lang;
  if(save)try{localStorage.setItem('yk_lang',lang)}catch{}
  const attr='data-jc-'+lang;
  main.querySelectorAll('['+attr+']').forEach(n=>{n.textContent=n.getAttribute(attr)});
  header?.querySelectorAll('[data-lang]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.lang===lang)));
 }
 levels.forEach(b=>b.addEventListener('click',()=>{level=b.dataset.jcLevel;hasChosen=true;try{localStorage.setItem(key,level)}catch{}paintLevel()}));
 header?.querySelectorAll('[data-lang]').forEach(b=>b.addEventListener('click',()=>paintLanguage(b.dataset.lang,true)));
 new MutationObserver(()=>{if(document.documentElement.lang!==lang)paintLanguage(document.documentElement.lang)}).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
 paintLanguage(lang);paintLevel();
})();
