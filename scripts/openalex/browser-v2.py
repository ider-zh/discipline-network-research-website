"""Run against the isolated synthetic preview build with local Chrome."""
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from threading import Thread
from playwright.sync_api import sync_playwright, expect

class Preview(SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path.startswith("/charts/"):
            self.path="/index.html"
        super().do_GET()
    def log_message(self,*args):
        pass

server=ThreadingHTTPServer(("127.0.0.1",0),lambda *args:Preview(*args,directory="dist-v2-preview"))
Thread(target=server.serve_forever,daemon=True).start()
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel="chrome",headless=True)
    for width,height in [(1440,960),(390,844),(320,720)]:
        page=browser.new_page(viewport=dict(width=width,height=height), reduced_motion="reduce")
        page.set_default_timeout(7000)
        errors=[]
        requests=[]
        page.on("pageerror",lambda err:errors.append(str(err)))
        page.on("request",lambda r:requests.append(r.url))
        page.goto(f"http://127.0.0.1:{server.server_port}/charts/openalex-v2")
        page.add_style_tag(content="*{scroll-behavior:auto!important}")
        page.locator("#works svg").wait_for()
        page.locator("#works .katex").first.wait_for()
        page.evaluate("document.fonts.ready")
        print(width,round(page.evaluate("performance.now()")),"ms",len([r for r in requests if 'v2-demo' in r]))
        assert not any('/pair/' in r or '/bfs.json' in r or '/fit/' in r for r in requests)
        expect(page.locator(".v2 select")).to_have_count(1)
        expect(page.locator(".v2 input")).to_have_count(2)
        if width!=320:
            page.screenshot(path=f"docs/screenshots/openalex-v2-{width}.png")
        first=page.locator("#works .readout").inner_text()
        c=page.locator(".filters input")
        for idx,g in [(1,1),(0,3),(1,2),(0,0)]:
            c.nth(idx).focus()
            page.keyboard.press("Space")
            expect(page.locator(".audit")).to_contain_text(f"组合 {g}")
            page.locator("#works .readout").wait_for()
            if g: assert page.locator("#works .readout").inner_text()!=first
        page.locator("#discipline").focus()
        for layer in ["c1","f","s","c0"]:
            page.locator("#discipline").select_option(layer)
            assert page.locator("#works .readout").inner_text()==first
        for chart in page.locator(".trend").all():
            chart.evaluate("e=>e.scrollIntoView({block:'center'})")
            chart.locator(".plot svg").wait_for()
            chart.locator(".katex").first.wait_for()
            assert chart.locator(".readout").inner_text()
            bad=chart.evaluate("""e=>[...e.querySelectorAll('aside,.plot,.equation,.legend,.readout')].filter(a=>a.scrollWidth>a.clientWidth+1).map(a=>a.className)""")
            assert not bad,(width,chart.get_attribute("id"),bad)
            assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
        page.locator("#flows .legend button").last.focus()
        page.keyboard.press("Enter")
        expect(page.locator("#flows input")).to_be_focused()
        page.locator("#flows .more [aria-pressed=false]").last.focus()
        page.keyboard.press("Space")
        expect(page.locator("#flows .legend [aria-pressed=true]")).to_have_count(3)
        page.locator("#reach .plot summary").focus()
        page.keyboard.press("Enter")
        expect(page.locator("#reach tbody").last).to_contain_text("层")
        expect(page.locator("#reach tbody").last).to_contain_text("缺测")
        expect(page.locator("#cd .axis")).to_contain_text("2020")
        page.locator("#cd .plot summary").click()
        expect(page.locator("#cd tbody")).to_have_count(121)
        assert not any('/data/openalex' in r for r in requests)
        if width!=320:
            page.locator("#gd").evaluate("e=>e.scrollIntoView({block:'center'})")
            page.evaluate("document.querySelector('.site-header').style.position='static'")
            page.locator("#gd").screenshot(path=f"docs/screenshots/openalex-v2-gd-{width}.png")
        assert not errors,errors
        print("passed",width)
        page.close()
    browser.close()
server.shutdown()
