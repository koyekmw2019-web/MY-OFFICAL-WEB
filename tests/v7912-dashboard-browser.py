"""Offline Chromium integration checks for generated v7.91.2 pages.
All Identity and API responses are synthetic. Non-local traffic and all API
writes are blocked. Run from repository root after npm run build.
"""
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from functools import partial
from collections import Counter
from threading import Thread
from urllib.parse import urlparse
import json, shutil, os
from playwright.sync_api import sync_playwright

DIST = Path("dist").resolve()
assert (DIST / "admin-dashboard.html").is_file()
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args): pass
    def copyfile(self, source, outputfile):
        try: super().copyfile(source, outputfile)
        except (BrokenPipeError, ConnectionResetError): pass
server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Quiet, directory=str(DIST)))
Thread(target=server.serve_forever, daemon=True).start()
BASE = f"http://127.0.0.1:{server.server_port}"
student = dict(student_code="SYN-001", name="Synthetic Learner", class_name="TRUCK", class_start="2026-01-01", expire_date="2099-01-01", access_state="active")
attempts = [dict(exam_type="truck", status="submitted", score=35, score_verified=True, passed=True, submitted_at="2026-11-25T09:00:00Z"),
            dict(exam_type="jlpt_n5", status="submitted", score=90, score_verified=True, passed=True, submitted_at="2026-11-26T09:00:00Z")]
learning = {"mistakes":[dict(exam_type="truck",question_text="Synthetic truck question",correct_answer="Synthetic answer",explanation_ja="合成説明",explanation_my="မြန်မာရှင်းလင်းချက်",missed_count=3),
                        dict(exam_type="taxi",question_text="Synthetic taxi question",correct_answer="Other answer",explanation_ja="説明",explanation_my="ရှင်းလင်းချက်",missed_count=2)],
            "announcements":[dict(title="Synthetic notice",body="Synthetic announcement",language="my",created_at="2026-11-26")], "attempts":attempts}
pass_count=0
def capture(page,name):
    folder=os.environ.get("YK7912_SCREENSHOT_DIR")
    if folder:
        Path(folder).mkdir(parents=True,exist_ok=True)
        page.screenshot(path=str(Path(folder)/(name+".png")), full_page=True, animations="disabled")
def check(label, condition):
    global pass_count
    assert condition, label
    pass_count+=1
    print("PASS",label,flush=True)
def open_section(page,section):
    locator=page.locator(f'nav.yk7912-tiles a[href="#{section}"]')
    locator.click()
    page.wait_for_function(f"document.getElementById('{section}').open")
def no_overflow(page):
    return page.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
