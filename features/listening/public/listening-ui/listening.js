import {catalog,totals,accessStates,isAvailable,dataKey,categorySummary} from './catalog.js?v=fix-admin-cover-fullscreen-1';
const icons={
 home:'<path d="m3 10 9-7 9 7v10H15v-7H9v7H3z"/>',
 study:'<path d="M12 5v16M3 4c3-1 6-1 9 1 3-2 6-2 9-1v15c-3-1-6-1-9 2-3-2-6-2-9-1z"/>',
 exam:'<path d="M12 20h9M16.4 3.6a2.1 2.1 0 0 1 3 3L7.4 18.6l-4 1 1-4Z"/>',
 video:'<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m10 9 5 3-5 3z"/>',
 account:'<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',
 jlpt:'<path d="M5 3h14v18l-7-4-7 4z"/>',
 grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
 headphones:'<path d="M3 14v-3a9 9 0 0 1 18 0v3M3 13h3a2 2 0 0 1 2 2v5H6a3 3 0 0 1-3-3zM21 13h-3a2 2 0 0 0-2 2v5h2a3 3 0 0 0 3-3z"/>',
 menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
 moon:'<path d="M20.8 14.3A9 9 0 0 1 9.7 3.2a9 9 0 1 0 11.1 11.1Z"/>',
 search:'<circle cx="11" cy="11" r="7"/><path d="m16 16 5 5"/>',
 gear:'<circle cx="12" cy="12" r="3"/><path d="m12 2 2 3 4 0 1 4 3 3-3 3-1 4-4 0-2 3-2-3-4 0-1-4-3-3 3-3 1-4 4 0z"/>',
 close:'<path d="m6 6 12 12M6 18 18 6"/>',back:'<path d="m14 5-7 7 7 7"/>',right:'<path d="m9 5 7 7-7 7"/>',
 play:'<path d="m9 5 12 7-12 7z" fill="currentColor" stroke="none"/>',
 lock:'<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
 check:'<path d="m5 12 4 4L19 6"/>',truck:'<rect x="2" y="4" width="13" height="13" rx="2"/><path d="M15 8h3l4 4v5h-7"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>',
 taxi:'<path d="m5 7 2-4h10l2 4 2 4v7H3v-7zM3 11h18M7 15h2m6 0h2M6 18v3m12-3v3"/>',
 bus:'<rect x="4" y="3" width="16" height="16" rx="3"/><path d="M4 11h16M8 15h1m6 0h1M7 19v2m10-2v2"/>'
};
const icon=(name,cls='')=>`<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${icons[name]}</svg>`;
const $=id=>document.getElementById(id);
const root=$('listening-main');
const ENDPOINT='/.netlify/functions/listening-access';
const route='/study/listening-center.html';
const loginRoute=()=>'/login.html?return='+encodeURIComponent(location.pathname+location.search);
const navRoutes=[['home','Home','/#home'],['study','Study','/#study-hub'],['exam','Exam','/mock-exams.html'],['video','Video','/video-class.html'],['account','Account','/dashboard.html']];
const modeInfo={
 guest:['Login Required','အကောင့်ဝင်ပြီးမှ ကြည့်ရှုနိုင်ပါသည်။','LOGIN REQUIRED'],
 free:['Free Access','အခမဲ့ ဗီဒီယို ၂ ပုဒ် ကြည့်နိုင်ပါသည်။','FREE'],
 admin:['Admin Access','ဗီဒီယို ၃၅ ပုဒ်လုံး ကြည့်နိုင်ပါသည်။','ADMIN'],
 paid:['Member Access','အဖွဲ့ဝင်သက်တမ်းအတွင်း ၃၅ ပုဒ်လုံး ကြည့်နိုင်ပါသည်။','MEMBER'],
 expired:['Access Expired','သက်တမ်းကုန်ဆုံးသဖြင့် အခမဲ့ ၂ ပုဒ်သာ ကြည့်နိုင်ပါသည်။','EXPIRED']
};
let mode='guest',filter='ALL',done=new Set(),selected=null,listY=0,timer;
let statusLoading=true,statusFailed=false,allowed=new Set(),epoch=0,playEpoch=0,expiryTimer=null,playerFrame=null,playing=false,playLoading=false;
const availableFor=(c,i)=>allowed.has(c+'-'+(i+1));
const covers=new Map(),coverPending=new Map();
let coverObserver=null;
function coverMarkup(c,i){return '<img class="lc-cover" data-cover="'+c+':'+(i+1)+'" alt="" decoding="async" hidden>'}
function clearCovers(){for(const u of covers.values())URL.revokeObjectURL(u);covers.clear();coverPending.clear()}
async function loadCover(img){
 const key=img.dataset.cover;
 if(!img.isConnected||mode==='guest'||statusLoading||statusFailed)return;
 const [category,n]=key.split(':');
 if(!covers.has(key)&&!coverPending.has(key)){
  const stamp=epoch;
  const promise=(async()=>{
   try{
    const r=await fetch(ENDPOINT,{method:'POST',cache:'no-store',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({action:'cover',category,video:Number(n)})});
    if(!r.ok||!/^image\/jpeg(?:;|$)/i.test(r.headers.get('content-type')||''))return;
    const blob=await r.blob();if(blob.size>262144||epoch!==stamp||mode==='guest')return;
    covers.set(key,URL.createObjectURL(blob));
   }catch{}finally{if(coverPending.get(key)===promise)coverPending.delete(key)}
  })();
  coverPending.set(key,promise);
 }
 if(coverPending.has(key))await coverPending.get(key);
 if(img.isConnected&&covers.has(key)&&mode!=='guest'){img.src=covers.get(key);img.hidden=false}
}
function mountCovers(){
 coverObserver?.disconnect();
 const images=root.querySelectorAll('[data-cover]');
 if(mode==='guest'||statusLoading||statusFailed)return;
 if('IntersectionObserver' in window){
  // Observe the visible card/player, not the display:none image waiting for bytes.
  const targets=new Map();
  for(const img of images){const target=img.parentElement;if(target)targets.set(target,img)}
  const observer=new IntersectionObserver(entries=>{
   for(const e of entries)if(e.isIntersecting){
    observer.unobserve(e.target);
    const img=targets.get(e.target);if(img)loadCover(img);
   }
  },{rootMargin:'80px'});
  coverObserver=observer;
  targets.forEach((img,target)=>observer.observe(target));
 }
 else images.forEach(loadCover);
}
function closeExpandedPlayer(){
 const player=root.querySelector('.lc-player');
 player?.classList.remove('lc-expanded');
 if(player&&document.fullscreenElement===player&&document.exitFullscreen)document.exitFullscreen().catch(()=>{});
}
async function toggleFullscreen(){
 const player=root.querySelector('.lc-player');if(!player||!playing)return;
 if(document.fullscreenElement===player||player.classList.contains('lc-expanded')){closeExpandedPlayer();return}
 if(player.requestFullscreen){try{await player.requestFullscreen();return}catch{}}
 // Browser fallback: fill the viewport without opening a new URL or exposing a token.
 player.classList.add('lc-expanded');
}
const linkTo=p=>p;
const toast=(message)=>{const node=$('listening-toast');node.textContent=message;node.hidden=false;clearTimeout(timer);timer=setTimeout(()=>node.hidden=true,3200)};
function shell(){
 $('preview-header').innerHTML=`<div class="yk-unified-header-inner inner"><a class="yk-unified-brand brand" href="${linkTo('/#home')}" aria-label="STUDYING WITH YE KUN (YKOC) Home"><span class="yk-unified-mark" aria-hidden="true"><img src="/listening-ui/yk-logo.svg" alt="" width="40" height="40"></span><span class="yk-unified-wordmark" aria-hidden="true" translate="no">𝐘𝐊𝐎𝐂</span></a><div class="header-actions"><div class="yk-ui-lang-picker"><button class="yk-ui-lang-trigger" data-note="မြန်မာဘာသာ · UI နမူနာ" aria-label="Choose language"><span class="yk-ui-lang-value">မြန်မာ</span><span aria-hidden="true">⌄</span></button></div><button class="yk-ui-theme-toggle" data-note="Dark-only Listening UI နမူနာ" aria-label="Switch to light theme" title="Light theme">${icon('moon')}</button><button type="button" id="ykDrawerOpen" aria-controls="siteMenu" aria-expanded="false" aria-label="Menu" title="Menu">${icon('menu')}<span>Menu</span></button></div></div>`;
 $('yk-mobile-nav').innerHTML=navRoutes.map(([ic,name,p])=>`<a data-tab="${ic}" href="${linkTo(p)}" ${ic==='study'?'aria-current="page"':''}>${icon(ic)}<span>${name}</span></a>`).join('');
 const shortcuts=[
 ['exam','စာမေးပွဲ','အစမ်းစာမေးပွဲ','စာမေးပွဲ လေ့ကျင့်ရန်','/mock-exams.html'],
 ['video','ဗီဒီယို','ဗီဒီယိုသင်ခန်းစာ','TRUCK · TAXI · BUS','/video-class.html'],
 ['jlpt','ဂျပန်စာ','JLPT လေ့ကျင့်ရန်','JLPT N5–N1','/study/jlpt-center.html'],
 ['study','အဘိဓာန်','အဘိဓာန်','ဂျပန် · မြန်မာ အဘိဓာန်','/#driving-dictionary'],
 ['study','သင်ခန်းစာများ','လေ့လာရေး Hub','သင်ခန်းစာများ','/#study-hub'],
 ['headphones','နားထောင်ရန်','Listening Practice','35 Videos · 70 Questions',route]
 ];
 $('siteMenu').innerHTML=`<div class="site-menu-head ykoc-drawer-head"><div><div class="menu-kicker">STUDYING WITH YE KUN</div><div class="menu-title">MENUS</div></div><button class="menu-close" id="menuClose" aria-label="မီနူးပိတ်ရန်" type="button">${icon('close')}</button></div><div class="ykoc-drawer-content" id="ykoc-more"><div class="more-content"><header class="more-top"><div class="top-actions"><button class="circle" id="moreSearchToggle" aria-label="မီနူးရှာရန်" aria-expanded="false">${icon('search')}</button><button class="circle" id="moreSettingsButton" aria-label="ဆက်တင်များ">${icon('gear')}</button></div></header><div class="search-panel" id="moreSearchPanel"><input id="moreSearchInput" class="search-input" placeholder="မီနူးရှာရန်" aria-label="မီနူးရှာရန်"></div><div id="listening-menu-account"></div><div class="eyebrow">အမြန်သွားရန်</div><nav aria-label="Shortcuts" class="shortcuts">${shortcuts.map(([ic,small,title,meta,path])=>`<a class="shortcut" data-menu-search="${title} ${small} ${meta}" ${path===route?'data-listening-tile':''} href="${path===route?route:linkTo(path)}"><span class="symbol">${icon(ic)}</span><span class="ja">${small}</span><b>${title}</b><small>${meta}</small></a>`).join('')}</nav><details class="yk-other-resources"><summary>အခြား လေ့လာရေးလင့်ခ်များ</summary><a class="shortcut" href="${linkTo('/#portal')}" data-menu-search="YE KUN Portal"><b>YE KUN Portal</b></a><a class="shortcut" href="${linkTo('/#study-resources')}" data-menu-search="Study Resources"><b>Study Resources</b></a></details><div class="eyebrow">အကောင့်</div><section class="card rows" aria-label="Account"><a class="item" href="${linkTo('/dashboard.html?view=personal#yk7912Results')}"><span class="ico">${icon('account')}</span><span class="copy"><b>စာမေးပွဲရလဒ်များ</b><small>Dashboard မှာ ရလဒ်များ ကြည့်ရန်</small></span><span class="tail">›</span></a><a class="item" href="${linkTo('/mock-exams.html#examPlansV728')}"><span class="ico">${icon('lock')}</span><span class="copy"><b>သင်တန်းအစီအစဉ်နှင့် ငွေပေးချေမှု</b><small>သက်ဆိုင်ရာ Plan များ ကြည့်ရန်</small></span><span class="tail">›</span></a><a class="item" href="${linkTo('/mock-exams.html#examStudentVerifyV728')}"><span class="ico">${icon('check')}</span><span class="copy"><b>သင်တန်းသားအတည်ပြုခြင်း</b><small>လက်ရှိ Student Verification</small></span><span class="tail">›</span></a></section><div id="menu-settings" class="eyebrow">ဆက်တင်များ</div><section class="card rows"><button class="item" data-note="မြန်မာဘာသာ · UI နမူနာ"><span class="copy"><b>ဘာသာစကား</b><small>မြန်မာ</small></span><span class="tail">›</span></button><button class="item" data-note="Dark-only Listening UI နမူနာ"><span class="copy"><b>အမှောင်ပုံစံ</b><small>Dark Mode</small></span><span class="tail">ON</span></button></section><div class="eyebrow" data-drawer-label="follow">FOLLOW</div><section aria-label="Social media" class="card social-card"><div class="social-header"><b data-yk-menu-i18n="followYe">Follow YE<br/>KUN</b><div class="social-btns"><a aria-label="Facebook" class="social-icon" href="https://www.facebook.com/share/1G6b9f7LYw/" rel="noopener noreferrer" target="_blank">f</a><a aria-label="Instagram" class="social-icon" href="https://www.instagram.com/yekun.26?igsi=NnNzNzUyMmk4MDhk" rel="noopener noreferrer" target="_blank">IG</a><a aria-label="TikTok" class="social-icon" href="https://www.tiktok.com/@yekun__26?_r=1&amp;_t=ZS-99TBrzRNEqj" rel="noopener noreferrer" target="_blank">♪</a><a aria-label="YouTube" class="social-icon" href="https://youtube.com/@studyingwithyekun" rel="noopener noreferrer" target="_blank">▶</a></div></div><div class="social-pages"><a class="social-row" href="https://www.facebook.com/share/1EFVvbZW5e/" rel="noopener noreferrer" target="_blank"><span class="social-mark"><img alt="STUDYING WITH YE KUN" src="/assets/studying-with-ye-kun-logo.png"/></span><span class="link-copy"><b>STUDYING WITH YE KUN</b><small data-yk-menu-i18n="facebookPage">Facebook Page</small></span><span class="tail">↗</span></a><a class="social-row" href="https://www.facebook.com/share/1Cd6h1tnE3/" rel="noopener noreferrer" target="_blank"><span class="social-mark"><img alt="MRYE, THE MEN&#39;S STYLE" src="/assets/mrye-menu-logo.webp" width="36" height="36"/></span><span class="link-copy"><b>MRYE, THE MEN'S STYLE</b><small data-yk-menu-i18n="facebookPage">Facebook Page</small></span><span class="tail">↗</span></a><a class="social-row" href="https://youtube.com/@mryethemenstyle" rel="noopener noreferrer" target="_blank"><span class="social-mark"><img alt="MRYE, THE MEN&#39;S STYLE" src="/assets/mrye-menu-logo.webp" width="36" height="36"/></span><span class="link-copy"><b>MRYE, THE MEN&#39;S STYLE</b><small>YouTube · @mryethemenstyle</small></span><span class="tail">↗</span></a></div></section><div class="footer">STUDYING WITH YE KUN @YKOC</div><a class="underlink yk-menu-privacy" href="/privacy.html" lang="en">Privacy Policy</a></div></div>`;
 menuAccount();
}
function menuAccount(){
 const node=$('listening-menu-account');if(!node)return;
 node.innerHTML=mode==='guest'?
 `<section class="card welcome"><div class="brandline"><img class="yk-logo-icon" src="/listening-ui/yk-logo.svg" alt="YK logo"><span>STUDYING WITH YE KUN</span></div><h2>YKOC မှ ကြိုဆိုပါတယ်</h2><p>စာမေးပွဲဖြေပြီး လေ့လာမှုမှတ်တမ်း သိမ်းဆည်းရန် အကောင့်ဝင်ပါ။</p><div class="actions"><button class="pill" data-account-action>အကောင့်ဝင်ရန်</button><button class="underlink" data-account-action>အကောင့်ဖွင့်ရန်</button></div></section><section class="card free-card"><div><strong>အခမဲ့ အစမ်းစာမေးပွဲ စမ်းကြည့်ရန်</strong><span>လက်ရှိ Exam Access စည်းကမ်းအတိုင်းဖြစ်ပါသည်။</span></div><a class="small-button" href="${linkTo('/mock-exams.html')}">စတင်ရန်</a></section>`:
 `<section class="card profile"><div class="avatar"><img src="/listening-ui/yk-logo.svg" alt="YK logo"></div><div class="profile-body"><strong>YKOC Account</strong><small>YKOC Account</small><span class="account-chip">${modeInfo[mode][0]}</span></div><a href="${linkTo('/dashboard.html')}" aria-label="Open dashboard">↗</a></section><section class="card resume-card"><div><strong>ဆက်လက်လေ့လာရန်</strong><span>Listening Practice · TRUCK / TAXI / BUS</span></div><a class="small-button" href="${route}">ဆက်သွားရန်</a></section>`;
}
function setMenu(open){
 document.body.classList.toggle('menu-open',open);$('siteMenu').setAttribute('aria-hidden',String(!open));$('siteMenu').inert=!open;$('ykDrawerOpen').setAttribute('aria-expanded',String(open));
 if(open){$('siteMenu').scrollTop=0;$('menuClose').focus({preventScroll:true})}else $('ykDrawerOpen').focus({preventScroll:true});
}
function heading(title,subtitle,kicker='LISTENING'){
 return `<p class="lc-kicker">STUDYING WITH YE KUN · ${kicker}</p><h1 class="lc-title">${title}</h1><p class="lc-sub">${subtitle}</p>`;
}
function row(c,item,i){
 const [title,time]=item,available=availableFor(c,i),complete=done.has(dataKey(c,i)),badge=available?(['paid','admin'].includes(mode)?'<span class="lc-badge paid">'+(mode==='admin'?'ADMIN':'MEMBER')+'</span>':'<span class="lc-badge free">FREE</span>'):'<span class="lc-badge">LOCKED</span>';
 return `<a class="lc-row" data-lesson="${c}:${i}" href="${route}?category=${c}&amp;video=${i+1}" aria-label="${c} Video ${i+1} ${title} ${available?'available':'locked'}"><div class="lc-thumb">${coverMarkup(c,i)}${icon(available?'play':'lock')}<span class="lc-duration">${time}</span></div><div class="lc-rowbody"><div class="lc-num">VIDEO ${String(i+1).padStart(2,'0')}</div><div class="lc-rowtitle" lang="ja">${title}</div><div class="lc-rowmeta"><span>2 Questions</span>${badge}</div></div><span class="lc-rowsignal ${complete?'done':''}">${icon(complete?'check':available?'right':'lock')}</span></a>`;
}
function center(){
 const summary=categorySummary(filter);
 const sections=Object.entries(catalog).filter(([c])=>filter==='ALL'||filter===c).map(([c,items])=>{
 const count=items.filter((_,i)=>done.has(dataKey(c,i))).length;
 return `<section class="lc-section" data-category="${c}"><div class="lc-sectionhead"><h2>${icon(c.toLowerCase())} ${c}</h2><span>${count}/${items.length} · နမူနာ | ${totals[c]}</span></div><div class="lc-progress"><progress aria-label="${c} completion (sample)" value="${count}" max="${items.length}"></progress></div><div class="lc-rows">${items.map((it,i)=>row(c,it,i)).join('')}</div></section>`;
 }).join('');
 return `<a class="lc-back" href="${linkTo('/#study-hub')}">${icon('back')} လေ့လာရေး Hub</a>${heading('Listening Center','運送業（うんそうぎょう）အတွက် နားထောင်စွမ်းရည် လေ့ကျင့်ပါ။')}<section class="lc-hero">${icon('headphones','lc-hero-icon')}<div class="lc-hero-label">${icon('headphones')} LISTENING PRACTICE</div><h2>နားထောင်ပြီး<br>လေ့ကျင့်ကြမယ်</h2><p>${summary.label}</p><div class="lc-stats" aria-live="polite" aria-atomic="true"><div><strong>${summary.videos}</strong><small>VIDEOS</small></div><div><strong>${summary.questions}</strong><small>QUESTIONS</small></div><div><strong>${summary.duration}</strong><small>TOTAL TIME</small></div></div></section><section class="lc-access"><span class="lc-status-icon">${icon(['paid','admin'].includes(mode)?'check':'lock')}</span><div class="lc-status-copy"><strong>${statusLoading?'စစ်ဆေးနေပါသည်…':statusFailed?'Access မရသေးပါ':modeInfo[mode][0]}</strong><p>${statusLoading?'Server မှ ကြည့်ခွင့် စစ်ဆေးနေပါသည်။':statusFailed?'ကြည့်ခွင့် စစ်ဆေးမှု မအောင်မြင်ပါ။ ပြန်စမ်းပါ။':modeInfo[mode][1]}</p></div><div class="lc-count">${allowed.size}/35</div></section>${statusFailed?'<button class="lc-mark" data-retry-access>ကြည့်ခွင့် ပြန်စစ်ရန်</button>':''}<div class="lc-filter-label">အမျိုးအစား ရွေးချယ်ပါ</div><nav class="lc-filters" aria-label="Listening categories">${['ALL','TRUCK','TAXI','BUS'].map(c=>`<button class="lc-filter" data-filter="${c}" aria-pressed="${filter===c}">${c==='ALL'?'အားလုံး':c}</button>`).join('')}</nav>${sections}`;
}
function detail(){
 const [c,i]=selected,[title,time]=catalog[c][i],available=availableFor(c,i),p={TRUCK:'Q',TAXI:'T',BUS:'B'}[c],complete=done.has(dataKey(c,i));
 return `<div class="lc-detail"><a class="lc-back" href="${route}" data-list-back>${icon('back')} Listening Center</a><p class="lc-kicker">STUDYING WITH YE KUN · LISTENING · ${c}</p><h1 class="lc-title lc-detailtitle" lang="ja">${title}</h1><p class="lc-sub">${c} · VIDEO ${String(i+1).padStart(2,'0')} · 2 Questions</p><div class="lc-player" aria-label="Protected video player">${coverMarkup(c,i)}<span class="lc-player-caption">${c} · VIDEO ${String(i+1).padStart(2,'0')}</span><button class="lc-player-center ${available?'':'lock'}" data-play aria-label="${available?'Play protected video':'Locked video'}">${icon(available?'play':'lock')}</button></div><p class="lc-headphone-note">🎧 နားကြပ်အသုံးပြု၍ နားထောင်ပါ</p><div class="lc-panel"><div class="lc-detailrow"><span>Category</span><strong>${c}</strong></div><div class="lc-detailrow"><span>မေးခွန်း</span><strong>${p}${i*2+1}–${p}${i*2+2} · 2 Questions</strong></div><div class="lc-detailrow"><span>ကြာချိန်</span><strong>${time}</strong></div><div class="lc-detailrow"><span>ကြည့်ရှုခွင့်</span><strong>${available?(mode==='admin'?'ADMIN':mode==='paid'?'MEMBER':'FREE'):'🔒 LOCKED'}</strong></div></div><button class="lc-primary" data-play>${icon(available?'play':'lock')}${available?'စတင်နားထောင်ရန်':mode==='guest'?'အကောင့်ဝင်ရန်':'အဖွဲ့ဝင်အစီအစဉ် ကြည့်ရန်'}</button><div class="lc-prevnext"><button data-step="-1" ${i===0?'disabled':''}>${icon('back')} Prev</button><button data-step="1" ${i===catalog[c].length-1?'disabled':''}>Next ${icon('right')}</button></div>${available?`<button class="lc-mark" data-complete>${complete?'✓ လေ့လာပြီး (နမူနာ)':'လေ့လာပြီးအဖြစ် မှတ်ရန် (နမူနာ)'}</button>`:''}</div>`;
}
function fromURL(){
 const params=new URLSearchParams(location.search),c=params.get('category'),i=Number(params.get('video'))-1;
 return Object.hasOwn(catalog,c)&&Number.isInteger(i)&&i>=0&&i<catalog[c].length?[c,i]:null;
}
function render({scroll=true}={}){
 stopPlayback();selected=fromURL();root.innerHTML=selected?detail():center();mountCovers();
 if(scroll)window.scrollTo({top:0,behavior:'instant'});
}
function routeTo(c,i){
 if(!selected){listY=window.scrollY;history.pushState({lcDetail:true},'',route+'?category='+c+'&video='+(i+1))}
 else history.replaceState({lcDetail:history.state?.lcDetail||false},'',route+'?category='+c+'&video='+(i+1));
 render();
}
function backToList(){
 if(history.state?.lcDetail){history.back()}else{history.replaceState(null,'',route);render();}
}
document.addEventListener('click',e=>{
 const t=e.target.closest('button,a');if(!t||t.disabled)return;
 if(t.id==='ykDrawerOpen'){setMenu(true);return}
 if(t.id==='menuClose'){setMenu(false);return}
 if(t.id==='moreSearchToggle'){const el=$('moreSearchPanel');const open=el.classList.toggle('open');t.setAttribute('aria-expanded',String(open));if(open)$('moreSearchInput').focus();return}
 if(t.id==='moreSettingsButton'){$('menu-settings').scrollIntoView({behavior:'smooth',block:'start'});return}
 if(t.dataset.note){e.preventDefault();toast(t.dataset.note);return}
 if(t.dataset.filter){filter=t.dataset.filter;render({scroll:false});root.querySelector('[data-filter="'+filter+'"]')?.focus({preventScroll:true});return}
 if(t.dataset.lesson){e.preventDefault();const [c,i]=t.dataset.lesson.split(':');routeTo(c,Number(i));return}
 if(t.hasAttribute('data-list-back')){e.preventDefault();backToList();return}
 if(t.hasAttribute('data-step')){e.preventDefault();routeTo(selected[0],selected[1]+Number(t.dataset.step));return}
 if(t.hasAttribute('data-retry-access')){refreshAccess();return}
 if(t.hasAttribute('data-account-action')){location.assign(loginRoute());return}
 if(t.hasAttribute('data-fullscreen')){toggleFullscreen();return}
 if(t.hasAttribute('data-play')){playVideo();return}
 if(t.hasAttribute('data-complete')){if(!selected||!availableFor(...selected))return;const k=dataKey(...selected);if(done.has(k))done.delete(k);else done.add(k);render({scroll:false});return}
 if(t.hasAttribute('data-listening-tile')){setMenu(false)}
});
$('menuBackdrop').addEventListener('click',()=>setMenu(false));
document.addEventListener('keydown',e=>{if(e.key==='Escape'){closeExpandedPlayer();if(document.body.classList.contains('menu-open'))setMenu(false)}});
document.addEventListener('input',e=>{if(e.target.id==='moreSearchInput'){let q=e.target.value.toLowerCase().trim();for(const t of document.querySelectorAll('.shortcuts [data-menu-search]'))t.hidden=!t.dataset.menuSearch.toLowerCase().includes(q)}});
window.addEventListener('popstate',()=>{render();if(!selected)window.scrollTo({top:listY,behavior:'instant'})});
function stopPlayback(){
 closeExpandedPlayer();playEpoch++;clearTimeout(expiryTimer);expiryTimer=null;playerFrame?.remove();playerFrame=null;playing=false;playLoading=false;
}
async function requestAccess(action,params={}){
 const body={action,...params};
 const r=await fetch(ENDPOINT,{method:'POST',cache:'no-store',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
 let data;try{data=await r.json()}catch{throw Error('access_service_unavailable')}
 if(!r.ok||data?.ok!==true||data.qaFixture!==false)throw Error(data?.error||'access_service_unavailable');
 return data;
}
async function refreshAccess(){
 const n=++epoch;clearCovers();mode='guest';allowed.clear();statusLoading=true;statusFailed=false;menuAccount();render({scroll:false});
 try{
  const data=await requestAccess('status');
  if(n!==epoch)return;
  if(!Object.hasOwn(accessStates,data.mode)||!Array.isArray(data.available)||data.available.length!==accessStates[data.mode]||data.count!==data.available.length)throw Error('invalid_access');
  const expected=Object.entries(catalog).flatMap(([c,items])=>items.map((_,i)=>isAvailable(data.mode,c,i)?c+'-'+(i+1):null).filter(Boolean));
  if(new Set(data.available).size!==expected.length||expected.some(k=>!data.available.includes(k)))throw Error('invalid_access');
  mode=data.mode;allowed=new Set(data.available);
 }catch{if(n!==epoch)return;statusFailed=true;mode='guest';allowed.clear()}
 if(n!==epoch)return;statusLoading=false;menuAccount();render({scroll:false});
}
async function playVideo(){
 if(!selected||playLoading||playing||statusLoading)return;
 if(statusFailed){refreshAccess();toast('ကြည့်ခွင့် ပြန်စစ်နေပါသည်။');return}
 const [c,i]=selected;
 if(!availableFor(c,i)){
  location.assign(mode==='guest'?loginRoute():'/mock-exams.html#examPlansV728');return;
 }
 const n=++playEpoch;playLoading=true;
 const buttons=root.querySelectorAll('[data-play]');buttons.forEach(b=>b.disabled=true);toast('ကြည့်ခွင့် စစ်ဆေးနေပါသည်…');
 try{
  const data=await requestAccess('play',{category:c,video:i+1});
  if(n!==playEpoch||!selected||selected[0]!==c||selected[1]!==i||!availableFor(c,i))return;
  const url=new URL(data.iframeUrl);
  if(url.protocol!=='https:'||!/^customer-[a-z0-9]+\.cloudflarestream\.com$/i.test(url.host)||url.username||url.password||!/^\/[-A-Za-z0-9_]+\.[-A-Za-z0-9_]+\.[-A-Za-z0-9_]+\/iframe$/.test(url.pathname)||url.search||url.hash||!Number.isFinite(data.expiresAt)||!Number.isFinite(data.leaseMs)||data.leaseMs<=0||data.leaseMs>180000)throw Error('invalid_playback');
  const player=root.querySelector('.lc-player');if(!player)throw Error('missing_player');
  const frame=document.createElement('iframe');frame.title=c+' Listening Video '+(i+1);url.searchParams.set('controls','true');frame.src=url.href;frame.allow='autoplay; encrypted-media; picture-in-picture; fullscreen';frame.allowFullscreen=true;frame.referrerPolicy='no-referrer';player.replaceChildren(frame);playerFrame=frame;playing=true;
  const full=document.createElement('button');full.type='button';full.className='lc-fullscreen';full.setAttribute('data-fullscreen','');full.setAttribute('aria-label','Full screen / Exit full screen');full.textContent='⛶ Full screen';player.append(full);
  root.querySelector('.lc-primary').textContent='🎧 ကြည့်ရှုနေပါသည်';
  toast('ကြည့်ခွင့် အတည်ပြုပြီးပါပြီ။');
  expiryTimer=setTimeout(()=>{if(n===playEpoch){stopPlayback();render({scroll:false});refreshAccess();toast('ကြည့်ရှုချိန်ကုန်ဆုံးပါပြီ။ ပြန်စမ်းနိုင်ပါသည်။')}},Math.max(0,data.leaseMs-1000));
 }catch(e){if(n===playEpoch){toast(e.message==='stream_config_missing'?'Stream ချိတ်ဆက်မှု မပြီးသေးပါ။':e.message==='access_required'?'ကြည့်ခွင့် သက်တမ်းကုန်ဆုံးပါပြီ။':'Video ဖွင့်မရသေးပါ။ ထပ်မံစမ်းပါ။');if(['access_required','login_required','access_expiring'].includes(e.message))refreshAccess()}}
 finally{if(n===playEpoch){playLoading=false;if(!playing)buttons.forEach(b=>b.disabled=false)}}
}
window.addEventListener('pagehide',()=>{stopPlayback();clearCovers()});
window.addEventListener('pageshow',e=>{if(e.persisted)refreshAccess()});
window.addEventListener('yk-identity-ready',refreshAccess);window.addEventListener('yk-identity-callback',refreshAccess);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refreshAccess();else stopPlayback()});
shell();render();setMenu(false);refreshAccess();
