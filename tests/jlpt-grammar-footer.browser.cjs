// Actual generated grammar detail content; isolated browser, no account writes.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const origin='http://127.0.0.1:8765';
const content=JSON.parse(fs.readFileSync('dist/assets/jlpt-learning-v782-content.json','utf8'));
const extras=JSON.parse(fs.readFileSync('dist/assets/yk88-grammar-details.json','utf8'));
(async()=>{
 const browser=await chromium.launch({headless:true});
 const errors=[];
 try{
  for(const level of ['N5','N4','N3','N2','N1']){
   const entries=content.levels[level].grammar.filter(x=>extras.items[x.id]);
   assert(entries.length>1,level);
   // Two representative real lessons per level, including the reported N1 item.
   const chosen=[entries[0],level==='N1'?(entries.find(x=>x.title.includes('を皮切りに'))||entries.at(-1)):entries.at(-1)];
   for(const item of chosen)for(const [width,height] of [[320,640],[390,844],[430,932]])for(const theme of ['dark','light']){
    const ctx=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,serviceWorkers:'block',reducedMotion:'reduce',colorScheme:theme});
    try{
     const page=await ctx.newPage();
     await ctx.addInitScript(t=>{localStorage.setItem('yk_lang','my');localStorage.setItem('yk_ui_theme',t)},theme);
     await ctx.route('**/*',async route=>{
      const req=route.request(),u=new URL(req.url());
      if(u.origin!==origin)return route.abort();
      if(u.pathname==='/assets/identity.bundle.js')return route.fulfill({contentType:'application/javascript',body:"window.YKIdentity={getUser:async()=>null,onAuthStateChange:()=>{},on:()=>{},getSession:async()=>null};"});
      if(u.pathname.startsWith('/.netlify/functions/'))return route.fulfill({status:401,json:{error:'synthetic guest'}});
      if(!['GET','HEAD'].includes(req.method()))return route.abort();
      return route.continue();
     });
     await page.goto(origin+'/study/jlpt-grammar-detail.html?level='+level+'&id='+encodeURIComponent(item.id),{waitUntil:'domcontentloaded'});
     await page.locator('#yk88Bookmark').waitFor({state:'visible',timeout:10000});
     assert.equal(await page.locator('.yk88-example').count(),3,'example count');
     await page.evaluate(async()=>{await document.fonts.ready;window.scrollTo({top:999999,behavior:'instant'})});
     const m=await page.evaluate(()=>{
      const sc=document.scrollingElement,nav=document.querySelector('#yk-mobile-nav'),main=document.querySelector('.yk82-main'),foot=document.querySelector('.yk88-disclaimer'),space=document.querySelector('.yk-mobile-nav-space');
      const dock=nav.getBoundingClientRect(),end=foot.getBoundingClientRect();
      const buttons=[...document.querySelectorAll('#yk88Bookmark,#yk88Learned,.yk88-back')].map(e=>{const r=e.getBoundingClientRect();return {bottom:r.bottom,visible:r.width>0&&r.height>0}});
      return {gap:dock.top-end.bottom,scrollMax:sc.scrollHeight-sc.clientHeight,scrollY,overflow:sc.scrollWidth-innerWidth,padding:getComputedStyle(main).paddingBottom,spacer:space.getBoundingClientRect().height,dockHeight:dock.height,dockTop:dock.top,buttons};
     });
     assert.equal(m.padding,'0px','duplicate main padding');
     assert(m.overflow<=1,'horizontal overflow '+JSON.stringify(m));
     assert(m.dockHeight>=50&&m.spacer>=m.dockHeight,'dock reserve '+JSON.stringify(m));
     assert(m.gap>=-1,'disclaimer hidden by dock '+JSON.stringify(m));
     if(m.scrollMax>1){assert(Math.abs(m.scrollY-m.scrollMax)<=2,'not at page end');assert(m.gap<=40,'excess footer gap '+JSON.stringify(m));}
     assert(m.buttons.length>=2&&m.buttons.every(b=>b.visible&&b.bottom<=m.dockTop+1),'lesson actions overlap dock '+JSON.stringify(m));
     console.log('PASS grammar footer',level,item.id,width,theme,JSON.stringify(m));
    }catch(e){errors.push(level+' '+item.id+' '+width+' '+theme+': '+e.message);console.error('FAIL grammar footer',errors.at(-1));}
    finally{await ctx.close();}
   }
  }
 }finally{await browser.close();}
 assert.deepEqual(errors,[]);
})().catch(e=>{console.error(e);process.exitCode=1});
