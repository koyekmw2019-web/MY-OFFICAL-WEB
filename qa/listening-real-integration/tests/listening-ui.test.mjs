import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {catalog,totals,accessStates,isAvailable,categorySummary} from '../public/listening-ui/catalog.js';
import {patchDrawer,route,qaRecoveryDestination,patchQARecoveryHome,patchQARecoveryLogin} from '../integration/apply-listening-ui.mjs';
import {runInNewContext} from 'node:vm';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const ui=read('../public/listening-ui/listening.js');
const css=read('../public/listening-ui/listening.css');
const html=read('../public/study/listening-center.html');
test('35 titles, 70 questions, accurate category totals and duration metadata',()=>{
 assert.deepEqual(Object.fromEntries(Object.entries(catalog).map(([k,a])=>[k,a.length])),{TRUCK:15,TAXI:10,BUS:10});
 assert.equal(Object.values(catalog).flat().length*2,70);
 assert.equal(totals.ALL,'42:23');
 for(const [title,duration] of Object.values(catalog).flat()){
  assert(/（[ぁ-ゖー]+）/.test(title),title);
  assert(/^\d:\d\d$/.test(duration),duration);
 }
});
for(const [mode,n] of Object.entries(accessStates))test('QA access '+mode+' = '+n+'/35',()=>{
 const available=Object.entries(catalog).flatMap(([c,a])=>a.map((_,i)=>isAvailable(mode,c,i))).filter(Boolean);
 assert.equal(available.length,n);
});
test('separate listening route and menu tile, original routes and five tabs preserved',()=>{
 assert.equal(route,'/study/listening-center.html');
 assert(ui.includes("['video','Video','/video-class.html']"));
 assert(ui.includes("['study','Study','/#study-hub']"));
 assert(ui.includes("['account','Account','/dashboard.html']"));
 assert(ui.includes("['headphones','နားထောင်ရန်','Listening Practice','35 Videos · 70 Questions',route]"));
 assert(ui.includes("entry?'home':'study'"));
 assert(!ui.includes("['headphones','Listening',route]"));
});
test('generated QA overlay replaces only the exact Portal shortcut, preserves Portal elsewhere',()=>{
 const before='<nav id="yk-mobile-nav"><a href="/video-class.html">Video</a></nav><aside id="siteMenu"><a class="shortcut" data-menu-search="Portal YE KUN ポータル" href="/#portal"><span>Portal</span></a><a href="/#portal">YE KUN Portal</a></aside>';
 const after=patchDrawer(before);
 assert(after.includes('href="/study/listening-center.html"'));
 assert(after.includes('href="/video-class.html">Video'));
 assert(after.includes('<a href="/#portal">YE KUN Portal'));
 assert.throws(()=>patchDrawer(after));
});
test('Server-backed QA player, no static Stream IDs, no downloads, and real mode separate',()=>{
 assert(html.includes('noindex,nofollow,noarchive'));
 assert(ui.includes('QA TEST · Student Access နမူနာ'));
 assert(ui.includes('SYNTHETIC ACCESS · LIVE STREAM'));
 assert(ui.includes('/.netlify/functions/listening-qa'));
 assert(ui.includes('/.netlify/functions/listening-access'));
 assert(ui.includes("if(realIntegration)return '';"));
 assert(ui.includes("frame.referrerPolicy='no-referrer'"));
 assert(ui.includes('stopPlayback()'));
 assert(!/\bdownload=|CLOUDFLARE_STREAM_API_TOKEN|[a-f0-9]{32}\//.test(ui+html));
 assert(css.includes('aspect-ratio:16/9'));
});
test('Responsive safe-area, exact Main UX styles loaded',()=>{
 assert(html.includes('main-header.css')&&html.includes('main-drawer.css'));
 assert(css.includes('@media(max-width:720px)')&&css.includes('safe-area-inset-bottom'));
 const drawer=read('../public/listening-ui/main-drawer.css');
 assert(drawer.includes('grid-template-columns:repeat(5,minmax(0,1fr))!important'));
 assert(drawer.includes('border-radius:26px!important'));
});

for (const [category, label, videos, questions, duration] of [
 ['ALL','TRUCK · TAXI · BUS',35,70,'42:23'],['TRUCK','TRUCK',15,30,'17:47'],['TAXI','TAXI',10,20,'12:21'],['BUS','BUS',10,20,'12:14']
]) test('Selected '+category+' summary reflects the current catalog',()=>{
 assert.deepEqual(categorySummary(category),{label,videos,questions,duration});
});
test('Center hero follows the active filter on each render, not account permissions',()=>{
 assert(ui.includes('const summary=categorySummary(filter);'));
 for(const expression of ['${summary.label}','${summary.videos}','${summary.questions}','${summary.duration}'])assert(ui.includes(expression));
 assert(ui.includes('filter=t.dataset.filter;render({scroll:false})'));
 assert(ui.includes('class="lc-count">${allowed.size}/35'));
 assert.throws(()=>categorySummary('INVALID'),RangeError);
});

const qaOrigin='https://yekun-ordinary-second-qa.netlify.app';
test('QA recovery routes only same-origin homepage tokens to dedicated login',()=>{
 const syntheticHash='#recovery_token=synthetic-fixture-only';
 for(const pathname of ['/','/index.html'])assert.equal(qaRecoveryDestination({origin:qaOrigin,pathname,hash:syntheticHash}),'/login.html'+syntheticHash);
 for(const origin of ['https://yekun-mryethemenstyle.netlify.app','https://yekun-ordinary-second-qa.netlify.app.evil.invalid'])assert.equal(qaRecoveryDestination({origin,pathname:'/',hash:syntheticHash}),null);
 for(const hash of ['#home','#study-hub','#invite_token=fake','#confirmation_token=fake','#recovery_token=','#not_recovery_token=fake'])assert.equal(qaRecoveryDestination({origin:qaOrigin,pathname:'/',hash}),null);
 assert.equal(qaRecoveryDestination({origin:qaOrigin,pathname:'/login.html',hash:syntheticHash}),null);
});
test('early QA shim removes the home fragment and redirects only on the same QA origin',()=>{
 const source='<html><head><script type="module" src="/assets/identity.bundle.js"></script></head><body></body></html>';
 const patched=patchQARecoveryHome(source);
 assert(patched.indexOf('data-qa-recovery-route')<patched.indexOf('identity.bundle.js'));
 const code=patched.match(/<script data-qa-recovery-route>([\s\S]*?)<\/script>/)[1],calls=[];
 runInNewContext(code,{URLSearchParams,location:{origin:qaOrigin,pathname:'/',search:'',hash:'#recovery_token=fixture',replace:v=>calls.push(['replace',v])},history:{replaceState:(_s,_t,v)=>calls.push(['clear',v])}});
 assert.deepEqual(calls,[['clear','/'],['replace','/login.html#recovery_token=fixture']]);
 assert.throws(()=>patchQARecoveryHome(patched));
});
test('existing dedicated recovery form retained, distinct QA banner only',()=>{
 const html='<html><head><title>Login</title></head><body><form id="newPasswordForm"></form></body></html>';
 const patched=patchQARecoveryLogin(html);
 assert(patched.includes('<title>PRIVATE QA · Login</title>'));
 assert(patched.includes('data-qa-auth-banner'));
 assert(patched.includes('<form id="newPasswordForm"></form>'));
 assert.throws(()=>patchQARecoveryLogin(patched));
});
