// Real generated V2 pages, isolated browser. No production requests or writes.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const origin='http://127.0.0.1:8765',landing='/study/jlpt-center.html',explore='/study/jlpt-explore.html',lesson='/study/jlpt-learning.html';
const sizes=[[320,640],[360,780],[390,844],[412,915],[430,932],[720,900],[768,1024],[1280,800]];
(async()=>{
 const browser=await chromium.launch({headless:true}),fail=[];
 async function context(width,height,theme){
  const ctx=await browser.newContext({viewport:{width,height},isMobile:width<=720,hasTouch:width<=720,serviceWorkers:'block',reducedMotion:'reduce',colorScheme:theme});
  await ctx.addInitScript(t=>{localStorage.setItem('yk_lang','my');localStorage.setItem('yk_ui_theme',t)},theme);
  await ctx.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url());
   if(u.origin!==origin)return route.abort();
   if(u.pathname==='/assets/identity.bundle.js')return route.fulfill({contentType:'application/javascript',body:"window.YKIdentity={getUser:async()=>null,onAuthStateChange:()=>{},on:()=>{},getSession:async()=>null};"});
   if(u.pathname.startsWith('/.netlify/functions/'))return route.fulfill({status:401,json:{error:'synthetic guest'}});
   if(!['GET','HEAD'].includes(req.method()))return route.abort();
   return route.continue();
  });
  return ctx;
 }
 async function bottom(page,width,selector){
  await page.locator(selector).waitFor({state:'visible'});
  await page.evaluate(async()=>{await document.fonts.ready;window.scrollTo({top:999999,behavior:'instant'})});
  const m=await page.evaluate(sel=>{
   const sc=document.scrollingElement,nav=document.querySelector('#yk-mobile-nav'),main=document.querySelector('main'),last=document.querySelector(sel),spacer=document.querySelector('.yk-mobile-nav-space');
   const d=nav.getBoundingClientRect(),r=last.getBoundingClientRect();
   return {overflow:sc.scrollWidth-innerWidth,scrollMax:sc.scrollHeight-sc.clientHeight,scrollY,gap:d.top-r.bottom,mainPadding:getComputedStyle(main).paddingBottom,spacer:spacer.getBoundingClientRect().height,dockHeight:d.height,mainBottom:main.getBoundingClientRect().bottom,lastBottom:r.bottom,viewport:innerHeight};
  },selector);
  assert(m.overflow<=1,'horizontal overflow '+JSON.stringify(m));
  if(width<=720){
   assert.equal(m.mainPadding,'0px','duplicate content clearance '+JSON.stringify(m));
   assert(m.dockHeight>=50&&m.spacer>=m.dockHeight,'dock clearance '+JSON.stringify(m));
   assert(m.gap>=-1,'last content hidden by dock '+JSON.stringify(m));
   if(m.scrollMax>1){assert(Math.abs(m.scrollY-m.scrollMax)<=2,'not at document end');assert(m.gap<=40,'excess footer gap '+JSON.stringify(m));}
  }else assert(m.dockHeight===0,'mobile dock visible on desktop');
  return m;
 }
 try{
  for(const [w,h] of sizes)for(const theme of ['dark','light'])for(const path of [landing,explore]){
   const ctx=await context(w,h,theme);
   try{
    const p=await ctx.newPage();await p.goto(origin+path,{waitUntil:'domcontentloaded'});
    if(path===landing){
     await p.locator('#yk822LearningCountdown .yk822-countdown-days').waitFor();
     assert.equal(await p.locator('#yk82Content,#yk82Levels').count(),0);
     assert.equal(await p.locator('.yk821-hero-actions .yk821-button-secondary').getAttribute('href'),explore);
    }else{
     await p.locator('[data-jc-level="N5"]').waitFor();
     assert.equal(await p.locator('.yk-jc-tile').count(),6);
     assert.equal(await p.locator('[data-jc-level]').count(),5);
    }
    const m=await bottom(p,w,path===landing?'.yk821-outside-note':'.yk-jc-note');
    console.log('PASS JLPT V2 footer',path,w,theme,JSON.stringify(m));
   }catch(e){fail.push(path+' '+w+' '+theme+': '+e.message);console.error('FAIL JLPT V2',fail.at(-1))}
   finally{await ctx.close()}
  }
  const ctx=await context(390,844,'dark');
  try{
   const p=await ctx.newPage();
   await p.goto(origin+landing+'?level=N1');
   await p.locator('.yk821-hero-actions .yk821-button-secondary').click();
   await p.waitForURL('**/jlpt-explore.html?level=N1');
   for(const lv of ['N5','N4','N3','N2','N1']){
    await p.locator('[data-jc-level="'+lv+'"]').click();
    for(const cat of ['vocabulary','grammar','kanji','reading','listening','mock']){
     const url=await p.locator('.yk-jc-tile[data-jc-section="'+cat+'"]').getAttribute('href');
     assert.equal(url,cat==='mock'?'/exams/jlpt_n'+lv[1]+'.html':lesson+'?level='+lv+'&section='+cat);
    }
    console.log('PASS JLPT V2 category destinations',lv);
   }
   await p.locator('.yk-jc-tile[data-jc-section="grammar"]').click();
   await p.waitForURL('**/jlpt-learning.html?level=N1&section=grammar');
   await p.locator('#yk82Content .yk82-lesson').first().waitFor();
   assert.equal(await p.locator('#yk82Content .yk82-lesson').count(),127,'preserve all N1 grammar lessons');
   assert.equal(await p.locator('#yk822LearningCountdown').count(),0);
   await bottom(p,390,'.yk82-aside>.yk82-block:last-child');
   await p.locator('.yk-jc-lesson-back').click();await p.waitForURL('**/jlpt-explore.html?level=N1');
   await p.goBack();await p.locator('#yk82Content .yk82-lesson').first().waitFor();
   await p.goto(origin+landing+'?level=N3');
   await p.locator('#yk821StartDaily').click();
   await p.waitForURL('**/jlpt-learning.html?level=N3&section=daily');
   await p.locator('[data-action="daily-start"]').first().waitFor();
   console.log('PASS JLPT V2 landing/explore/grammar/back/daily navigation');
  }catch(e){fail.push('navigation: '+e.message);console.error('FAIL JLPT V2',fail.at(-1))}
  finally{await ctx.close()}
 }finally{await browser.close()}
 assert.deepEqual(fail,[]);
})().catch(e=>{console.error(e);process.exitCode=1});
