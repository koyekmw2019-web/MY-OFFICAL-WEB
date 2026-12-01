"""Local-only integration smoke using production-built UI and synthetic API contracts.
Run after npm run build. Requires Python Playwright and Chromium. No external requests.
Checks actual Start, answer, checkpoint, same-page close, reload, Resume and submit
(non-JLPT) or section advance (JLPT). Does not emulate real Identity or DB.
"""
from playwright.sync_api import sync_playwright
from pathlib import Path
import json, datetime, urllib.parse, mimetypes, re, os
root=Path('dist').resolve()
origin='http://127.0.0.1:8765/'
bank=json.loads(re.search(r'<script[^>]*id="questionData"[^>]*>(.*?)</script>',(root/'mock-second-license.html').read_text(),re.S).group(1))
refs=[q['id'] for q in bank['originalItems'][:90]]+[q['id'] for q in bank['illustrations'][:5]]
scene={q['id']:[0,1,2] for q in bank['illustrations'][:5]}
now=datetime.datetime.now(datetime.timezone.utc)
types=['truck','taxi','bus','maintenance','car','motorcycle','moped','ordinary_second','jlpt_n1','jlpt_n2','jlpt_n3','jlpt_n4','jlpt_n5']
def endpoint(t):return 'mock-second-license.html' if t=='ordinary_second' else f'exams/{t}.html'
def selector(t):return '#startSecond' if t=='ordinary_second' else f'[data-exam-v728="{t}"]'
class Mock:
 def __init__(self,role='admin'):
  self.role=role;self.attempt=None;self.cp=None;self.posts=[];self.start_count=0;self.errors=[];self.dialogs=[];self.seq=0;self.stale_once=False
 def route(self,r):
  u=urllib.parse.urlsplit(r.request.url)
  if not r.request.url.startswith(origin):return r.abort()
  name=u.path
  if name=='/assets/identity.bundle.js':
   user=None if self.role=='guest' else {'id':'synthetic','email':'qa@example.invalid','roles':['admin'] if self.role=='admin' else []}
   return r.fulfill(content_type='application/javascript',body='window.YKIdentity={getUser:async()=>('+json.dumps(user)+'),onAuthStateChange:()=>{},on:()=>{},getSession:async()=>null,logout:async()=>{}};')
  if '/.netlify/functions/' in name:
   name=name.split('/')[-1];method=r.request.method
   def respond(d,status=200):r.fulfill(status=status,json=d)
   if method=='POST':
    data=r.request.post_data_json;self.posts.append((name,data))
   if self.role=='guest':return respond({'error':'unauthorized'},401)
   if name=='exam-status':
    return respond({'authenticated':True,'email':'qa@example.invalid','roles':['admin'] if self.role=='admin' else [],'student':{'class_name':'QA','expire_date':'2027-01-01'} if self.role=='student' else None,'linkedStudent':{'class_name':'QA','expire_date':'2027-01-01'} if self.role=='student' else None,'paid':{'expires_at':'2027-01-01'} if self.role=='paid' else None,'freeUsedTypes':[]})
   if name=='exam-my-activity':return respond({'attempts':[self.attempt] if self.attempt else [],'payments':[]})
   if name=='exam-access':
    t=data['examType']
    active=self.attempt and self.attempt['status']=='started'
    if active and t!=self.attempt['exam_type']:return respond({'allowed':False,'reason':'resume_other','resumeType':self.attempt['exam_type']},409)
    if not active:
     self.seq+=1;self.start_count+=1
     self.attempt={'id':100+self.seq,'exam_type':t,'access_mode':self.role,'status':'started','started_at':now.isoformat()}
     duration={'ordinary_second':50,'car':50,'moped':30,'motorcycle':50,'jlpt_n1':110,'jlpt_n2':105,'jlpt_n3':30,'jlpt_n4':25,'jlpt_n5':20}.get(t,80)
     self.cp={'ok':True,'attemptId':100+self.seq,'type':t,'phase':0,'endsAt':(now+datetime.timedelta(minutes=duration)).isoformat(),'version':0,'snapshot':None,'savedAt':None}
    return respond({'allowed':True,'mode':self.role,'attemptId':self.attempt['id'],'resumed':bool(active)})
   if name=='exam-checkpoint':
    if not self.cp:return respond({'error':'Attempt not found'},404)
    if method=='GET':
     if self.attempt['status']!='started':return respond({'error':'Attempt already finished'},409)
     if self.stale_once:
      self.stale_once=False;return respond({**self.cp,'snapshot':None,'savedAt':None,'version':0})
     return respond(self.cp)
    if data['attemptId']!=self.attempt['id'] or data['baseVersion']!=self.cp['version']:return respond({'error':'stale_checkpoint',**self.cp},409)
    phase=data['phase'];assert self.cp['phase']<=phase<=self.cp['phase']+1
    assert data['snapshot']['type']==self.attempt['exam_type']
    if phase>self.cp['phase']:self.cp['endsAt']=(now+datetime.timedelta(minutes=35)).isoformat()
    self.cp.update(phase=phase,snapshot=data['snapshot'],version=self.cp['version']+1,savedAt=now.isoformat())
    return respond({k:v for k,v in self.cp.items() if k!='type'})
   if name=='ordinary-second-start':return respond({'bankVersion':bank['version'],'refs':refs,'sceneOrder':scene,'endsAt':self.cp['endsAt']})
   if name=='exam-attempt-submit':
    assert self.cp and self.cp['savedAt'] and data['attemptId']==self.attempt['id']
    self.attempt.update(status='submitted',score=data.get('score',1),passed=False,score_verified=True,submitted_at=now.isoformat());return respond({'ok':True,'scoreVerified':True,'passed':False,'score':data.get('score',1)})
   if name=='ordinary-second-review':return respond({'score':1,'passed':False,'wrong':[]})
   return respond({})
  f=root/(name.lstrip('/') or 'index.html')
  if f.is_file():return r.fulfill(path=str(f),content_type=mimetypes.guess_type(f)[0] or 'application/octet-stream')
  return r.fulfill(status=404,body='not found')
 def setup(self,c):
  c.route('**/*',self.route)
  p=c.new_page();p.on('pageerror',lambda e:self.errors.append(str(e)))
  p.on('dialog',lambda d:(self.dialogs.append(d.message),d.accept()))
  p.add_init_script("""localStorage.setItem('yk_lang','my');localStorage.setItem('yk_ui_theme','dark'); if(!window.speechSynthesis)window.speechSynthesis={getVoices:()=>[],speak:()=>{},cancel:()=>{},addEventListener:()=>{}}; if(!window.SpeechSynthesisUtterance)window.SpeechSynthesisUtterance=function(){};""")
  return p
