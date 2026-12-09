// Real built exam pages, real question renderers, entirely synthetic local API.
// Never send data to an external server, never consume a real attempt.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const origin='http://127.0.0.1:8765';
const types=['truck','taxi','bus','maintenance','car','motorcycle','moped','jlpt_n1','jlpt_n2','jlpt_n3','jlpt_n4','jlpt_n5','ordinary_second'];
(async()=>{
 const browser=await chromium.launch({headless:true});
 const failures=[];
 try {
  for(const [width,height] of [[320,640],[390,844],[430,932]])for(const type of types){
   const ctx=await browser.newContext({viewport:{width,height},serviceWorkers:'block',reducedMotion:'reduce',isMobile:true,hasTouch:true});
   const page=await ctx.newPage(); page.setDefaultTimeout(10000);
   const second=type==='ordinary_second';
   let manifest=null,version=0;
   const endsAt=new Date(Date.now()+40*60000).toISOString();
   try{
    page.on('dialog',d=>d.accept());
    await ctx.addInitScript(()=>{localStorage.setItem('yk_lang','my');localStorage.setItem('yk_ui_theme','dark')});
    await ctx.route('**/*',async route=>{
     const req=route.request(),u=new URL(req.url());
     if(u.origin!==origin)return route.abort();
     if(u.pathname==='/assets/identity.bundle.js')return route.fulfill({contentType:'application/javascript',body:"window.YKIdentity={getUser:async()=>({id:'synthetic',email:'qa@example.invalid',roles:['admin']}),onAuthStateChange:()=>{},on:()=>{},getSession:async()=>null};"});
     if(u.pathname.startsWith('/.netlify/functions/')){
      const name=u.pathname.split('/').pop();
      let data={};
      if(name==='exam-status')data={authenticated:true,email:'qa@example.invalid',roles:['admin'],student:null,paid:null,freeUsedTypes:[]};
      else if(name==='exam-my-activity')data={attempts:[],payments:[]};
      else if(name==='exam-access')data={allowed:true,attemptId:123,accessMode:'admin'};
      else if(name==='ordinary-second-start')data=manifest||{};
      else if(name==='exam-checkpoint')data={ok:true,attemptId:123,type,version:req.method()==='POST'?++version:version,snapshot:null,endsAt,phase:0};
      return route.fulfill({status:200,json:data});
     }
     if(!['GET','HEAD'].includes(req.method()))return route.abort();
     return route.continue();
    });
    await page.goto(origin+(second?'/mock-second-license.html':'/exams/'+type+'.html'),{waitUntil:'domcontentloaded'});
    await page.waitForSelector('.yk-start-metrics');
    await page.waitForFunction(()=>document.body.classList.contains('yk-start-scroll-active'));
    if(second){
     manifest=await page.evaluate(()=>{
      const b=JSON.parse(document.getElementById('questionData').textContent);
      const refs=b.originalItems.slice(0,90).map(q=>q.id).concat(b.illustrations.slice(0,5).map(q=>q.id));
      return {bankVersion:b.version,refs,sceneOrder:Object.fromEntries(refs.filter(id=>id.startsWith('I')).map(id=>[id,[0,1,2]]))};
     });
     manifest.endsAt=endsAt;
     await page.locator('#startSecond').click();
    }else{
     // Bypass only the local synthetic checkpoint setup, not the real renderer.
     await page.waitForFunction(()=>!!window.YKExamAccess&&!!window.YKExamAutoSaveV761);
     await page.evaluate(async({type,endsAt})=>{
      const a=window.YKExamAutoSaveV761;
      a.activate=async()=>({endsAt,snapshot:null,resumed:false});
      a.save=()=>{};a.flush=()=>{};a.onConflict=()=>{};a.deadlineChanged=()=>{};
      if(type.startsWith('jlpt_'))window.YKNativeJLPTV750.start(type,()=>{}, {endsAt,snapshot:null});
      else if(['truck','taxi','bus'].includes(type))window.YeKunExam._originalStart(type,{endsAt});
      else await window.YKExamAccess.requestStart(type);
     },{type,endsAt});
    }
    const selector=second?'#examView.open':'#examPanel.active';
    await page.locator(selector).waitFor({state:'visible'});
    await page.waitForFunction(()=>!document.body.classList.contains('yk-start-scroll-active'));
    await page.waitForFunction(()=>!document.body.classList.contains('yk-v7898-safe-scroll'));
    await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
    const measure=()=>page.evaluate(sel=>{
      const p=document.querySelector(sel),bar=p.querySelector('.exam-toolbar,.yk-native-bar,.examtoolbar');
      const shell=p.querySelector('.exam-shell,.yk-native-v750')||p;
      const sc=document.scrollingElement;
      const nav=document.querySelector('#yk-mobile-nav');
      const spacer=document.querySelector('.yk-mobile-nav-space');
      const r=shell.getBoundingClientRect(),t=bar?.getBoundingClientRect();
      return {gap:t?t.top-r.top:null,tail:Math.max(0,sc.scrollHeight-Math.max(innerHeight,r.bottom+scrollY)),overflow:sc.scrollWidth-innerWidth,navHidden:!nav||getComputedStyle(nav).display==='none',spacer:spacer?.getBoundingClientRect().height||0,bodyPadding:getComputedStyle(document.body).paddingBottom,scrollHeight:sc.scrollHeight,viewport:innerHeight};
    },selector);
    const before=await measure();
    assert(before.gap!==null&&before.gap>=-2&&before.gap<=20,'toolbar gap '+JSON.stringify(before));
    assert(before.tail<=45,'trailing scroll '+JSON.stringify(before));
    assert(before.overflow<=1&&before.navHidden&&before.spacer<=1,'viewport/dock '+JSON.stringify(before));
    await page.evaluate(()=>window.scrollTo({top:999999,behavior:'instant'}));
    const after=await measure();
    assert(after.tail<=45,'tail at bottom '+JSON.stringify(after));
    console.log('PASS',type,width,height,JSON.stringify(before));
   }catch(e){failures.push(type+' '+width+': '+e.message);console.error('FAIL',type,width,e.stack);}
   finally{await ctx.close()}
  }
 }finally{await browser.close()}
 assert.deepEqual(failures,[]);
})().catch(e=>{console.error(e);process.exitCode=1});
