"""Offline Chromium checkout regression. Synthetic account, quote and receipt.
No external traffic, no hosted app, no real transfers or DB writes."""
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from functools import partial
from threading import Thread
from urllib.parse import urlparse
from datetime import datetime, timedelta, timezone
import json, os
from playwright.sync_api import sync_playwright
DIST=Path('dist').resolve()
assert (DIST/'mock-exams.html').exists()
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass
    def copyfile(self,source,outputfile):
        try: super().copyfile(source,outputfile)
        except (BrokenPipeError,ConnectionResetError): pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(DIST)))
Thread(target=server.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{server.server_port}'
prices={'week':1000,'month':2000,'3months':3000,'year':5000}
amounts={'week':30000,'month':60000,'3months':90000,'year':150000}
dest={'bank':'CB Pay','key':'cb-pay-mmk','currency':'MMK','type':'Digital Account','holder':'QA TEST ONLY — DO NOT TRANSFER','phone':'09000000000','number':'0000-0000-0000-0000'}
def stamp(dt): return dt.isoformat().replace('+00:00','Z')
def check(width,lang,theme,plan,mode,b):
    ctx=b.new_context(viewport={'width':width,'height':844},service_workers='block')
    ctx.add_init_script(f"localStorage.setItem('yk_lang',{json.dumps(lang)});localStorage.setItem('yk_ui_theme',{json.dumps(theme)})")
    state={'available':mode!='jp-only','fail':mode=='unavailable','quote_calls':0,'bank_calls':0,'submit':[]}
    errors=[]
    def route(r):
        p=urlparse(r.request.url).path
        if not r.request.url.startswith(base+'/'): return r.abort()
        if p=='/assets/identity.bundle.js':
            return r.fulfill(content_type='application/javascript',body="window.YKIdentity={getUser:async()=>({id:'qa-member',email:'qa@example.invalid',roles:[]}),handleCallback:async()=>null};window.dispatchEvent(new Event('yk-identity-ready'));")
        if p.startswith('/.netlify/functions/'):
            ep=p.split('/')[-1]
            if ep=='exam-status':return r.fulfill(json={'authenticated':True,'email':'qa@example.invalid','roles':[],'student':None,'paid':None,'pendingPayment':None,'freeUsedTypes':['truck']})
            if ep=='exam-bank-details':
                state['bank_calls']+=1
                return r.fulfill(json={'banks':[{'bank':'QA Japan Bank','holder':'QA TEST','number':'0000000','type':'Ordinary'}],'mmkAvailable':state['available'],'mmkPrices':amounts if state['available'] else None})
            if ep=='exam-payment-quote':
                state['quote_calls']+=1
                assert r.request.method=='POST'
                if state['fail']:return r.fulfill(status=503,json={'error':'QA payment details unavailable'})
                k=r.request.post_data_json['plan']; now=datetime.now(timezone.utc)
                quote={'id':'qa-only','plan':k,'currency':'MMK','amountYen':prices[k],'amountMMK':amounts[k],'source':'YKOC Fixed','priceVersion':'2026-12-01-fixed-v1','issuedAt':int(now.timestamp()*1000),'expiresAt':int((now+timedelta(minutes=30)).timestamp()*1000)}
                return r.fulfill(json={'quote':quote,'destination':dest,'token':'QA-SIMULATED-TOKEN'})
            if ep=='exam-payment-submit':
                state['submit'].append(r.request.post_data)
                return r.fulfill(json={'ok':True,'paymentId':12345,'status':'pending'})
            return r.fulfill(status=404,json={'error':'not mocked'})
        return r.continue_()
    ctx.route('**/*',route);p=ctx.new_page();p.on('pageerror',lambda e:errors.append(str(e)))
    try:
        p.goto(base+'/mock-exams.html',wait_until='domcontentloaded')
        p.wait_for_function('!!window.YKExamAccess')
        p.wait_for_function("document.documentElement.getAttribute('data-yk-ui-theme')==="+json.dumps(theme))
        p.evaluate('window.YKExamAccess.planModal()')
        if mode!='jp-only':
            p.wait_for_function("Array.from(document.querySelectorAll('[data-mmk-plan-price]')).filter(e=>!e.hidden).length===4")
            assert p.locator('.yk88-plan-mmk').is_visible()
            for key,amount in amounts.items():
                assert f'{amount:,} MMK' in p.locator(f'[data-plan="{key}"] [data-mmk-plan-price]').inner_text()
        else:
            p.wait_for_function("document.querySelectorAll('[data-mmk-plan-price]').length===4")
            assert p.locator('.yk88-plan-mmk').is_hidden()
            assert p.locator('[data-mmk-plan-price]:visible').count()==0
        p.locator(f'#examV728Overlay [data-plan="{plan}"]').click()
        p.locator('#payBank').wait_for()
        p.wait_for_function("document.querySelector('#yk-dual-payment-css')?.sheet")
        surface=p.locator('#examV728Overlay .exam-v728-modal').evaluate("el=>getComputedStyle(el).backgroundColor")
        assert (surface=='rgb(255, 255, 255)')==(theme=='light'),surface
        if mode!='jp-only':
            p.locator('#payMMK').click()
            if mode=='unavailable':
                p.locator('#payRetryQuote').wait_for()
                assert not p.locator('#paySubmit').is_enabled()
                assert not p.locator('#copyPayAccount').count()
                state['fail']=False;p.locator('#payRetryQuote').click()
            p.locator('#copyPayAmount').wait_for()
            assert f'{amounts[plan]:,} MMK' in p.locator('#payMMKDetails').inner_text()
            assert f'{amounts[plan]:,} MMK' in p.locator('#paySelectedAmount').inner_text()
            assert 'SBI' not in p.locator('#payMMKDetails').inner_text()
            assert 'undefined' not in p.locator('#payMMKDetails').inner_text()
            assert 'QA TEST ONLY' in p.locator('#payMMKDetails').inner_text()
            assert p.locator('#paySubmit').is_enabled()
            p.evaluate("Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async v=>{window.__qaCopied=v}}})")
            p.locator('#copyPayAmount').click();assert p.evaluate('window.__qaCopied')==str(amounts[plan])
            assert p.evaluate("document.querySelector('#payMMK img').complete && document.querySelector('#payMMK img').naturalWidth>0")
            assert p.locator('#payJPDetails').is_hidden()
            before=state['quote_calls'];p.locator('#payJPY').click();assert p.locator('#payMMKDetails').is_hidden()
            p.locator('#payMMK').click();p.locator('#copyPayAmount').wait_for();assert state['quote_calls']==before
        else:
            assert not p.locator('#payMMK').count()
            assert 'QA Japan Bank' in p.locator('#payBankDetails').inner_text()
            assert state['quote_calls']==0
        assert p.evaluate("document.querySelector('#examV728Overlay .exam-v728-modal').scrollWidth <= document.querySelector('#examV728Overlay .exam-v728-modal').clientWidth+2")
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth+2")
        folder=os.environ.get('YK_PAYMENT_SCREENSHOTS')
        if folder and mode=='mmk':
            Path(folder).mkdir(exist_ok=True,parents=True)
            p.locator('#payMMKDetails').scroll_into_view_if_needed()
            p.screenshot(path=str(Path(folder)/f'{width}-{lang}-{theme}.png'),animations='disabled')
        p.locator('#payName').fill('QA TEST')
        p.locator('#payDate').fill('2026-12-01')
        p.locator('#payReceipt').set_input_files({'name':'qa.png','mimeType':'image/png','buffer':b'QA synthetic file'})
        p.locator('#paySubmit').click()
        p.locator('.pending-pill-v735').wait_for()
        assert len(state['submit'])==1
        body=state['submit'][0]
        assert ('QA-SIMULATED-TOKEN' in body)==(mode!='jp-only')
        assert ('cb-pay-mmk' in body)==(mode!='jp-only')
        assert not errors,errors
        print('PASS',width,lang,theme,plan,mode,flush=True)
    finally:ctx.close()
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE') or None,headless=True,args=['--no-sandbox'])
    for a in [(320,'my','dark','week','mmk'),(390,'my','dark','month','mmk'),(390,'ja','light','3months','mmk'),(768,'en','light','year','mmk'),(320,'my','dark','week','jp-only'),(390,'ja','light','3months','jp-only'),(1280,'en','dark','month','jp-only'),(390,'en','dark','month','unavailable')]:
        check(*a,b)
    b.close()
server.shutdown()
