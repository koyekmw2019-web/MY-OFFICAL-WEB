// Focused lesson routes, real generated data; browser isolated from production.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const origin='http://127.0.0.1:8765',content=JSON.parse(fs.readFileSync('dist/assets/jlpt-learning-v782-content.json','utf8'));
const supplement=JSON.parse(fs.readFileSync('dist/assets/jlpt-reading-v7822-upgrade.json','utf8'));
(async()=>{
 const browser=await chromium.launch({headless:true}),errors=[];
 try{for(const lv of ['N5','N4','N3','N2','N1'])for(const w of [320,360,390,412,430,720,768,1280])for(const theme of ['dark','light']){
  const ctx=await browser.newContext({viewport:{width:w,height:w<=720?844:900},isMobile:w<=720,hasTouch:w<=720,serviceWorkers:'block',reducedMotion:'reduce',colorScheme:theme});
  try{
   await ctx.addInitScript(t=>{
    localStorage.setItem('yk_lang','my');localStorage.setItem('yk_ui_theme',t);
    window.__speechCalls=[];window.SpeechSynthesisUtterance=class{constructor(text){this.text=text}};
    Object.defineProperty(window,'speechSynthesis',{configurable:true,value:{cancel(){window.__speechCalls.push('cancel')},getVoices(){return [{lang:'ja-JP'}]},speak(u){window.__speechCalls.push(u.text);u.onstart?.();u.onend?.()}}});
   },theme);
   await ctx.route('**/*',async r=>{const q=r.request(),u=new URL(q.url());if(u.origin!==origin)return r.abort();if(u.pathname==='/assets/identity.bundle.js')return r.fulfill({contentType:'application/javascript',body:"window.YKIdentity={getUser:async()=>null,onAuthStateChange:()=>{},on:()=>{},getSession:async()=>null};"});if(u.pathname.startsWith('/.netlify/functions/'))return r.fulfill({status:401,json:{error:'synthetic guest'}});return ['GET','HEAD'].includes(q.method())?r.continue():r.abort()});
   const p=await ctx.newPage();p.setDefaultTimeout(10000);
   for(const section of ['kanji','reading','listening']){
    const url=origin+'/study/jlpt-learning.html?level='+lv+'&section='+section;
    await p.goto(url,{waitUntil:'domcontentloaded'});
    const selector=section==='kanji'?'.yk-jv2-kanji-tile':'.yk-jv2-exercise-row';
    const rows=p.locator(selector);await rows.first().waitFor();
    const items=content.levels[lv][section];const count=items.length+(section==='reading'?(supplement.levels[lv]?.exercises||[]).length:0);
    assert.equal(await rows.count(),count);
    assert.equal(await p.locator('#yk82Content .yk82-choice').count(),0,'overview must not render entire exercises');
    if(section==='reading')assert(await p.locator('#yk822ReadingTools').isVisible());
    const item=items[0];await rows.first().click();await p.waitForURL('**/jlpt-learning.html?level='+lv+'&section='+section+'&item='+item.id);
    await p.locator('.yk-jv2-focus-detail .yk82-lesson').waitFor();
    assert.equal(await p.locator('#yk82Content .yk82-lesson').count(),1);
    if(section==='kanji'){assert((await p.locator('.yk-jv2-focus-detail').textContent()).includes(item.character));assert((await p.locator('.yk-jv2-focus-detail').textContent()).includes(item.reading));for(const word of item.words)assert((await p.locator('.yk-jv2-focus-detail').textContent()).includes(word))}
    else{
     assert.equal(await p.locator('.yk82-choice').count(),item.options.length);
     if(section==='reading'){assert(!(await p.locator('#yk822ReadingTools').isVisible()));assert.equal(await p.locator('.yk-jv2-focus-detail blockquote').textContent(),item.passage)}
     if(section==='listening'){
      const transcript=p.locator('#yk82Transcript-'+item.id);assert(!(await transcript.isVisible()));
      await p.locator('[data-action="transcript"]').click();assert(await transcript.isVisible());assert.equal(await transcript.textContent(),item.script);
      await p.locator('[data-action="speak"]').click();assert(await p.evaluate(t=>window.__speechCalls.includes(t),item.script));
      await p.locator('[data-action="focus-stop"]').click();assert.equal(await p.locator('#yk82AudioStatus-'+item.id).textContent(),'Audio stopped');
     }
     await p.locator('.yk82-choice').nth(item.answer).click();
     assert((await p.locator('.yk82-feedback').textContent()).includes(item.explanation));
    }
    await p.locator('.yk-jv2-focus-detail [data-action="bookmark"]').click();
    assert.equal(await p.locator('.yk-jv2-focus-detail [data-action="bookmark"]').getAttribute('aria-pressed'),'true');
    await p.locator('.yk-jv2-focus-detail [data-action="complete"]').click();assert.equal(await p.locator('.yk-jv2-focus-detail [data-action="complete"]').getAttribute('aria-pressed'),'true');
    await p.evaluate(async()=>{await document.fonts.ready;window.scrollTo({top:999999,behavior:'instant'})});
    const m=await p.evaluate(()=>{const sc=document.scrollingElement,d=document.querySelector('#yk-mobile-nav').getBoundingClientRect(),last=document.querySelector('.yk82-aside>.yk82-block:last-child').getBoundingClientRect();return {overflow:sc.scrollWidth-innerWidth,gap:d.top-last.bottom,scrollMax:sc.scrollHeight-sc.clientHeight,scrollY,dock:d.height,padding:getComputedStyle(document.querySelector('main')).paddingBottom}});
    assert(m.overflow<=1,JSON.stringify(m));if(w<=720){assert.equal(m.padding,'0px');assert(m.gap>=-1,JSON.stringify(m));if(m.scrollMax>1){assert(m.gap<=40,JSON.stringify(m));assert(Math.abs(m.scrollY-m.scrollMax)<=2)}}else assert.equal(m.dock,0);
    await p.locator('.yk-jv2-focus-back').click();await p.waitForURL('**/jlpt-learning.html?level='+lv+'&section='+section);await rows.first().waitFor();assert.equal(await rows.count(),count);
    await p.goBack();await p.locator('.yk-jv2-focus-detail').waitFor();
    console.log('PASS JLPT V2 focus',section,lv,w,theme,JSON.stringify(m));
   }
  }catch(e){errors.push(lv+' '+w+' '+theme+': '+e.message);console.error('FAIL JLPT V2 focus',errors.at(-1))}
  finally{await ctx.close()}
 }}finally{await browser.close()}
 assert.deepEqual(errors,[]);
})().catch(e=>{console.error(e);process.exitCode=1});
