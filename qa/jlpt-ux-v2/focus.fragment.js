
// Phase 06: keep original exercise renderer and IDs; native links give
// individual lessons a stable URL and browser back/forward support.
const focusSections=['kanji','reading','listening'];
let focusId=params.get('item')||'';
const requestedReadingFilter=params.get('readingType')||'all';
readingFilter=requestedReadingFilter;
function focusItems(){
 const rows=(entries()[tab]||[]).map(x=>({...x,category:tab}));
 return tab==='reading'&&readingFilter!=='all'?rows.filter(x=>(x.readingType||'classic')===readingFilter):rows;
}
function focusUrl(id=''){
 const p=new URLSearchParams({level,section:tab});
 if(id)p.set('item',id);
 if(tab==='reading'&&readingFilter!=='all')p.set('readingType',readingFilter);
 return '/study/jlpt-learning.html?'+p.toString();
}
function resetFocus(){
 if((tab==='listening'||tab==='daily')&&'speechSynthesis' in window)try{speechSynthesis.cancel()}catch{}
 focusId='';
}
function drawFocusLessons(){
 const root=$('yk82Content');
 const all=(entries()[tab]||[]).map(x=>({...x,category:tab}));
 if(tab==='reading'&&readingFilter!=='all'&&readingFilter!=='classic'&&!(readingUpgrade?.levels?.[level]?.techniques||[]).some(t=>t.id===readingFilter))readingFilter='all';
 const selected=all.find(x=>x.id===focusId);
 const tools=$('yk822ReadingTools');
 if(tools)tools.hidden=tab!=='reading'||!!selected;
 if(selected){
  const back='<a class="yk82-action yk-jv2-focus-back" href="'+fmt(focusUrl())+'">← '+fmt(names[tab])+'</a>';
  root.innerHTML='<div class="yk-jv2-focus-detail">'+back+itemHtml(selected)+'</div>';
  if(tab==='listening'){
   const stop=document.createElement('button');
   stop.className='yk82-action';stop.type='button';stop.dataset.action='focus-stop';stop.dataset.id=selected.id;stop.textContent='■ Stop';
   root.querySelector('.yk82-lesson .yk82-actions')?.append(stop);
  }
  return;
 }
 if(focusId){focusId='';}
 const rows=focusItems();
 const count='<p class="yk82-sub yk-jv2-focus-count">'+fmt(names[tab])+' · '+rows.length+' lessons</p>';
 if(!rows.length){root.innerHTML=count+'<p class="yk82-empty">သင်ခန်းစာ မရှိသေးပါ။</p>';return}
 if(tab==='kanji'){
  root.innerHTML=count+'<div class="yk-jv2-kanji-grid">'+rows.map(x=>'<a class="yk-jv2-kanji-tile" href="'+fmt(focusUrl(x.id))+'" data-focus-id="'+fmt(x.id)+'"><strong lang="ja">'+fmt(x.character)+'</strong><span lang="ja">'+fmt(x.reading)+'</span><small lang="my">'+fmt(x.meaning)+'</small>'+(S.isDone(x.id)?'<span class="yk-jv2-focus-learned">✓ Learned</span>':'')+'</a>').join('')+'</div>';
 }else{
  root.innerHTML=count+'<div class="yk-jv2-exercise-list">'+rows.map((x,i)=>'<a class="yk-jv2-exercise-row" href="'+fmt(focusUrl(x.id))+'" data-focus-id="'+fmt(x.id)+'"><span class="yk-jv2-number">'+(i+1)+'.</span><div><strong lang="ja">'+fmt(x.title)+'</strong><small>'+fmt(tab==='reading'?'読解 · '+(x.readingType||'Original practice'):'聴解 · Japanese TTS')+(S.isDone(x.id)?' · ✓ Learned':'')+'</small></div><span aria-hidden="true">›</span></a>').join('')+'</div>';
 }
}
function stopFocusedSpeech(id){
 if('speechSynthesis' in window)try{speechSynthesis.cancel()}catch{}
 const status=$('yk82AudioStatus-'+id);if(status)status.textContent='Audio stopped';
}
