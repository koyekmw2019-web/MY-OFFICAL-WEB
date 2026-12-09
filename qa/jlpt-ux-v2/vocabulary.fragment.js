
// Dictionary favorites share existing browser-local keys. Original cloud
// JLPT learning progress and 60 legacy vocabulary IDs remain separate.
let vocabLegacy=false,vocabQuery='',vocabPage=0,vocabOpen='',vocabFavOnly=false;
const vocabCache=new Map(),vocabPending=new Map(),vocabErrors=new Set(),vocabPageSize=50;
const favKey='yekun_dictionary_favorites_v7';
function readVocabFav(){try{const a=JSON.parse(localStorage.getItem(favKey)||'[]');return new Set(Array.isArray(a)?a:[])}catch{return new Set()}}
function vocabKeys(t){return ['v783¦'+t.id,'v769¦'+t.id,t.id+'¦'+(t.mm||''),t.id+'¦'+(t._v783_original_mm||'')]}
function vocabIsFav(t,set=readVocabFav()){return vocabKeys(t).some(k=>set.has(k))}
function resetVocab(){vocabLegacy=false;vocabQuery='';vocabPage=0;vocabOpen='';vocabFavOnly=false}
function loadVocab(lv){
 if(vocabCache.has(lv)||vocabPending.has(lv))return;
 vocabErrors.delete(lv);
 const task=fetch('/assets/jlpt-dictionary-v2-'+lv+'.json?v=20261209p5').then(r=>{if(!r.ok)throw Error('Dictionary HTTP '+r.status);return r.json()}).then(d=>{
 if(d.level!==lv||!Array.isArray(d.words))throw Error('Invalid vocabulary data');
 vocabCache.set(lv,d.words);
 // Same public read-only override endpoint as the Dictionary. Static data
 // stays usable offline; no report, progress or dictionary writes to server.
 void fetch('/.netlify/functions/dictionary-overrides',{credentials:'same-origin'}).then(r=>r.ok?r.json():null).then(x=>{
  if(!Array.isArray(x?.overrides))return;
  const map=new Map(x.overrides.filter(a=>typeof a.mm==='string'&&a.mm.trim()).map(a=>[a.word_id,a.mm]));
  for(const t of d.words){if(map.has(t.id)){t._v783_original_mm=t._v783_original_mm||t.mm;t.mm=map.get(t.id);t.translation_review_status='admin_approved_override'}}
  if(tab==='vocabulary'&&level===lv&&!vocabLegacy)paintVocabRows();
 }).catch(()=>{});
 }).catch(()=>vocabErrors.add(lv)).finally(()=>{vocabPending.delete(lv);if(tab==='vocabulary'&&level===lv&&!vocabLegacy)drawDictionaryVocabulary()});
 vocabPending.set(lv,task);
}
function vocabRuby(t){
 if(!t.example_ruby)return fmt(t.example_ja||'');
 const text=String(t.example_ruby),rx=/\[([^\]:]+):([^\]]+)\]/g;let result='',last=0,m;
 while((m=rx.exec(text))){result+=fmt(text.slice(last,m.index))+'<ruby>'+fmt(m[1])+'<rt>'+fmt(m[2])+'</rt></ruby>';last=rx.lastIndex}
 return result+fmt(text.slice(last));
}
function vocabRow(t,i,favs){
 const id=fmt(t.id),open=vocabOpen===t.id,fav=vocabIsFav(t,favs);
 const reading=t.reading?'<small lang="ja">'+fmt(t.reading)+'</small>':'';
 const pending=t.translation_review_status==='admin_approved_override'?'Admin approved correction':/draft|unreviewed/.test(t.quality||'')||/review_required|draft/.test(t.translation_review_status||'')?'Translation draft · Review pending':'';
 const link='/?jlpt_vocab='+level+'&yk_dictionary_q='+encodeURIComponent(t.jp)+'#driving-dictionary';
 const detail=open?'<div class="yk-jv2-vocab-panel"><p><b>読み方</b> · '+fmt(t.reading||'Not available')+'</p><p><b>English</b> · '+fmt(t.en||'Not available in source')+'</p>'+(pending?'<p class="yk82-fineprint">'+fmt(pending)+'</p>':'')+(t.reading_warning?'<p class="yk82-fineprint">'+fmt(t.reading_warning)+'</p>':'')+'<h3>例文</h3>'+(t.example_ja?'<p lang="ja">'+vocabRuby(t)+'</p><p lang="my">'+fmt(t.example_my||'Myanmar translation not available')+'</p>':'<p class="yk82-sub">Dictionary Bank တွင် ဥပမာဝါကျ မရှိသေးပါ။</p>')+'<p class="yk82-fineprint">'+fmt((t.sources||[]).join(' · '))+'</p><a class="yk82-action" href="'+fmt(link)+'">Dictionary · Report / Pronunciation ↗</a></div>':'';
 return '<article class="yk82-lesson yk-jv2-grammar-row yk-jv2-vocab-row"><div class="yk-jv2-grammar-head"><span class="yk-jv2-number">'+(i+1)+'.</span><button type="button" class="yk-jv2-grammar-toggle" data-action="vocab-toggle" data-word="'+id+'" aria-expanded="'+open+'">'+reading+'<strong lang="ja">'+fmt(t.jp)+'</strong><span lang="my">'+fmt(t.mm||'Translation pending')+'</span><span class="yk-jv2-chevron" aria-hidden="true">'+(open?'⌃':'⌄')+'</span></button><button type="button" class="yk-jv2-heart" data-action="vocab-favorite" data-word="'+id+'" aria-pressed="'+fav+'" aria-label="'+(fav?'Remove Dictionary favorite':'Save Dictionary favorite')+'">'+(fav?'♥':'♡')+'</button></div>'+detail+'</article>';
}
function paintVocabRows(){
 const host=$('ykJv2VocabRows'),count=$('ykJv2VocabCount');if(!host||!count||!vocabCache.has(level))return;
 const set=readVocabFav(),q=vocabQuery.normalize('NFKC').trim().toLowerCase();
 const matches=vocabCache.get(level).filter(t=>(!vocabFavOnly||vocabIsFav(t,set))&&[t.jp,t.reading,t.mm,t.en].join(' ').normalize('NFKC').toLowerCase().includes(q));
 vocabPage=Math.min(vocabPage,Math.max(0,Math.ceil(matches.length/vocabPageSize)-1));
 const offset=vocabPage*vocabPageSize,items=matches.slice(offset,offset+vocabPageSize);
 count.textContent=matches.length?String(offset+1)+'–'+(offset+items.length)+' / '+matches.length+' words':'0 words';
 host.innerHTML=items.length?'<div class="yk82-list">'+items.map((t,i)=>vocabRow(t,offset+i,set)).join('')+'</div><div class="yk-jv2-vocab-pages"><button type="button" class="yk82-action" data-action="vocab-prev" '+(vocabPage===0?'disabled':'')+'>← Previous</button><button type="button" class="yk82-action" data-action="vocab-next" '+(offset+items.length>=matches.length?'disabled':'')+'>Next →</button></div>':'<p class="yk82-empty">စကားလုံး မတွေ့ပါ။</p>';
}
function drawDictionaryVocabulary(){
 const root=$('yk82Content');
 root.innerHTML='<div class="yk-jv2-vocab-tools"><p class="yk82-sub">Powered by Dictionary Bank · JLPT '+level+'</p><button type="button" class="yk82-action" data-action="vocab-legacy">Original lessons / Learning progress ↗</button>'+(level==='N2'?'<a class="yk82-action" href="/study/jlpt-n2-same-meaning.html">同じ意味 · Same Meaning ↗</a>':'')+'<label class="yk-jv2-search-label" for="ykJv2VocabSearch">語彙検索 · Vocabulary search</label><input type="search" id="ykJv2VocabSearch" placeholder="日本語・ひらがな・မြန်မာ・English" value="'+fmt(vocabQuery)+'"><button type="button" class="yk82-action" data-action="vocab-filter" aria-pressed="'+vocabFavOnly+'">♡ Dictionary Favorites</button><p class="yk82-fineprint">Favorites: this browser · Dictionary Bank နှင့် တူညီသော မှတ်တမ်း။</p><p id="ykJv2VocabCount" class="yk82-sub" aria-live="polite"></p></div><div id="ykJv2VocabRows" class="yk-jv2-vocab-rows"></div>';
 if(vocabCache.has(level)){paintVocabRows();return}
 $('ykJv2VocabRows').innerHTML=vocabErrors.has(level)?'<p role="status">Dictionary Bank မဖွင့်နိုင်ပါ။ <button type="button" data-action="vocab-retry">Retry</button></p>':'<p role="status">Loading Dictionary Bank…</p>';
 if(!vocabErrors.has(level))loadVocab(level);
}
function vocabAction(action,b){
 if(tab!=='vocabulary')return;
 if(action==='vocab-legacy'){vocabLegacy=true;drawLessons();return}
 if(action==='vocab-bank'){resetVocab();drawLessons();return}
 if(action==='vocab-retry'){vocabErrors.delete(level);drawDictionaryVocabulary();return}
 if(action==='vocab-filter'){vocabFavOnly=!vocabFavOnly;vocabPage=0;vocabOpen='';b.setAttribute('aria-pressed',String(vocabFavOnly));paintVocabRows();return}
 if(action==='vocab-prev'||action==='vocab-next'){vocabPage=Math.max(0,vocabPage+(action==='vocab-prev'?-1:1));vocabOpen='';paintVocabRows();$('ykJv2VocabCount')?.scrollIntoView({block:'start',behavior:'instant'});return}
 const t=vocabCache.get(level)?.find(t=>t.id===b.dataset.word);if(!t)return;
 if(action==='vocab-toggle')vocabOpen=vocabOpen===t.id?'':t.id;
 if(action==='vocab-favorite'){const set=readVocabFav();if(vocabIsFav(t,set))vocabKeys(t).forEach(k=>set.delete(k));else set.add(vocabKeys(t)[0]);try{localStorage.setItem(favKey,JSON.stringify([...set]))}catch{}}
 paintVocabRows();
 // Avoid a selector built from unsanitized dictionary strings.
 [...$('ykJv2VocabRows').querySelectorAll('button[data-word]')].find(x=>x.dataset.word===t.id&&x.dataset.action===action)?.focus({preventScroll:true});
}
$('yk82Content').addEventListener('input',e=>{if(e.target.id==='ykJv2VocabSearch'){vocabQuery=e.target.value;vocabPage=0;vocabOpen='';paintVocabRows()}});
