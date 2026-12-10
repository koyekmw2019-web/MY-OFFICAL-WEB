/* Phase 02/03: preserve explicit level deep links and contextual Back. */
(()=>{'use strict';
 const params=new URLSearchParams(location.search),level=params.get('level');
 if(document.body.classList.contains('yk-jv2-landing')&&/^N[1-5]$/.test(level||'')){
  const daily=document.getElementById('yk821StartDaily'),explore=document.querySelector('.yk821-hero-actions .yk821-button-secondary');
  if(daily)daily.href='/study/jlpt-learning.html?level='+level+'&section=daily';
  if(explore)explore.href='/study/jlpt-explore.html?level='+level;
 }
 if(document.body.classList.contains('yk-jv2-lessons')){
  const back=document.querySelector('.yk-jc-lesson-back');
  const sync=()=>{const l=new URLSearchParams(location.search).get('level');if(back&&/^N[1-5]$/.test(l||''))back.href='/study/jlpt-explore.html?level='+l};
  sync();document.getElementById('yk82Levels')?.addEventListener('click',()=>queueMicrotask(sync));
  const title=document.getElementById('yk82Title');if(title)new MutationObserver(sync).observe(title,{childList:true,subtree:true});
 }
})();
