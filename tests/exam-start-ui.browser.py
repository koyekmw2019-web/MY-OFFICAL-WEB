"""Local-only Chromium regression suite. Run after npm run build with Python Playwright.
The synthetic Identity/API responses never leave the browser. No live backend or auth.
Set CHROMIUM_EXECUTABLE for a locally installed Chromium binary.
"""
from playwright.sync_api import sync_playwright
import json, pathlib, datetime, mimetypes, urllib.parse, os
routes=['truck','taxi','bus','maintenance','car','motorcycle','moped','jlpt_n1','jlpt_n2','jlpt_n3','jlpt_n4','jlpt_n5','ordinary_second']
now=datetime.datetime.now(datetime.timezone.utc)
def endpoint(type):
 return '/mock-second-license.html' if type=='ordinary_second' else '/mock-exams.html' if type=='center' else '/exams/'+type+'.html'
def check_scroll_end(page, typ):
 # The document never drifts under the dock. Overflow is limited to real content.
 page.wait_for_function("document.body.classList.contains('yk-start-scroll-active')")
 result=page.evaluate('''() => {
  const port=document.querySelector('body > .wrap, main.site-main');
  const nav=document.querySelector('#yk-mobile-nav');
  const last=[...document.querySelectorAll('.yk-start-card,.intro-frame,.yk-start-notice,#yk-second-api-status,#yk-second-login-link')]
   .filter(e=>!e.hidden&&e.getBoundingClientRect().width>0&&getComputedStyle(e).display!=='none');
  const end=()=>Math.max(...last.map(e=>e.getBoundingClientRect().bottom));
  port.scrollTop=0;window.scrollTo(0,99999);
  const naturalEnd=end(),max=Math.max(0,port.scrollHeight-port.clientHeight);
  port.scrollTop=99999;
  const out={max,scroll:port.scrollTop,root:document.scrollingElement.scrollTop,rootMax:document.scrollingElement.scrollHeight-document.scrollingElement.clientHeight,
   end:end(),naturalEnd,portBottom:port.getBoundingClientRect().bottom,navTop:nav.getBoundingClientRect().top};
  port.scrollTop=0;window.scrollTo(0,0);return out;
 }''')
 assert result['root']==0 and result['rootMax']<=1,(typ,'root scroll',result)
 assert result['portBottom']<=result['navTop']+1,(typ,'nav overlap',result)
 assert result['end']<=result['navTop']+1,(typ,'last content behind dock',result)
 if result['naturalEnd']<=result['portBottom']-12:
  assert result['max']<=1,(typ,'unnecessary scroll',result)
 if result['max']>1:
  assert result['navTop']-result['end']<=24,(typ,'trailing blank scroll',result)
 return result

