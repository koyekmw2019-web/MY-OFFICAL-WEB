import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {buildListeningRelease} from '../integration/apply-listening-ui.mjs';
import {catalog, categorySummary} from '../public/listening-ui/catalog.js';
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