def setup(browser, role, width=390, error=False):
    c=browser.new_context(viewport={"width":width,"height":844},service_workers="block")
    c.add_init_script("localStorage.setItem('yk_lang','en')")
    calls=Counter();writes=[];errs=[]
    status=dict(authenticated=True,email="synthetic@example.invalid",roles=["admin"] if role=="admin" else [],student=None,linkedStudent=None,paid=None,pendingPayment=None,freeUsedTypes=["truck"])
    if role=="student":status.update(student=student,linkedStudent=student)
    if role=="paid":status.update(paid={"expires_at":"2099-01-01T00:00:00Z"})
    if role=="expired-paid":status.update(linkedStudent={**student,"access_state":"expired","expire_date":"2026-01-01"},paid={"expires_at":"2099-01-01T00:00:00Z"})
    if role=="expired":status.update(linkedStudent={**student,"access_state":"expired","expire_date":"2026-01-01"})
    if role=="pending":status.update(pendingPayment={"id":1})
    if role=="scheduled":status.update(linkedStudent={**student,"access_state":"scheduled","class_start":"2099-01-01"})
    identity={"id":"synthetic-"+role,"email":status["email"],"roles":["admin"] if role=="client-admin" else status["roles"]} if role!="guest" else None
    def route(r):
        path=urlparse(r.request.url).path
        if not r.request.url.startswith(BASE+"/"):return r.abort()
        if path=="/assets/identity.bundle.js":
            return r.fulfill(content_type="application/javascript",body=f"""window.YKIdentity={{getUser:async()=>sessionStorage.getItem('logged-out')?null:{json.dumps(identity)}, logout:async()=>sessionStorage.setItem('logged-out','1'), handleCallback:async()=>null}};
window.dispatchEvent(new Event('yk-identity-ready'));""")
        if path.startswith("/.netlify/functions/"):
            endpoint=path.split("/")[-1];calls[endpoint]+=1
            if r.request.method!="GET":writes.append(endpoint);print("BLOCKED API WRITE",role,width,endpoint,flush=True);return r.fulfill(status=405,content_type="application/json",body='{"error":"blocked by test"}')
            if endpoint=="exam-status":
                return r.fulfill(status=503 if error else 200,json={"error":"Synthetic unavailable"} if error else status)
            fixtures={
                "exam-my-activity":{"attempts":attempts,"payments":[]},
                "exam-admin-overview":{"students":{"total":10,"active":4},"attempts":{"total":20,"submitted":12},"payments":{"pending":1,"approved":2,"rejected":0},"ykcr":{"received":3}},
                "exam-admin-analytics":{"periodDays":30,"students":{"active":4,"total":10},"payments":{"pending":1},"exams":{"passRate":75,"passed":3,"verified":4,"submitted":5},"ykcr":{"inbound24h":1,"received":3},"learning":{}},
                "exam-admin-payments":{"payments":[]},
                "yk-learning":learning,
                "jlpt-learning-progress":{"state":{}},
                "exam-coach":{"analysis":None,"targetDate":None},
            }
            return r.fulfill(status=200 if endpoint in fixtures else 404,json=fixtures.get(endpoint,{"error":"not mocked"}))
        return r.continue_()
    c.route("**/*",route)
    p=c.new_page()
    p.on("pageerror",lambda e:(errs.append(str(e)),print("PAGE ERROR",role,width,str(e),flush=True)))
    return c,p,calls,writes,errs
