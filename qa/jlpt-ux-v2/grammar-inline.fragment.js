
// V2 compact grammar rows. Existing stable lesson IDs and state API are authoritative.
const safe=fmt;
__READING_RENDERER__
let grammarOpen='',grammarSearch='',grammarExtra=null,grammarError=false,grammarLoading=null;
function grammarRow(item){
 const id=fmt(item.id),expanded=grammarOpen===item.id,number=(entries().grammar||[]).findIndex(x=>x.id===item.id)+1;
 const detailUrl='/study/jlpt-grammar-detail.html?level='+encodeURIComponent(level)+'&id='+encodeURIComponent(item.id);
 let panel='';
 if(expanded){
  const more=grammarExtra?.items?.[item.id];
  if(more){
   const examples=[{ja:item.example,my:item.exampleMy,en:more.originalEnglish,focus:more.originalFocus},...more.more];
   let furigana=['N5','N4','N3'].includes(level)?'on':'off';
   try{const v=localStorage.getItem('yk_jlpt_furigana_v7877_'+level);if(v==='on'||v==='off')furigana=v}catch{}
   panel='<div class="yk88-detail yk-jv2-grammar-panel" data-furigana="'+furigana+'"><section class="yk88-explanation"><div class="yk7877-detail-head"><h2>Grammar Pattern · 文型</h2><button type="button" class="yk7877-furigana" data-action="grammar-furigana" data-id="'+id+'" aria-pressed="'+(furigana==='on')+'">ふりがな '+furigana.toUpperCase()+'</button></div><p class="yk88-formation" lang="ja">'+fmt(more.formation)+'</p><p lang="ja" class="yk7877-explain-ja">'+fmt(more.explanationJa)+'</p><p lang="my">'+fmt(more.explanationMy)+'</p><p lang="en">'+fmt(more.explanationEn)+'</p><p class="yk88-note">💡 '+fmt(item.note)+'</p></section><section class="yk88-examples"><h2>例文 · Examples ('+examples.length+')</h2>'+examples.map((e,i)=>'<div class="yk88-example"><span class="yk88-example-count">例文 '+(i+1)+'</span><p lang="ja" class="yk88-ja">'+markSentenceWithRuby(e)+'</p><p lang="my" class="yk88-example-my">'+fmt(e.my)+'</p><p lang="en" class="yk88-example-en">'+fmt(e.en)+'</p></div>').join('')+'</section><div class="yk82-actions"><button type="button" class="yk82-action" data-action="complete" data-id="'+id+'" aria-pressed="'+S.isDone(item.id)+'">'+(S.isDone(item.id)?'✓ Learned':'✓ Mark learned')+'</button><a class="yk82-action" href="'+detailUrl+'">Open full lesson ↗</a></div></div>';
  }else panel='<div class="yk-jv2-grammar-panel" role="status">'+(grammarError?'ရှင်းလင်းချက် မဖွင့်နိုင်ပါ။ <button type="button" data-action="grammar-retry" data-id="'+id+'">Retry</button>':'Loading lesson…')+' <a href="'+detailUrl+'">Open full lesson ↗</a></div>';
 }
 return '<article class="yk82-lesson yk-jv2-grammar-row" data-grammar-search="'+fmt((item.title+' '+item.meaning).normalize('NFKC').toLowerCase())+'"><div class="yk-jv2-grammar-head"><span class="yk-jv2-number">'+number+'.</span><button type="button" class="yk-jv2-grammar-toggle" data-action="grammar-toggle" data-id="'+id+'" aria-expanded="'+expanded+'" aria-controls="yk-jv2-panel-'+id+'"><strong lang="ja">'+fmt(item.title)+'</strong><span lang="my">'+fmt(item.meaning)+'</span><span class="yk-jv2-chevron" aria-hidden="true">'+(expanded?'⌃':'⌄')+'</span></button><button type="button" class="yk-jv2-heart" data-action="bookmark" data-id="'+id+'" aria-pressed="'+S.isSaved(item.id)+'" aria-label="'+(S.isSaved(item.id)?'Remove bookmark':'Bookmark')+'">'+(S.isSaved(item.id)?'♥':'♡')+'</button></div><div id="yk-jv2-panel-'+id+'" '+(expanded?'':'hidden')+'>'+panel+'</div></article>';
}
function loadGrammarExtra(){
 if(grammarExtra||grammarLoading)return;
 grammarError=false;
 grammarLoading=fetch(__DETAIL_URL__).then(r=>{if(!r.ok)throw Error('Grammar detail HTTP '+r.status);return r.json()}).then(v=>{if(!v.items)throw Error('Missing grammar details');grammarExtra=v}).catch(()=>{grammarError=true}).finally(()=>{grammarLoading=null;if(grammarOpen&&(tab==='grammar'||tab==='saved'))drawLessons()});
}
function grammarFilter(){
 const q=grammarSearch.normalize('NFKC').toLowerCase().trim(),rows=[...$('yk82Content').querySelectorAll('[data-grammar-search]')];
 if(tab!=='grammar')return;
 let count=0;for(const row of rows){row.hidden=!row.dataset.grammarSearch.includes(q);if(!row.hidden)count++}
 const empty=$('ykJv2GrammarEmpty');if(empty)empty.hidden=count!==0;
}
function grammarToggle(id,action){
 if(!mapById().has(id))return;
 if(action==='grammar-furigana'){
  const root=$('yk-jv2-panel-'+id)?.querySelector('[data-furigana]');if(!root)return;
  const v=root.dataset.furigana==='on'?'off':'on';root.dataset.furigana=v;
  const b=root.querySelector('[data-action="grammar-furigana"]');b.textContent='ふりがな '+v.toUpperCase();b.setAttribute('aria-pressed',String(v==='on'));
  try{localStorage.setItem('yk_jlpt_furigana_v7877_'+level,v)}catch{}return;
 }
 grammarOpen=action==='grammar-retry'?id:grammarOpen===id?'':id;
 if(grammarOpen&&!grammarExtra){grammarError=false;loadGrammarExtra()}
 drawLessons();
 const control=$('yk82Content').querySelector('[data-action="grammar-toggle"][data-id="'+id+'"]');control?.focus({preventScroll:true});
}
$('yk82Content').addEventListener('input',e=>{if(e.target.id==='ykJv2GrammarSearch'){grammarSearch=e.target.value;grammarFilter()}});