def expect(p,selector,timeout=8000):return p.locator(selector).first.wait_for(state='visible',timeout=timeout)
def wait(p,fn,timeout=8000):p.wait_for_function(fn,timeout=timeout)
def check(p,m,t):
 p.goto(origin+endpoint(t),wait_until='domcontentloaded');expect(p,'.yk-start-metrics')
 wait(p,'''()=>document.querySelector('.yk-start-card button[data-yk-resume=false]') && !document.querySelector('.yk-start-card button[data-yk-resume=false]').innerText.includes('/')''')
 if t=='ordinary_second':
  toggle=p.locator('#furiganaToggleV7');assert toggle.get_attribute('aria-checked')=='true';toggle.click();assert toggle.get_attribute('aria-checked')=='false'
 p.locator(selector(t)).click()
 live='#examView.open' if t=='ordinary_second' else '#examPanel.active'
 expect(p,live);wait(p,"()=>!document.body.classList.contains('yk-start-scroll-active')")
 answer=('[data-choice]' if t=='ordinary_second' or t.startswith('jlpt') else '[data-v]' if t in ('truck','taxi','bus') else '[data-ma-v]' if t=='maintenance' else '[data-va]')
 if t=='ordinary_second': answer='#examView '+answer
 else:answer='#examPanel '+answer
 expect(p,answer)
 if t=='ordinary_second':
  assert not p.locator('#rubyToggle').is_checked();assert p.locator('#examView .qtext rt').count()==0
  p.locator('#rubyToggle').check();assert p.locator('#examView .qtext rt').count()>0
  p.locator('#rubyToggle').uncheck();assert p.locator('#examView .qtext rt').count()==0
 p.locator(answer).first.click()
 if t in ('truck','ordinary_second'):p.locator('#examBookmarkV7').click()
 if t=='ordinary_second':assert p.locator('#examBookmarkV7').get_attribute('aria-pressed')=='true'
 p.wait_for_timeout(700)
 assert m.cp and m.cp['snapshot'] and m.cp['version']>0,(t,'no checkpoint')
 snap=m.cp['snapshot'];assert m.start_count==1
 # Link back to intro via live exam close when available; no extra API write until resume.
 close='#closeExam' if t=='ordinary_second' else '[data-quit]' if t.startswith('jlpt') else '#examClose' if t in ('truck','taxi','bus') else '#maintenanceClose' if t=='maintenance' else '#licenseClose'
 if t=='truck':m.stale_once=True # emulate read before the last autosave commits
 p.locator(close).first.click()
 # JLPT's quit may navigate away, so refresh dedicated route if necessary.
 wait(p,f'''()=>document.querySelector('{selector(t)}')?.dataset.ykResume==='true' ''')
 close_status=p.locator(selector(t)).get_attribute('data-yk-resume')
 assert close_status=='true',(t,'same-page close did not refresh Resume status')
 if t=='ordinary_second':assert p.locator('#furiganaToggleV7').get_attribute('aria-checked')=='false'
 if t=='ordinary_second':
  p.locator('#examBookmarkListBtnV7').click();expect(p,'#examHistoryPanelV7 .yk-second-tool-item');p.locator('#examBookmarkListBtnV7').click()
 if t=='truck':
  p.locator('#examBookmarkListBtnV7').click();expect(p,'#examHistoryPanelV7.open .history-item-v7');
 # Validate after actual reload, not a new attempt.
 p.goto(origin+endpoint(t),wait_until='domcontentloaded');expect(p,'.yk-start-metrics');wait(p,f'''()=>document.querySelector('{selector(t)}')?.dataset.ykResume==='true' ''')
 if t=='ordinary_second':
  assert p.locator('#furiganaToggleV7').get_attribute('aria-checked')=='false';p.locator('#furiganaToggleV7').click();assert p.locator('#furiganaToggleV7').get_attribute('aria-checked')=='true'
 p.locator(selector(t)).click();expect(p,live);expect(p,answer)
 if t=='ordinary_second':assert p.locator('#rubyToggle').is_checked() and p.locator('#examView .qtext rt').count()>0
 assert m.start_count==1,(t,'duplicate attempt')
 assert p.locator(answer+'.selected').count()>=1,(t,'answer not restored',snap)
 assert not p.evaluate("document.body.classList.contains('yk-start-scroll-active')")
 # Test successful POST on all non-JLPT modes via final question. JLPT phase advancement verified separately.
 if t=='ordinary_second':
  assert p.locator('#examBookmarkV7').get_attribute('aria-pressed')=='true'
  p.locator('#submitExam').click();expect(p,'#reviewToggle');assert m.attempt['status']=='submitted'
  p.goto(origin+endpoint(t),wait_until='domcontentloaded');expect(p,'.yk-start-metrics');p.locator('#examHistoryBtnV7').click();expect(p,'#examHistoryPanelV7 .yk-second-score-item');assert '1/100' in p.locator('#examHistoryPanelV7').inner_text()
 elif not t.startswith('jlpt'):
  nxt='#examNext' if t in ('truck','taxi','bus') else '#maintenanceNext' if t=='maintenance' else '#licenseNext'
  sub='#examSubmit' if t in ('truck','taxi','bus') else '#maintenanceSubmit' if t=='maintenance' else '#licenseSubmit'
  # exercise actual navigation handlers quickly without 95 pointer animations.
  p.evaluate('''sel=>{for(let i=0;i<120;i++){const el=document.querySelector(sel);if(!el)break;el.click()}}''',nxt)
  expect(p,sub);p.locator(sub).click()
  expect(p,'[data-yk763-server-status]');assert m.attempt['status']=='submitted'
  if t=='truck':
   p.goto(origin+endpoint(t),wait_until='domcontentloaded');expect(p,'.yk-start-metrics');p.locator('#examHistoryBtnV7').click();expect(p,'#examHistoryPanelV7.open .history-item-v7')
 else:
  p.locator('[data-advance]').last.click()
  wait(p,"()=>document.querySelector('.yk-native-steps')!==null")
  p.wait_for_timeout(1000);assert m.cp['phase']==1,(t,'JLPT phase did not advance')
 assert not m.errors,(t,m.errors)
 print('PASS',t,'start/save/resume/'+('phase advance' if t.startswith('jlpt') else 'submit'),'close immediately advertised resume:',close_status,'writes',len(m.posts),flush=True)
 return close_status

