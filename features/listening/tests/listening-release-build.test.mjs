import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {runInNewContext} from 'node:vm';
import {buildListeningRelease} from '../integration/apply-listening-ui.mjs';
import {catalog, categorySummary, accessStates, isAvailable} from '../public/listening-ui/catalog.js';
test('Main overlay changes only drawer tile and preserves Portal, video and login flows',()=>{
 const dir=mkdtempSync(join(tmpdir(),'listening-release-'));
 try{
  const drawer=readFileSync(new URL('../../../qa/menu-slidein-pr7/drawer.html',import.meta.url),'utf8');
  const html='<html><head></head><body>'+drawer+'<nav id="yk-mobile-nav"></nav></body></html>';
  mkdirSync(join(dir,'study'));
  for(const path of ['index.html','login.html','video-class.html','study/jlpt-center.html',...Array.from({length:35},(_,i)=>'page-'+i+'.html')])writeFileSync(join(dir,path),html);
  assert.throws(()=>buildListeningRelease(dir));
  const result=buildListeningRelease(dir,{releaseCandidate:true});assert.equal(result.drawerPages,39);
  for(const path of ['index.html','login.html','video-class.html']){
   const after=readFileSync(join(dir,path),'utf8');
   assert(after.includes('href="/video-class.html"'));assert(after.includes('href="/#portal"'));assert(after.includes('data-listening-tile'));assert(!after.includes('data-qa-recovery-route'));assert(!after.includes('data-qa-auth-banner'));
  }
  const page=readFileSync(join(dir,'study/listening-center.html'),'utf8');assert(page.includes('/assets/identity.bundle.js'));assert(!page.includes('Private QA'));
  const js=readFileSync(join(dir,'listening-ui/listening.js'),'utf8');assert(!/qa-audit|qa-access|listening-qa|scenario|QA TEST/.test(js));
 }finally{rmSync(dir,{recursive:true,force:true})}
});
test('category durations sum exactly to the individually displayed lessons',()=>{
 for(const [key,v,q,t] of [['ALL',35,70,'42:23'],['TRUCK',15,30,'17:46'],['TAXI',10,20,'12:22'],['BUS',10,20,'12:15']]){
  const x=categorySummary(key);assert.equal(x.videos,v);assert.equal(x.questions,q);assert.equal(x.duration,t);
  const seconds = value => value.split(':').reduce((m, s) => m * 60 + Number(s), 0);
  const lessons = key === 'ALL' ? Object.values(catalog).flat() : catalog[key];
  assert.equal(seconds(t), lessons.reduce((sum, [, duration]) => sum + seconds(duration), 0));
 }
});

test('Admin catalogue unlocks all 35 and UI contains protected cover and fullscreen controls without duplicate details',()=>{
 assert.equal(accessStates.admin,35);
 for(const [category,entries] of Object.entries(catalog))for(let i=0;i<entries.length;i++)assert(isAvailable('admin',category,i));
 assert(!isAvailable('free','BUS',0));assert(!isAvailable('expired','TRUCK',2));
 const js=readFileSync(new URL('../public/listening-ui/listening.js',import.meta.url),'utf8');
 assert(js.includes("action:'cover'"));
 assert(js.includes('URL.createObjectURL(blob)'));
 assert(js.includes('coverMarkup(c,i)'));
 assert(js.includes('player.requestFullscreen()'));
 assert(js.includes('frame.allowFullscreen=true'));
 assert(js.includes("full.setAttribute('data-fullscreen','')"));
 assert(!js.includes('Streaming Only · Protected'));
 assert(!js.includes('class="lc-player-time"'));
});

test('hidden cover image loads when its visible parent card intersects, in list and player',async()=>{
 const js=readFileSync(new URL('../public/listening-ui/listening.js',import.meta.url),'utf8');
 const coverCode=js.slice(js.indexOf('const covers=new Map()'),js.indexOf('function closeExpandedPlayer'));
 const parents=[{name:'visible list thumbnail'},{name:'visible detail player'}];
 const images=parents.map((parentElement,i)=>({dataset:{cover:'TRUCK:'+(i+1)},parentElement,hidden:true,isConnected:true}));
 const observed=[],unobserved=[],requests=[];
 let callback;
 class Observer {
  constructor(cb){callback=cb}
  observe(target){observed.push(target)}
  unobserve(target){unobserved.push(target)}
  disconnect(){}
 }
 const context={root:{querySelectorAll:()=>images},window:{IntersectionObserver:Observer},IntersectionObserver:Observer,mode:'admin',statusLoading:false,statusFailed:false,epoch:1,ENDPOINT:'/access',URL:{createObjectURL:()=> 'blob:cover'},fetch:async(url,opts)=>{requests.push(JSON.parse(opts.body));return {ok:true,headers:{get:()=> 'image/jpeg'},blob:async()=>({size:100})}}};
 runInNewContext(coverCode+'\nmountCovers();',context);
 assert.deepEqual(observed,parents);assert.equal(requests.length,0);
 callback(parents.map(target=>({target,isIntersecting:true})));
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(unobserved,parents);
 assert.deepEqual(requests,[{action:'cover',category:'TRUCK',video:1},{action:'cover',category:'TRUCK',video:2}]);
 assert(images.every(img=>!img.hidden&&img.src==='blob:cover'));
});
