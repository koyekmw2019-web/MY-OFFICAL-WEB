// Grammar V2: real built curriculum, isolated local Chromium; no live writes.
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fs=require('node:fs'),origin='http://127.0.0.1:8765';
const content=JSON.parse(fs.readFileSync('dist/assets/jlpt-learning-v782-content.json','utf8'));
const extras=JSON.parse(fs.readFileSync('dist/assets/yk88-grammar-details.json','utf8'));
(async()=>{
 const browser=await chromium.launch({headless:true}),errors=[];
 try{
  for(const lv of ['N5','N4','N3','N2','N1'])for(const w of [320,360,390,412,430,720,768,1280])for(const theme of ['dark','light']){
   const ctx=await browser.newContext({viewport:{width:w,height:w<=720?844:900},isMobile:w<=720,hasTouch:w<=720,serviceWorkers:'block',reducedMotion:'reduce',colorScheme:theme});
   try{
    const p=await ctx.newPage();p.setDefaultTimeout(10000);
    await ctx.addInitScript(t=>{localStorage.setItem('yk_lang','my');localStorage.setItem('yk_ui_theme',t)},theme);
    await ctx.route('**/*',async r=>{const q=r.request(),u=new URL(q.url());if(u.origin!==origin)return r.abort();if(u.pathname==='/assets/identity.bundle.js')return r.fulfill({contentType:'application/javascript',body:"window.YKIdentity={getUser:async()=>null,onAuthStateChange:()=>{},on:()=>{},getSession:async()=>null};"});if(u.pathname.startsWith('/.netlify/functions/'))return r.fulfill({status:401,json:{error:'synthetic guest'}});return ['GET','HEAD'].includes(q.method())?r.continue():r.abort()});
    await p.goto(origin+'/study/jlpt-learning.html?level='+lv+'&section=grammar',{waitUntil:'domcontentloaded'});
    const rows=p.locator('.yk-jv2-grammar-row');await rows.first().waitFor();
    const items=content.levels[lv].grammar;assert.equal(await rows.count(),items.length);
    assert.equal(await p.locator('.yk-jv2-grammar-panel').count(),0,'initial collapsed');
    const first=rows.first(),id=items[0].id;
    await first.locator('[data-action="grammar-toggle"]').click();
    await first.locator('.yk88-example').first().waitFor();
    assert.equal(await first.locator('.yk88-example').count(),3);
    assert.equal(await first.locator('.yk88-formation').textContent(),extras.items[id].formation);
    assert.equal(await first.locator('.yk88-pattern-mark').count(),3);
    assert.equal(await first.locator('.yk7877-explain-ja').textContent(),extras.items[id].explanationJa);
    assert.equal(await first.locator('.yk88-example-my').first().textContent(),items[0].exampleMy);
    const furigana=first.locator('[data-action="grammar-furigana"]');
    const prev=await furigana.getAttribute('aria-pressed');assert.equal(prev,String(['N5','N4','N3'].includes(lv)));
    await furigana.click();assert.notEqual(await furigana.getAttribute('aria-pressed'),prev);
    await first.locator('[data-action="bookmark"]').click();
    assert.equal(await first.locator('[data-action="bookmark"]').getAttribute('aria-pressed'),'true');
    assert.equal(await first.locator('.yk88-example').count(),3,'bookmark retains expanded detail');
    await first.locator('[data-action="complete"]').click();
    assert.equal(await first.locator('[data-action="complete"]').getAttribute('aria-pressed'),'true');
    await rows.nth(1).locator('[data-action="grammar-toggle"]').click();
    assert.equal(await first.locator('[data-action="grammar-toggle"]').getAttribute('aria-expanded'),'false');
    assert.equal(await p.locator('.yk-jv2-grammar-row [aria-expanded="true"]').count(),1);
    await rows.nth(1).locator('[data-action="grammar-toggle"]').click();
    assert.equal(await p.locator('.yk-jv2-grammar-panel').count(),0);
    const search=p.locator('#ykJv2GrammarSearch');await search.fill('___not_a_grammar___');
    assert.equal(await p.locator('.yk-jv2-grammar-row:visible').count(),0);assert(await p.locator('#ykJv2GrammarEmpty').isVisible());
    await search.fill(items[0].title);assert(await p.locator('.yk-jv2-grammar-row:visible').count()>=1);
    await search.fill('');await search.blur();
    await p.evaluate(async()=>{await document.fonts.ready;window.scrollTo({top:999999,behavior:'instant'})});
    const m=await p.evaluate(()=>{const sc=document.scrollingElement,d=document.querySelector('#yk-mobile-nav').getBoundingClientRect(),last=document.querySelector('.yk82-aside>.yk82-block:last-child').getBoundingClientRect();return {overflow:sc.scrollWidth-innerWidth,gap:d.top-last.bottom,scrollMax:sc.scrollHeight-sc.clientHeight,scrollY,dock:d.height,padding:getComputedStyle(document.querySelector('main')).paddingBottom}});
    assert(m.overflow<=1,JSON.stringify(m));if(w<=720){assert.equal(m.padding,'0px');assert(m.gap>=-1&&m.gap<=40,JSON.stringify(m));assert(Math.abs(m.scrollY-m.scrollMax)<=2)}else assert.equal(m.dock,0);
    console.log('PASS JLPT V2 grammar',lv,w,theme,JSON.stringify(m));
   }catch(e){errors.push(lv+' '+w+' '+theme+': '+e.message);console.error('FAIL JLPT V2 grammar',errors.at(-1))}
   finally{await ctx.close()}
  }
 }finally{await browser.close()}
 assert.deepEqual(errors,[]);
})().catch(e=>{console.error(e);process.exitCode=1});
