// Dictionary-backed V2 vocabulary — isolated Chromium, synthetic GET only.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const origin='http://127.0.0.1:8765',levels=['N5','N4','N3','N2','N1'];
(async()=>{
 const browser=await chromium.launch({headless:true}),errors=[];
 try{for(const lv of levels)for(const w of [320,360,390,412,430,720,768,1280])for(const theme of ['dark','light']){
  const ctx=await browser.newContext({viewport:{width:w,height:844},isMobile:w<=720,hasTouch:w<=720,serviceWorkers:'block',reducedMotion:'reduce',colorScheme:theme});
  try{
   const data=JSON.parse(fs.readFileSync('dist/assets/jlpt-dictionary-v2-'+lv+'.json','utf8'));
   assert.equal(data.level,lv);assert(data.words.length>50);assert.equal(new Set(data.words.map(t=>t.id)).size,data.words.length);
   assert(data.words.every(t=>t.levels.includes(lv)&&t.sources.some(s=>s.startsWith('JLPT '+lv))));
   const target=data.words[0],fav='v783¦'+target.id;
   await ctx.addInitScript(({theme,fav})=>{localStorage.setItem('yk_lang','my');localStorage.setItem('yk_ui_theme',theme);localStorage.setItem('yekun_dictionary_favorites_v7',JSON.stringify([fav]))},{theme,fav});
   let writes=0;
   await ctx.route('**/*',async r=>{const q=r.request(),u=new URL(q.url());if(u.origin!==origin)return r.abort();if(!['GET','HEAD'].includes(q.method())){writes++;return r.abort()}if(u.pathname==='/assets/identity.bundle.js')return r.fulfill({contentType:'application/javascript',body:"window.YKIdentity={getUser:async()=>null,onAuthStateChange:()=>{},on:()=>{},getSession:async()=>null};"});if(u.pathname.endsWith('/dictionary-overrides'))return r.fulfill({json:{overrides:[{word_id:target.id,mm:'Synthetic approved correction'}]}});if(u.pathname.startsWith('/.netlify/functions/'))return r.fulfill({status:401,json:{error:'synthetic guest'}});return r.continue()});
   const p=await ctx.newPage();p.setDefaultTimeout(10000);
   await p.goto(origin+'/study/jlpt-learning.html?level='+lv+'&section=vocabulary',{waitUntil:'domcontentloaded'});
   const rows=p.locator('.yk-jv2-vocab-row');await rows.first().waitFor();
   assert.equal(await rows.count(),50);
   const first=rows.first();
   await p.waitForFunction(()=>document.querySelector('.yk-jv2-vocab-row')?.textContent.includes('Synthetic approved correction'));
   assert.equal(await first.locator('[data-action="vocab-favorite"]').getAttribute('aria-pressed'),'true');
   await first.locator('[data-action="vocab-toggle"]').click();
   assert(await first.locator('.yk-jv2-vocab-panel').isVisible());
   assert((await first.locator('.yk-jv2-vocab-panel').textContent()).includes(target.en||'Not available in source'));
   assert((await first.locator('.yk-jv2-vocab-panel').textContent()).includes(target.example_my|| (target.example_ja?'Myanmar translation not available':'ဥပမာဝါကျ မရှိသေးပါ')));
   await first.locator('[data-action="vocab-favorite"]').click();
   assert.equal(await first.locator('[data-action="vocab-favorite"]').getAttribute('aria-pressed'),'false');
   await first.locator('[data-action="vocab-favorite"]').click();
   assert(await p.evaluate(k=>JSON.parse(localStorage.getItem('yekun_dictionary_favorites_v7')).includes(k),fav));
   await rows.nth(1).locator('[data-action="vocab-toggle"]').click();
   assert.equal(await p.locator('.yk-jv2-vocab-panel').count(),1);
   const search=p.locator('#ykJv2VocabSearch');await search.fill('__no_vocab_123__');assert.equal(await rows.count(),0);await search.fill(target.jp);assert(await rows.count()>=1);await search.fill('');await search.blur();
   await p.locator('[data-action="vocab-next"]').click();assert((await p.locator('#ykJv2VocabCount').textContent()).startsWith('51'));
   await p.locator('[data-action="vocab-prev"]').click();assert((await p.locator('#ykJv2VocabCount').textContent()).startsWith('1–'));
   await p.locator('[data-action="vocab-filter"]').click();assert.equal(await rows.count(),1);
   await p.locator('[data-action="vocab-filter"]').click();
   await p.evaluate(async()=>{await document.fonts.ready;window.scrollTo({top:999999,behavior:'instant'})});
   const m=await p.evaluate(()=>{const sc=document.scrollingElement,d=document.querySelector('#yk-mobile-nav').getBoundingClientRect(),last=document.querySelector('.yk82-aside>.yk82-block:last-child').getBoundingClientRect();return {overflow:sc.scrollWidth-innerWidth,gap:d.top-last.bottom,scrollMax:sc.scrollHeight-sc.clientHeight,scrollY,dock:d.height,padding:getComputedStyle(document.querySelector('main')).paddingBottom}});
   assert(m.overflow<=1,JSON.stringify(m));if(w<=720){assert.equal(m.padding,'0px');assert(m.gap>=-1&&m.gap<=40,JSON.stringify(m));assert(Math.abs(m.scrollY-m.scrollMax)<=2)}else assert.equal(m.dock,0);
   await p.locator('[data-action="vocab-legacy"]').click();assert.equal(await rows.count(),0);assert.equal(await p.locator('#yk82Content [data-action="complete"]').count(),12);
   await p.locator('[data-action="vocab-bank"]').click();await rows.first().waitFor();assert.equal(writes,0);
   console.log('PASS JLPT V2 vocabulary',lv,w,theme,data.words.length,JSON.stringify(m));
  }catch(e){errors.push(lv+' '+w+' '+theme+': '+e.message);console.error('FAIL JLPT V2 vocabulary',errors.at(-1))}
  finally{await ctx.close()}
 }}finally{await browser.close()}
 assert.deepEqual(errors,[]);
})().catch(e=>{console.error(e);process.exitCode=1});