def routing(browser):
 for role in ('guest','student','paid','admin'):
  c=browser.new_context(viewport={'width':390,'height':844},service_workers='block')
  m=Mock(role);p=m.setup(c)
  try:
   p.goto(origin+endpoint('truck'),wait_until='domcontentloaded');expect(p,'.yk-start-metrics')
   wait(p,f"""()=>document.querySelector('.yk-approved-access')?.dataset.ykAccessState==='{role}'""")
   # The directory remains original and displays its account card.
   p.locator('#yk-mobile-nav [data-tab="exam"]').click();p.wait_for_url('**/mock-exams.html')
   assert not p.locator('body').evaluate("(e)=>e.classList.contains('yk-exam-start-ui')")
   expect(p,'.exam-v728-access')
   p.goto(origin+endpoint('truck'),wait_until='domcontentloaded');expect(p,'.yk-start-metrics')
   if role=='guest':
    p.locator(selector('truck')).click();p.wait_for_url('**/login.html?return=*')
   else:
    p.locator('#yk-mobile-nav [data-tab="account"]').click()
    target={'student':'student','paid':'member','admin':'admin'}[role]
    p.wait_for_url('**/'+target+'-dashboard.html*')
    expect(p,'.yk7912-tiles')
   assert not m.posts,(role,'unexpected writes',m.posts)
   assert not m.errors,(role,m.errors)
   print('PASS role routing',role,flush=True)
  finally:c.close()

with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_EXECUTABLE') or None,args=['--no-sandbox'])
 allres=[]
 for t in types:
  c=b.new_context(viewport={'width':390,'height':844},service_workers='block')
  m=Mock();p=m.setup(c)
  try:allres.append([t,'PASS',check(p,m,t)])
  except Exception as e:
   print('FAIL',t,str(e)[:800], 'alerts',m.dialogs[-3:],'errors',m.errors[-3:],flush=True);allres.append([t,'FAIL',str(e)[:500]])
  finally:c.close()
 routing(b)
 print('TOTAL',allres,flush=True)
 b.close()
 if any(row[1]=='FAIL' for row in allres):raise SystemExit(1)