def outcome(page, typ, role, mode, width, theme):
 errors=[]; posts=[]
 def intercept(route):
  url=route.request.url
  if not url.startswith('http://127.0.0.1:8765/'):
   route.abort();return
  if '/assets/identity.bundle.js' in url:
   user=None if role=='guest' else {'id':'synthetic','email':'qa@example.invalid','roles':['admin'] if role=='admin' else []}
   route.fulfill(content_type='application/javascript',body='window.YKIdentity={getUser:async()=>('+json.dumps(user)+'),onAuthStateChange:()=>{},on:()=>{},getSession:async()=>null};')
  elif '/.netlify/functions/' in url:
   name=url.split('/.netlify/functions/')[1]
   if route.request.method!='GET':posts.append(name);route.fulfill(status=409,json={'reason':'resume_other','resumeType':'taxi'});return
   if name=='exam-status':
    status={'authenticated':True,'email':'qa@example.invalid','roles':['admin'] if role=='admin' else [],'student':{'class_name':'QA','expire_date':'2027-01-01'} if role=='student' else None,'paid':{'expires_at':'2027-01-01'} if role=='paid' else None,'freeUsedTypes':[]}
    route.fulfill(status=503 if role=='error' else 401 if role=='guest' else 200,json=status)
   elif name=='exam-my-activity':
    atype='taxi' if typ!='taxi' else 'truck'
    selected=typ if mode in ('same','expired','partial') and typ!='center' else atype
    rows=[] if mode in ('none','conflict') else [{'id':123,'exam_type':selected,'access_mode':'free','status':'started','started_at':now.isoformat()}]
    route.fulfill(status=401 if role=='guest' else 200,json={'attempts':rows,'payments':[]})
   elif name.startswith('exam-checkpoint?'):
    atype='taxi' if typ!='taxi' else 'truck'
    selected=typ if mode in ('same','expired','partial') and typ!='center' else atype
    engine='jlpt' if selected.startswith('jlpt') else 'driving' if selected in ('truck','taxi','bus') else 'license'
    answers=[True,False]+[[True,None,False]]+[None]*92 if selected=='ordinary_second' else [True,False]+[None]*48
    route.fulfill(status=503 if mode=='partial' else 200,json={'ok':True,'attemptId':123,'type':selected,'phase':1 if engine=='jlpt' else 0,'endsAt':(now+datetime.timedelta(minutes=-2 if mode=='expired' else 40)).isoformat(),'savedAt':now.isoformat(),'snapshot':{'type':selected,'engine':engine,'answers':answers}})
   else:route.fulfill(status=200,json={})
  else:
   path=urllib.parse.urlsplit(url).path.lstrip('/') or 'index.html'
   file=pathlib.Path(os.getenv('YK_DIST','dist'))/path
   if file.is_file():route.fulfill(path=str(file),content_type=mimetypes.guess_type(file)[0] or 'application/octet-stream')
   else:route.fulfill(status=404,body='Not found')
 page.route('**/*',intercept)
 page.on('pageerror',lambda err:errors.append(str(err)))
 page.add_init_script(f"localStorage.setItem('yk_lang','my');localStorage.setItem('yk_ui_theme','{theme}');")
 page.goto('http://127.0.0.1:8765'+endpoint(typ),wait_until='domcontentloaded')
 page.evaluate("(theme)=>document.documentElement.setAttribute('data-yk-ui-theme',theme)", theme)
 page.wait_for_selector('.yk-start-metrics',timeout=15000)
 if typ not in ('ordinary_second',):
  expected='guest' if role=='guest' else 'error' if role=='error' else role
  page.wait_for_function("(expected)=>document.querySelector('.yk-approved-access')?.dataset.ykAccessState===expected",arg=expected,timeout=16000)
 if role not in ('guest','error') and mode=='same' and typ!='center':
  page.wait_for_selector('[data-yk-resume=true]',timeout=12000)
 if role not in ('guest','error') and mode=='other':
  page.wait_for_selector('.yk-start-notice:not([hidden])',timeout=12000)
 page.wait_for_timeout(150)
 # all cards fit the viewport and no horizontal page overflow
 res=page.evaluate("""() => {
 const els=[...document.querySelectorAll('.yk-start-card')].filter(e=>e.getBoundingClientRect().width>0);
 const launch=[...document.querySelectorAll('.yk-start-card .exam-launch-v728,#startSecond')].filter(e=>e.getBoundingClientRect().width>0);
 return {width:document.documentElement.scrollWidth,viewport:innerWidth,cards:els.length,cardBounds:els.map(e=>{let r=e.getBoundingClientRect();return [r.left,r.right,r.top,r.bottom]}),ctas:launch.map(e=>e.getBoundingClientRect().height),notices:[...document.querySelectorAll('.yk-start-notice:not([hidden])')].length,green:[...document.querySelectorAll('[data-yk-resume=true]')].length,access:!!document.querySelector('.exam-v728-access')?.getBoundingClientRect().width,toolbar:document.querySelector('.exam-feature-row-v7')?.getBoundingClientRect().width,metric:document.querySelector('.yk-start-metrics')?.innerText,progress:document.querySelector('.yk-start-resume-info:not([hidden])')?.innerText}
 }""")
 assert res['width']<=width+1,(typ,role,mode,width,theme,'overflow',res)
 assert res['cards']==1,(typ,'cards',res)
 assert all(r[0]>=-1 and r[1]<=width+1 for r in res['cardBounds']),(typ,'bounds',res)
 assert all(h>=59.25 for h in res['ctas']),(typ,'CTA',res)
 assert not posts,(typ,'unexpected POST',posts)
 if width<=720:
  res['scroll']=check_scroll_end(page,typ)
  assert res['cardBounds'][0][3]-res['cardBounds'][0][2]>=395 or page.viewport_size['height']<=660,(typ,'card too compressed',res)
  launch=page.locator('#startSecond' if typ=='ordinary_second' else '[data-exam-v728='+typ+']')
  launch.scroll_into_view_if_needed()
  assert launch.evaluate('(el)=>{const r=el.getBoundingClientRect();let x=r.left+r.width/2,y=r.top+r.height/2;return x>=0&&y>=0&&y<innerHeight&&el.contains(document.elementFromPoint(x,y));}'),(typ,'CTA is occluded')
  page.evaluate("document.querySelector('body > .wrap, main.site-main').scrollTop=0;window.scrollTo(0,0)")
 if typ not in ('ordinary_second','center'):
  assert res['access']==(role not in ('admin','student','paid')),(role,res)
 if typ!='center':
  for id in ('furiganaToggleV7','examHistoryBtnV7','examBookmarkListBtnV7'):
   assert page.locator('#'+id).is_visible(),(typ,'missing toolbar control',id)
  row=page.evaluate('''()=>['furiganaToggleV7','examHistoryBtnV7','examBookmarkListBtnV7'].map(id=>{const r=document.getElementById(id).getBoundingClientRect();return [r.x,r.y,r.width,r.height]})''')
  assert max(r[1] for r in row)-min(r[1] for r in row)<2,(typ,'toolbar wrapping',row)
  assert max(r[2] for r in row)-min(r[2] for r in row)<2,(typ,'toolbar unequal widths',row)
  toggle=page.locator('#furiganaToggleV7'); assert toggle.is_visible(),(typ,'missing start switch'); before=toggle.get_attribute('aria-checked'); assert before in ('true','false'),(typ,'no switch semantics',before)
  toggle.scroll_into_view_if_needed();toggle.click();page.wait_for_function('(old)=>document.querySelector("#furiganaToggleV7").getAttribute("aria-checked")!==old',arg=before)
  if typ=='ordinary_second':
   page.locator('#examHistoryBtnV7').click();page.wait_for_selector('#examHistoryPanelV7:not([hidden])')
   page.wait_for_function("()=>!document.querySelector('#examHistoryPanelV7').innerText.includes('ရယူနေပါသည်')")
   page.locator('#examHistoryBtnV7').click();assert page.locator('#examHistoryPanelV7').is_hidden()
   page.locator('#examBookmarkListBtnV7').click();assert page.locator('#examHistoryPanelV7').is_visible()
   page.locator('#examBookmarkListBtnV7').click();assert page.locator('#examHistoryPanelV7').is_hidden()
  if typ=='truck' and width==390 and theme=='dark' and role=='admin' and mode=='none':
   page.screenshot(path='truck.png',full_page=False)
 if mode=='conflict':
  page.locator('#startSecond' if typ=='ordinary_second' else '[data-exam-v728='+typ+']').click()
  page.wait_for_selector('.yk-start-notice:not([hidden])',timeout=8000)
  assert posts==['exam-access'],(typ,posts)
  if width<=720: check_scroll_end(page,typ)
 if role not in ('guest','error') and typ!='center':
  assert res['green']==int(mode=='same'),(typ,mode,res)
  assert res['notices']==int(mode=='other'),(typ,mode,res)
 if typ=='ordinary_second' and width==390 and theme=='dark' and mode=='other':
  page.screenshot(path='second.png',full_page=False)
 if typ=='jlpt_n5' and width==390 and theme=='dark':
  page.screenshot(path='jlpt.png',full_page=False)
 if width<=720 and role=='admin' and mode=='none':
  page.evaluate("document.body.classList.add('menu-open')")
  page.wait_for_function("!document.body.classList.contains('yk-start-scroll-active')")
  page.evaluate("document.body.classList.remove('menu-open')")
  page.wait_for_function("document.body.classList.contains('yk-start-scroll-active')")
  if typ=='ordinary_second':
   page.evaluate("document.querySelector('#examIntro').hidden=true")
   page.wait_for_function("!document.body.classList.contains('yk-start-scroll-active')")
   page.evaluate("document.querySelector('#examIntro').hidden=false")
  else:
   page.evaluate("document.querySelector('#examPanel').classList.add('active')")
   page.wait_for_function("!document.body.classList.contains('yk-start-scroll-active')")
   page.evaluate("document.querySelector('#examPanel').classList.remove('active')")
  page.wait_for_function("document.body.classList.contains('yk-start-scroll-active')")
 assert not errors,(typ,errors)
 return res,errors
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM_EXECUTABLE') or None,args=['--no-sandbox'])
 combinations=[(t,'admin','none',390,'dark') for t in routes]+[(t,'student','none',320,'light') for t in routes]+[(t,'paid','other',430,'dark') for t in routes]+[(t,'admin','same',360,'light') for t in routes]+[(t,'guest','none',360,'dark') for t in routes if t!='ordinary_second']+[('truck',role,mode,w,theme) for role,mode,w,theme in [('guest','none',390,'dark'),('error','none',390,'dark'),('admin','expired',390,'light'),('admin','partial',390,'dark'),('admin','none',768,'light'),('admin','none',1280,'dark')]]+[(t,'admin','other',390,'dark') for t in ('ordinary_second','truck')]+[(t,'admin','conflict',390,'dark') for t in ('ordinary_second','truck')]
 results=[];fail=[]
 for typ,role,mode,width,theme in combinations:
  height=({320:640,360:740,390:844,430:932}.get(width,900))
  context=browser.new_context(viewport={'width':width,'height':height},color_scheme=theme,service_workers='block')
  page=context.new_page()
  try:
   res,err=outcome(page,typ,role,mode,width,theme)
   print('PASS',typ,role,mode,width,theme,'errors',err[:2],flush=True);results.append([typ,role,mode,width,theme,res,err])
  except Exception as e:
   print('FAIL',typ,role,mode,width,theme,str(e)[:900],flush=True);fail.append([typ,role,mode,width,theme,str(e)])
   page.screenshot(path=f'fail-{typ}-{role}-{width}.png',full_page=False)
  finally:context.close()
 browser.close()
 pathlib.Path('mobile-results.json').write_text(json.dumps({'pass':results,'fail':fail},ensure_ascii=False,indent=2))
 print('TOTAL',len(results),'PASS',len(fail),'FAIL')
 if fail: raise SystemExit(1)