def settled(p):
    p.locator("#dashboardBody .yk7912-tiles").wait_for()
    p.wait_for_function("document.getElementById('dashMessage').hidden")
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or shutil.which("chromium"),args=["--no-sandbox","--disable-dev-shm-usage"])
    c,p,calls,writes,errs=setup(b,"admin")
    p.goto(BASE+"/dashboard.html");p.wait_for_url("**/admin-dashboard.html");settled(p)
    p.locator("#yk84AdminBody .yk84-kpis").wait_for()
    capture(p,"admin-mobile")
    check("Admin routes to management",p.locator("#yk84Admin").count()==1 and p.locator("#yk7912ProHost").count()==0)
    check("Admin initial overview compact; detailed charts hidden",p.locator("#yk7912AdminGraphs").count()==1 and not p.locator("#yk7912AdminGraphs").is_visible() and p.locator(".yk7912-section:visible").count()==0)
    check("Admin has one overview GET",calls["exam-admin-overview"]==1)
    check("Admin no initial personal API",calls["exam-my-activity"]==0 and calls["yk-learning"]==0 and calls["jlpt-learning-progress"]==0)
    open_section(p,"yk7912Students");check("CSV form retained",p.locator("#csvForm").is_visible())
    open_section(p,"yk7912Payments");check("Payment management retained",p.locator("#paymentList").is_visible() and p.locator("#paymentFilter").is_visible())
    open_section(p,"yk7912AdminAnalytics");check("Analytics charts moved behind tile",p.locator("#yk7912AdminGraphs").is_visible() and p.locator(".yk7912-section:visible").count()==1)
    open_section(p,"yk7912Sync");check("YKCR detail separated from overview",p.locator("#yk7912SyncDetail").is_visible() and not p.locator("#yk7912AdminGraphs").is_visible())
    open_section(p,"yk7912Dictionary");check("Dictionary Reports navigation retained",p.locator('#yk7912Dictionary a[href="/dictionary-reports.html"]').is_visible())
    open_section(p,"yk7912AdminAnnouncements");p.locator("#yk760AnnForm").wait_for()
    check("Admin announcements lazy and no private study review",calls["yk-learning"]==1 and p.locator("#yk7912ReviewHost").count()==0)
    check("Admin mobile has no layout overflow",no_overflow(p))
    p.goto(BASE+"/dashboard.html?view=personal#yk7912Results");p.wait_for_url("**/admin-dashboard.html?view=personal#yk7912Results");settled(p)
    p.locator("#yk84StudentBody .yk84-kpis").wait_for(state="attached")
    check("Admin personal deep link opens results only; no management controls",p.locator("#yk7912Results").evaluate("(e)=>e.open") and p.locator("#csvForm").count()==0 and p.locator("#yk84Admin").count()==0)
    check("Admin no mutations or JS errors",not writes and not errs)
    c.close()
    for role,expected,route in [("student","Unlimited Exam Access","student"),("paid","Paid Access","member"),("expired-paid","Paid Access","student"),("expired","Student Access Not Active","student"),("scheduled","Student Access Not Active","student"),("pending","Payment Pending","member"),("free","Free Exam Access","member"),("client-admin","Free Exam Access","member")]:
        c,p,calls,writes,errs=setup(b,role)
        p.goto(BASE+"/dashboard.html");p.wait_for_url(f"**/{route}-dashboard.html");settled(p)
        check(role+" role-aware My Dashboard",p.locator(".intro h1").inner_text()=="My Dashboard" and p.locator(".yk7912-access h2").inner_text()==expected)
        p.locator("#yk84StudentBody .yk84-kpis").wait_for(state="attached")
        check(role+" shared result request and no eager review",calls["exam-my-activity"]==1 and calls["yk-learning"]==calls["jlpt-learning-progress"]==0)
        check(role+" no admin controls",p.locator("#csvForm").count()==0 and p.locator("#yk84Admin").count()==0 and p.locator("#yk760AnnForm").count()==0)
        check(role+" narrow viewport fits",no_overflow(p))
        if role=="student":
            check("Initial personal UI has no duplicate accordion rows",p.locator(".yk7912-section:visible").count()==0)
            capture(p,"student-mobile")
            open_section(p,"yk7912Learning")
            check("Pro and score trends consolidated",p.locator("#yk84Student").is_visible() and p.locator("#myLearningOverview").count()==1)
            p.locator('[data-yk863-type="truck"]').click();p.locator("#yk865Content").wait_for()
            p.wait_for_function("document.querySelector('#yk865Content').innerText.includes('My planned exam date')")
            check("Exam Coach lazy for selected exam",calls["exam-coach"]==1)
            p.locator('[data-yk7912-review-type="truck"]').click();p.locator("#yk7912MistakeType").wait_for()
            check("One expanded section at time",p.locator(".yk7912-section:visible").count()==1 and not p.locator("#yk7912Learning").is_visible())
            check("Review filtered and single data request",p.locator("#yk7912MistakeType").input_value()=="truck" and calls["yk-learning"]==1)
            p.locator("#yk7912Review .yk760-review details summary").first.click()
            check("Wrong-answer explanations retained",p.locator("#yk7912Review").inner_text().find("မြန်မာရှင်းလင်းချက်")>=0)
            p.locator("#yk7912Review [data-yk760-count='5']").click()
            check("Daily practice remains available",p.locator("#yk760Reveal").is_visible())
            open_section(p,"yk7912Announcements")
            p.locator("#yk7912AnnouncementHost .record").wait_for()
            check("Announcements reuses one request",calls["yk-learning"]==1)
            open_section(p,"yk7912JLPT")
            p.wait_for_selector("#yk82DashboardData .yk82-dashboard-card")
            check("JLPT progress loads on open",calls["jlpt-learning-progress"]>=1)
            check("Expanded sections stay inside mobile width",no_overflow(p))
            p.locator("#ykLanguageToggle").click()
            p.locator('[data-yk-lang="my"]').click()
            p.wait_for_function("document.querySelector('.intro h1').innerText.includes('ကိုယ်ပိုင်')")
            check("Burmese dashboard title and tile translation",p.locator('nav.yk7912-tiles a[href="#yk7912Results"]').inner_text().find("ရလဒ်")>=0)
            p.locator("#ykLanguageToggle").click();p.locator('[data-yk-lang="ja"]').click()
            p.wait_for_function("document.querySelector('.intro h1').innerText.includes('マイダッシュボード')")
            check("Japanese dashboard title",p.locator('nav.yk7912-tiles a[href="#yk7912Results"]').inner_text().find("試験結果")>=0)
            p.locator('.yk-ui-theme-toggle').first.click()
            p.wait_for_function("document.documentElement.getAttribute('data-yk-ui-theme')==='light'")
            check("Light theme on new dashboard shell",p.locator(".yk7912-access").evaluate("(e)=>getComputedStyle(e).backgroundColor")=="rgb(255, 255, 255)" and no_overflow(p))
        if role=="free":
            capture(p,"free-mobile")
            p.goto(BASE+"/admin-dashboard.html");p.wait_for_url("**/member-dashboard.html");settled(p)
            check("Direct admin URL redirects member",p.locator("#adminStats").count()==0 and calls["exam-admin-overview"]==0)
            open_section(p,"yk7912Account")
            check("Free member verification retained",p.locator("#studentForm").is_visible())
        check(role+" no real writes or JS errors",not writes and not errs)
        c.close()
    c,p,calls,writes,errs=setup(b,"free",error=True)
    p.goto(BASE+"/member-dashboard.html");p.locator("#retryDash").wait_for()
    check("Unavailable status fails closed",p.locator(".yk7912-tiles").count()==0 and calls["exam-my-activity"]==0 and calls["yk-learning"]==0)
    c.close()
    c,p,calls,writes,errs=setup(b,"guest")
    p.goto(BASE+"/dashboard.html");p.wait_for_url("**/login.html?return=*")
    check("Guest auth redirects to login",calls["exam-status"]==0)
    c.close()
    for width in [320,1440]:
        c,p,calls,writes,errs=setup(b,"student",width)
        p.goto(BASE+"/student-dashboard.html");settled(p)
        check(f"Personal layout {width}px",no_overflow(p))
        if width==1440: capture(p,"student-desktop")
        c.close()

    # V2: visual geometry, language and theme on the original role-verified routes.
    for role, route_name in [("admin","admin"),("student","student"),("paid","member"),("free","member")]:
        for width in [320,360,390,412,430,720,768,1280]:
            c,p,calls,writes,errs=setup(b,role,width)
            p.emulate_media(reduced_motion="reduce")
            p.goto(BASE+"/dashboard.html");p.wait_for_url("**/"+route_name+"-dashboard.html");settled(p)
            if role=="admin":
                p.locator("#yk84AdminBody .yk84-kpis").wait_for()
                assert p.locator("#yk84AdminBody .yk84-metric").count()==4
                assert p.locator("#yk84AdminPeriod").input_value()=="30"
            for theme in ["dark","light"]:
                if p.locator("html").get_attribute("data-yk-ui-theme")!=theme:
                    p.locator(".yk-ui-theme-toggle").first.click()
                p.wait_for_function("(t)=>document.documentElement.dataset.ykUiTheme===t",arg=theme)
                for lang in ["en","my","ja"]:
                    p.locator("#ykLanguageToggle").click()
                    p.locator('[data-yk-lang="'+lang+'"]').click()
                    p.wait_for_function("(l)=>localStorage.getItem('yk_lang')===l",arg=lang)
                    p.evaluate("async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));window.scrollTo({top:999999,behavior:'instant'})}")
                    metrics=p.evaluate("""()=>{
                      const tiles=[...document.querySelectorAll('#dashboardBody .yk7912-tiles>a')];
                      const rect=e=>e.getBoundingClientRect();
                      const nav=document.querySelector('#yk-mobile-nav'),footer=document.querySelector('.yk-dashboard-footer-inner'),sc=document.scrollingElement;
                      const heights=tiles.map(e=>rect(e).height),widths=tiles.map(e=>rect(e).width);
                      return {count:tiles.length,deltaH:Math.max(...heights)-Math.min(...heights),deltaW:Math.max(...widths)-Math.min(...widths),minH:Math.min(...heights),
                       correct:tiles.every(e=>{const title=e.querySelector('b'),icon=e.firstElementChild,arrow=e.lastElementChild;return rect(title).bottom<=rect(icon).top+1&&getComputedStyle(icon).backgroundImage.includes('data:image/svg+xml')&&getComputedStyle(arrow).display==='none'&&title.scrollWidth<=title.clientWidth+1&&e.scrollHeight<=e.clientHeight+1}),
                       gap:rect(nav).top-rect(footer).bottom,dock:rect(nav).height,scrollMax:sc.scrollHeight-sc.clientHeight,scrollY,overflow:sc.scrollWidth-innerWidth,padding:getComputedStyle(document.querySelector('.shell')).paddingBottom};
                    }""")
                    assert metrics["count"]==7 and metrics["deltaH"]<=1 and metrics["deltaW"]<=1 and metrics["minH"]>=128 and metrics["correct"],metrics
                    assert metrics["overflow"]<=1,metrics
                    if width<=720:
                        assert metrics["padding"]=="0px" and metrics["dock"]>=50,metrics
                        assert metrics["gap"]>=-1,metrics
                        if metrics["scrollMax"]>1:
                            assert metrics["gap"]<=40 and abs(metrics["scrollY"]-metrics["scrollMax"])<=2,metrics
                    else: assert metrics["dock"]==0,metrics
                    if role=="admin":
                        assert p.locator("#yk84AdminBody .yk84-metric").count()==4
                        assert p.locator("#yk84AdminRefresh").is_visible()
                    else: assert p.locator("#yk84Admin").count()==0
                    check("Dashboard V2 "+role+" "+str(width)+" "+theme+" "+lang,True)
                    print("V2 geometry",json.dumps(metrics),flush=True)
                    if width==390 and lang=="my": capture(p,"dashboard-v2-"+role+"-"+theme)
            # Existing section links still function, with a visible active marker.
            target="yk7912Students" if role=="admin" else "yk7912Account"
            open_section(p,target)
            check("V2 original section "+role+" "+str(width),p.locator(".yk7912-section:visible").count()==1 and p.locator('nav.yk7912-tiles a[href="#'+target+'"]').get_attribute("aria-current")=="true")
            check("V2 no writes/errors "+role+" "+str(width),not writes and not errs)
            c.close()

    # Exam Center: no toolbar/panel space; dedicated start and original storage preserved.
    for width in [320,390,430,1280]:
        for role in ["admin","student","paid","free","guest"]:
            c,p,calls,writes,errs=setup(b,role,width)
            p.goto(BASE+"/mock-exams.html")
            p.locator("#online-mock-exam .exam-category").first.wait_for()
            row=p.locator("#online-mock-exam .exam-feature-row-v7")
            panel=p.locator("#examHistoryPanelV7")
            check(f"Directory toolbar hidden {role} {width}",row.count()==1 and not row.is_visible() and not panel.is_visible() and row.evaluate("(e)=>e.getBoundingClientRect().height")==0 and panel.evaluate("(e)=>e.getBoundingClientRect().height")==0)
            check(f"Directory original categories {role} {width}",p.locator("[data-exam-v728]").count()==12 and no_overflow(p))
            check(f"Directory no attempts {role} {width}",not writes)
            c.close()
    for role,route_name in [("admin","admin"),("student","student"),("paid","member"),("free","member")]:
        c,p,calls,writes,errs=setup(b,role)
        suffix="?view=personal" if role=="admin" else ""
        p.goto(BASE+"/"+route_name+"-dashboard.html"+suffix);settled(p)
        p.evaluate("""()=>{localStorage.setItem('yk_exam_history_v7',JSON.stringify([{type:'truck',total:42,tc:25,pc:17,pass:true,at:1760000000000}]));localStorage.setItem('yk_exam_bookmarks_v7',JSON.stringify(['<img src=x onerror=alert(1)> synthetic saved question']))}""")
        open_section(p,"yk7912Results")
        h=p.locator('[data-yk-device-exam="history"]');h.wait_for()
        check(role+" device records not auto-disclosed",h.locator("[data-device-records]").inner_text()=="")
        h.locator("summary").click();h.locator("button").click()
        check(role+" legacy history and server results separate","42/50" in h.inner_text() and p.locator("#myAttempts").is_visible() and "not tied to your account" in h.inner_text())
        open_section(p,"yk7912Review")
        bm=p.locator('[data-yk-device-exam="bookmarks"]');bm.locator("summary").click();bm.locator("button").click()
        check(role+" bookmark retained safely","synthetic saved question" in bm.inner_text() and bm.locator("[data-device-records] img").count()==0)
        check(role+" original browser storage untouched",p.evaluate("JSON.parse(localStorage.getItem('yk_exam_bookmarks_v7')).length===1&&JSON.parse(localStorage.getItem('yk_exam_history_v7'))[0].total===42") and not writes and not errs)
        p.goto(BASE+"/exams/truck.html")
        p.locator("#furiganaToggleV7").wait_for()
        check(role+" dedicated Furigana unchanged",p.locator("#furiganaToggleV7").is_visible() and p.locator("#examHistoryBtnV7").is_visible() and p.locator("#examBookmarkListBtnV7").is_visible())
        c.close()

    # Test the actual end of the exam directory, not just the hidden tools row.
    for width,height in [(320,640),(360,720),(390,720),(390,844),(430,932),(720,800)]:
        for role in ["admin","student","paid","free","guest"]:
            c,p,calls,writes,errs=setup(b,role,width)
            p.set_viewport_size({"width":width,"height":height})
            p.emulate_media(reduced_motion="reduce")
            p.goto(BASE+"/mock-exams.html")
            p.locator("#ykPrepMountV750 button").first.wait_for(state="visible")
            p.wait_for_function("document.body.classList.contains('yk-v7898-safe-scroll')")
            for theme in ["dark","light"]:
                if p.locator("html").get_attribute("data-yk-ui-theme")!=theme:
                    p.locator(".yk-ui-theme-toggle").first.click()
                p.wait_for_function("(t)=>document.documentElement.dataset.ykUiTheme===t",arg=theme)
                metrics=p.evaluate("""async()=>{
                  await document.fonts.ready;
                  const w=document.querySelector('body > .wrap'),nav=document.getElementById('yk-mobile-nav'),footer=w.querySelector(':scope > footer'),section=w.querySelector('#online-mock-exam'),hub=section.querySelector('.exam-hub'),links=footer.querySelector('.seo-links-v781');
                  w.scrollTo({top:w.scrollHeight,behavior:'instant'});
                  await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
                  const r=e=>e.getBoundingClientRect(),dock=r(nav),f=r(footer),last=r(links),h=r(hub),sc=document.scrollingElement;
                  const start=[...document.querySelectorAll('#ykPrepMountV750 button')].find(e=>r(e).height>0&&e.textContent.includes('始める'));
                  const details=e=>{const c=getComputedStyle(e),b=r(e);return {tag:e.tagName,id:e.id,cls:typeof e.className==='string'?e.className:'',top:b.top,bottom:b.bottom,left:b.left,right:b.right,height:b.height,scrollHeight:e.scrollHeight,marginBottom:c.marginBottom,paddingBottom:c.paddingBottom,minHeight:c.minHeight,position:c.position,overflowX:c.overflowX,overflowY:c.overflowY}};
                  const overflow=[...w.querySelectorAll('*')].filter(e=>{const b=r(e);return b.width>0&&b.height>0&&(b.right>r(w).right+2||b.bottom>f.bottom+2)&&getComputedStyle(e).position!=='fixed'}).map(details).slice(0,30);
                  return {footerDetails:details(footer),linkDetails:details(links),wrapDetails:details(w),visibleChildren:[...w.children].filter(e=>r(e).height>0).map(details).slice(-12),overflowNodes:overflow,footTail:0,linkHeight:last.height,linkDisplay:getComputedStyle(links).display,copyright:footer.textContent.includes('© 2026 YE KUN'),endGap:dock.top-f.bottom,cardGap:f.top-h.bottom,footerGap:f.top-r(section).bottom,wrapGap:dock.top-r(w).bottom,scrollMax:w.scrollHeight-w.clientHeight,scrollTop:w.scrollTop,rootScroll:sc.scrollHeight-sc.clientHeight,overflow:sc.scrollWidth-innerWidth,wrapOverflow:w.scrollWidth-w.clientWidth,padding:getComputedStyle(w).paddingBottom,footerPad:getComputedStyle(footer).paddingBottom,spacer:r(document.querySelector('.yk-mobile-nav-space')).height,dockHeight:dock.height,dockTop:dock.top,links:links.querySelectorAll('a').length,startBottom:start?r(start).bottom:null};
                }""")
                print("Directory footer diagnostics",role,width,height,theme,json.dumps(metrics),flush=True)
                assert metrics["scrollMax"]>0 and abs(metrics["scrollTop"]-metrics["scrollMax"])<=2,metrics
                assert metrics["padding"]=="12px" and metrics["footerPad"]=="0px" and metrics["spacer"]==0,metrics
                assert 0<=metrics["endGap"]<=26 and 0<=metrics["cardGap"]<=20 and -1<=metrics["footerGap"]<=2,metrics
                assert -1<=metrics["wrapGap"]<=5 and metrics["dockHeight"]>=50,metrics
                assert metrics["overflow"]<=1 and metrics["wrapOverflow"]<=1 and metrics["rootScroll"]<=2,metrics
                assert metrics["links"]==6 and metrics["linkHeight"]==0 and metrics["linkDisplay"]=="none" and metrics["copyright"] and metrics["startBottom"] is not None and metrics["startBottom"]<=metrics["dockTop"]-1,metrics
                assert not writes, writes
                check(f"Exam directory footer {role} {width}x{height} {theme}",True)
                print("Directory footer geometry",json.dumps(metrics),flush=True)
                if role=="admin" and width==390 and height==720: 
                    folder=os.environ.get("YK7912_SCREENSHOT_DIR")
                    if folder:
                        Path(folder).mkdir(parents=True,exist_ok=True)
                        p.screenshot(path=str(Path(folder)/("exam-directory-footer-"+theme+".png")),animations="disabled")
            c.close()

    # The screenshot request: no guide links on mobile Study or Exam;
    # desktop retains the original six links and copyright.
    for route in ["/index.html#study-hub","/mock-exams.html"]:
        for width in [390,720,721,1280]:
            c,p,calls,writes,errs=setup(b,"guest",width)
            p.emulate_media(reduced_motion="reduce")
            p.goto(BASE+route)
            footer=p.locator("body > .wrap > footer")
            footer.wait_for(state="visible")
            links=footer.locator("nav.seo-links-v781")
            check(f"Footer responsive links {route} {width}",links.count()==1 and links.locator("a").count()==6 and links.is_visible()==(width>720) and "© 2026 YE KUN" in footer.inner_text() and not writes)
            c.close()
    # Dedicated exam shells do not include the legacy public guide navigation.
    # Verify unchanged exam controls and absence of the new mobile footer patch.
    for width in [390,720,721,1280]:
        c,p,calls,writes,errs=setup(b,"guest",width)
        p.goto(BASE+"/exams/truck.html")
        p.locator("#furiganaToggleV7").wait_for(state="visible")
        check(f"Dedicated exam footer untouched {width}",p.locator("nav.seo-links-v781").count()==0 and p.locator('link[href*="yk-mobile-footer-links.css"]').count()==0 and p.locator("#furiganaToggleV7").is_visible() and not writes)
        c.close()

    # Login footer: no duplicate guest copy or exam link on mobile, retain
    # welcome panel, copyright and functional view switching; no real auth requests.
    for width in [320,390,430,720,721,1280]:
        c,p,calls,writes,errs=setup(b,"guest",width)
        p.emulate_media(reduced_motion="reduce")
        p.goto(BASE+"/login.html")
        p.locator("#loginSubmit").wait_for(state="visible")
        for theme in ["dark","light"]:
            if p.locator("html").get_attribute("data-yk-ui-theme")!=theme:
                p.locator(".yk-ui-theme-toggle").first.click()
            p.wait_for_function("(t)=>document.documentElement.dataset.ykUiTheme===t",arg=theme)
            f=p.locator(".yk-auth-footer")
            check(f"Auth responsive footer {width} {theme}",f.is_visible() and f.locator("a[data-t=exams]").count()==1 and f.locator("a[data-t=exams]").is_visible()==(width>720) and p.locator(".auth-guest").is_visible()==(width>720) and "© YE KUN" in f.inner_text() and p.locator(".auth-story-panel").is_visible() and no_overflow(p))
            if width<=720:
                metrics=p.evaluate("""async()=>{await document.fonts.ready;window.scrollTo({top:999999,behavior:'instant'});await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const f=document.querySelector('.yk-auth-footer'),d=document.querySelector('#yk-mobile-nav'),sc=document.scrollingElement;return {gap:d.getBoundingClientRect().top-f.getBoundingClientRect().bottom,max:sc.scrollHeight-sc.clientHeight,y:scrollY,dock:d.getBoundingClientRect().height}}""")
                assert metrics["dock"]>=50 and metrics["gap"]>=-1 and (metrics["max"]<=1 or metrics["gap"]<=40),metrics
                print("Auth footer geometry",width,theme,json.dumps(metrics),flush=True)
                if width==390:capture(p,"auth-footer-"+theme)
        p.locator("#forgotSwitch").click()
        check(f"Auth recovery view {width}",p.locator("#forgotEmail").is_visible() and p.locator("#forgotSubmit").is_visible())
        p.locator('#viewForgot [data-switch="login"]').click()
        p.locator('[data-switch="signup"]:visible').first.click()
        check(f"Auth registration view {width}",p.locator("#signupSubmit").is_visible() and p.locator("#suPassword").is_visible())
        p.locator('[data-switch="login"]:visible').first.click()
        check(f"Auth login retained {width}",p.locator("#loginSubmit").is_visible() and not writes and not errs)
        c.close()

    # Real end-of-page geometry on Study and Video (previously only visibility
    # was checked on Study). Test the bottom action, footer, and dock together.
    for route,footer_sel,card_sel,actions_sel,links_sel,link_count in [
        ("/index.html#study-hub","body > .wrap > footer","#direct-contact .contact-v711-form","#directContactForm button[type=submit]","nav.seo-links-v781",6),
        ("/video-class.html",".vc-footer",".vc-contact",".vc-contact-actions a",".vc-footer-inner > span:has(> a)",3)
    ]:
        for width,height in [(320,640),(360,720),(390,720),(390,844),(430,932),(720,800),(721,844),(1280,900)]:
            c,p,calls,writes,errs=setup(b,"guest",width)
            p.set_viewport_size({"width":width,"height":height})
            p.emulate_media(reduced_motion="reduce")
            p.goto(BASE+route)
            footer=p.locator(footer_sel)
            footer.wait_for(state="visible")
            p.locator(actions_sel).first.wait_for(state="visible")
            for theme in ["dark","light"]:
                if p.locator("html").get_attribute("data-yk-ui-theme")!=theme:
                    p.locator(".yk-ui-theme-toggle").first.click()
                p.wait_for_function("(t)=>document.documentElement.dataset.ykUiTheme===t",arg=theme)
                links=footer.locator(links_sel)
                assert links.locator("a").count()==link_count and links.is_visible()==(width>720)
                assert "© 2026 YE KUN" in footer.inner_text() and no_overflow(p)
                if width<=720:
                    m=p.evaluate("""async(args)=>{
                       await document.fonts.ready;window.scrollTo({top:999999,behavior:'instant'});
                       await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
                       const r=e=>e.getBoundingClientRect(),f=document.querySelector(args[0]),card=document.querySelector(args[1]),dock=document.getElementById('yk-mobile-nav'),sc=document.scrollingElement,sp=document.querySelector('.yk-mobile-nav-space');
                       const actions=[...document.querySelectorAll(args[2])].map(e=>({bottom:r(e).bottom,height:r(e).height}));
                       return {gap:r(dock).top-r(f).bottom,cardGap:r(f).top-r(card).bottom,max:sc.scrollHeight-sc.clientHeight,y:scrollY,dock:r(dock).height,dockTop:r(dock).top,footerHeight:r(f).height,bodyPad:getComputedStyle(document.body).paddingBottom,spacer:r(sp).height,wrapPad:getComputedStyle(document.querySelector('body > .wrap')).paddingBottom,actions};
                    }""",arg=[footer_sel,card_sel,actions_sel])
                    print("Study Video footer geometry",route,width,height,theme,json.dumps(m),flush=True)
                    assert m["max"]>0 and abs(m["max"]-m["y"])<=2 and 0<=m["gap"]<=32 and m["dock"]>=50, m
                    assert 0<=m["cardGap"]<=65 and all(a["height"]>=36 and a["bottom"]<=m["dockTop"] for a in m["actions"]),m
                    if width==390 and height==720:
                        folder=os.environ.get("YK7912_SCREENSHOT_DIR")
                        if folder:p.screenshot(path=str(Path(folder)/("study-video-"+("study" if "#study" in route else "video")+"-"+theme+".png")),animations="disabled")
                check(f"Study Video footer {route} {width}x{height} {theme}",not writes)
            c.close()
    b.close()
server.shutdown()
print(f"TOTAL {pass_count} PASS / 0 FAIL")
