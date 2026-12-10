"""Offline Chromium dashboard check. No hosted URLs, real accounts or outbound email."""
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from pathlib import Path
from threading import Thread
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, expect
import os

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args): pass
    def copyfile(self, source, outputfile):
        try: super().copyfile(source, outputfile)
        except (BrokenPipeError, ConnectionResetError): pass

dist = Path('dist').resolve()
assert (dist/'admin-dashboard.html').exists()
assert 'emailalert1' in (dist/'admin-dashboard.html').read_text()
server = ThreadingHTTPServer(('127.0.0.1', 0), partial(Quiet, directory=str(dist)))
Thread(target=server.serve_forever, daemon=True).start()
base=f'http://127.0.0.1:{server.server_port}'
pending={'id':42,'payer_name':'Synthetic Only','user_email':'qa@example.invalid','plan_code':'month','amount_yen':2000,'status':'pending','bank_key':'qa','transfer_date':'2026-12-06'}

def check(browser,width,role='admin',personal=False):
    ctx=browser.new_context(viewport={'width':width,'height':844},service_workers='block')
    state={'calls':0,'mode':'review','unexpected_write':False}
    def route(r):
        if not r.request.url.startswith(base+'/'): return r.abort()
        path=urlparse(r.request.url).path
        if path=='/assets/identity.bundle.js':
            return r.fulfill(content_type='application/javascript',body="window.YKIdentity={getUser:async()=>({id:'synthetic',email:'qa@example.invalid'}),handleCallback:async()=>null};window.dispatchEvent(new Event('yk-identity-ready'));")
        if path.startswith('/.netlify/functions/'):
            if r.request.method != 'GET': state['unexpected_write']=True; return r.fulfill(status=405)
            ep=path.split('/')[-1]
            if ep=='exam-status':return r.fulfill(json={'authenticated':True,'email':'qa@example.invalid','roles':['admin'] if role=='admin' else [],'student':None,'paid':None,'pendingPayment':None,'freeUsedTypes':[]})
            if ep=='exam-admin-overview':return r.fulfill(json={'attempts':{'total':0,'submitted':0},'payments':{'approved':0,'rejected':0}})
            if ep=='exam-admin-payments':return r.fulfill(json={'payments':[pending]})
            if ep=='exam-admin-customer-email-status':
                state['calls']+=1
                if state['mode']=='unavailable':return r.fulfill(status=503,json={'error':'SECRET must never render'})
                if state['mode']=='disabled':return r.fulfill(json={'config':'disabled','inspected':False,'counts':None,'issues':[]})
                if state['mode']=='healthy':return r.fulfill(json={'config':'active','inspected':True,'counts':{'review':0,'stale':0,'retry':0,'inFlight':0},'issues':[]})
                return r.fulfill(json={'config':'active','inspected':True,'counts':{'review':1,'stale':1,'retry':2,'inFlight':0},'issues':[{'requestId':'42','kind':'approved','reason':'oauth'},{'requestId':'43','kind':'received','reason':'stale'}]})
            return r.fulfill(status=404,json={'error':'not used in this fixture'})
        return r.continue_()
    ctx.route('**/*', route)
    p=ctx.new_page();p.clock.install()
    try:
        p.goto(base+'/admin-dashboard.html'+('?view=personal' if personal else ''),wait_until='domcontentloaded')
        if role!='admin' or personal:
            if role!='admin':p.wait_for_url('**/member-dashboard.html')
            p.wait_for_function("document.body.dataset.dashboardView==='personal'")
            assert p.locator('#ykCustomerEmailHealth').count()==0
            assert state['calls']==0
            print('PASS: no alert API use in',role,'personal',personal)
            return
        el=p.locator('#ykCustomerEmailHealth');summary=p.locator('#ykEmailHealthStatus');btn=p.locator('#ykRefreshEmailHealth');
        expect(el).to_be_visible(timeout=15000);expect(summary).to_contain_text('2 email event(s) need admin review');expect(summary).to_contain_text('Request #42');expect(summary).to_contain_text('Google OAuth');expect(summary).to_contain_text('Request #43')
        assert p.locator('#ykCustomerEmailHealth').evaluate('el => el.scrollWidth <= el.clientWidth + 1'), width
        p.locator('a[href="#yk7912Payments"]').click();expect(p.locator('#paymentList')).to_contain_text('Synthetic Only')
        assert p.locator('#paymentList button[data-action="approve"]').count()==1
        state['mode']='unavailable';btn.click();expect(summary).to_contain_text('Email status unavailable');assert 'SECRET' not in summary.inner_text();expect(p.locator('#paymentList')).to_contain_text('Synthetic Only')
        state['mode']='disabled';btn.click();expect(summary).to_contain_text('Email ledger not inspected');expect(summary).to_contain_text('Email sending is disabled')
        state['mode']='healthy';btn.click();expect(summary).to_contain_text('No recorded email failures');assert 'guarantee inbox delivery' in summary.inner_text()
        before=state['calls'];state['mode']='review';p.clock.fast_forward(121000);expect(summary).to_contain_text('2 email event(s) need admin review');assert state['calls']>before
        assert not state['unexpected_write'];print('PASS:',width,'px admin view, alert refresh/auto-poll, error isolation, payment panel, no writes')
    finally:ctx.close()

try:
    with sync_playwright() as p:
        b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE') or None,headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
        try:
            check(b,390);check(b,1280);check(b,390,'member');check(b,390,'admin',True)
        finally:b.close()
finally:server.shutdown()
