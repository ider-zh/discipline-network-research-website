"""Exercise each chart at phone and desktop widths. Real input and evidence stay outside the source tree."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright, expect
import sys
import json

viewer=Path(sys.argv[1]).resolve()
interim="--interim" in sys.argv
demo="--fixture" in sys.argv
base=Path(sys.argv[2]).resolve() if interim else viewer
evidence=Path("docs/screenshots") if demo else viewer.parent/"evidence"
evidence.mkdir(exist_ok=True)
if interim:
    bfs=Path(sys.argv[3]).resolve()
if not demo:
    web=base if interim else next((viewer/"data/openalex").glob("*d8"))
    complete=not interim and json.loads((web/"version.json").read_text(encoding="utf8"))["complete"]
    index=json.loads((web/"index.json").read_text(encoding="utf8"))
    def data(name):
        return json.loads((web/("0/"+name+".json")).read_text(encoding="utf8"))
    labels=index["layers"]["c0"]

class Static(SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path == "/charts" or self.path.startswith("/charts/"):
            self.path="/index.html"
        if interim and self.path.startswith("/v2-audit/"):
            self.path=self.path.removeprefix("/v2-audit")
            self.directory=str(bfs if self.path.endswith("/bfs_interim.json") else web)
        super().do_GET()
    def log_message(self,*args):
        pass

server=ThreadingHTTPServer(("127.0.0.1",0),lambda *args:Static(*args,directory=str(viewer)))
Thread(target=server.serve_forever,daemon=True).start()
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel="chrome",headless=True)
    for width,height in [(390,844),(1440,960),(320,720)]:
        page=browser.new_page(viewport=dict(width=width,height=height),reduced_motion="reduce")
        errors=[]
        requests=[]
        page.set_default_timeout(10000)
        page.on("pageerror",lambda e:errors.append(str(e)))
        page.on("request",lambda r:requests.append(r.url))
        url=f"http://127.0.0.1:{server.server_port}"
        if "--production" in sys.argv:
            for route in ["/charts", "/charts/openalex-foundations", "/"]:
                page.goto(url+route)
                link=page.locator('a[href="/charts/openalex-v2"]').first
                expect(link).to_be_visible()
                assert not any("/20261014-v2-" in r for r in requests)
            link.focus()
            page.keyboard.press("Enter")
            expect(page.locator(".v2 .top")).to_contain_text("V2 年度统计")
        else:
            page.goto(url+"/charts/openalex-v2")
        page.add_style_tag(content="*{scroll-behavior:auto!important}")
        page.locator("#works svg").wait_for()
        page.locator("#works .katex").first.wait_for()
        page.evaluate("document.fonts.ready")
        assert not any("/pair/" in u or "/fit/" in u or "/bands/" in u for u in requests)
        key=page.keyboard.press
        def shot(el,name):
            if width!=320:
                override=page.add_style_tag(content=".site-header{position:static!important}")
                el.screenshot(path=str(evidence/f"openalex-v2-{name}-{width}.png"))
                override.evaluate("e=>e.remove()")
        def ready(chart):
            chart.locator(".plot svg").wait_for()
            chart.locator(".readout").wait_for()
        def focused(el,button="Enter"):
            el.focus()
            expect(el).to_be_focused()
            key(button)
        def open_more(chart):
            focused(chart.locator(".legend button").last)
            expect(chart.locator("input")).to_be_focused()
        def search(chart,term,nth=0):
            box=chart.locator("input")
            box.fill(term)
            key("Tab")
            if nth:key("Tab")
            expect(chart.locator(".more button").nth(nth)).to_be_focused()
            key("Space")
        expect(page.locator(".filters input,.filters select")).to_have_count(3)
        for el in page.locator(".filters input,.filters select").all():
            assert page.locator("#"+el.get_attribute("aria-describedby")).inner_text()
        first=page.locator(".filters input").first
        first.focus()
        for which,g in [(0,2),(1,3),(0,1),(1,0)]:
            focused(page.locator(".filters input").nth(which),"Space")
            expect(page.locator(".audit")).to_contain_text(f"组合 {g}")
            ready(page.locator("#works"))
        key("Tab")
        expect(page.locator("#discipline")).to_be_focused()
        original=page.locator("#works .readout").inner_text()
        for pressed,term in [("ArrowDown","L1"),("ArrowDown","Field"),("ArrowDown","Subfield"),("Home","父级")]:
            key(pressed)
            expect(page.locator("#layer-note")).to_contain_text(term)
            assert page.locator("#works .readout").inner_text()==original
        shot(page.locator(".filters"),"filters")
        results=[]
        assert page.locator(".trend").count()==20
        for chart in page.locator(".trend").all():
            name=chart.get_attribute("id")
            chart.evaluate("e=>e.scrollIntoView({block:'center'})")
            chart.locator("aside > .equation .katex").first.wait_for()
            pending=not demo and not interim and not complete and name in ("reach","hops")
            if not pending:
                ready(chart)
                svg=chart.locator(".plot svg")
                focused(svg,"Home")
                expect(chart.locator(".readout strong")).to_have_text("1900 年")
                key("ArrowRight")
                expect(chart.locator(".readout strong")).to_have_text("1901 年")
                key("End")
                expect(chart.locator(".readout strong")).to_have_text(("2020" if name=="cd" else "2026")+" 年")
                key("Tab")
                expect(chart.locator(".plot summary")).to_be_focused()
                key("Space")
                expect(chart.locator(".rows")).to_be_visible()
                key("Tab")
                expect(chart.locator(".rows")).to_be_focused()
                key("End")
                key("Shift+Tab")
                key("Enter")
                key("Tab")
                expect(chart.locator(".method summary")).to_be_focused()
            else:
                expect(chart.locator("[role=alert]")).to_contain_text("尚待")
                chart.locator(".method summary").focus()
            key("Enter")
            expect(chart.locator(".method .worked")).to_be_visible()
            page.evaluate("document.fonts.ready")
            check=chart.evaluate("""e=>{
              const text=q=>e.querySelector(q).innerText.trim();
              const formulas=[...e.querySelectorAll('aside .equation')];
              const broken=formulas.filter(f=>!f.querySelector('.katex-html')||!f.querySelector('math')||f.querySelector('.katex-error')||!f.getBoundingClientRect().height||f.scrollWidth>f.clientWidth+1);
              const overflow=[...e.querySelectorAll('.legend,aside,.method,.readout,.plot,.rows,.equation,.symbols')].filter(a=>a.clientWidth && a.scrollWidth>a.clientWidth+1);
              const svg=e.querySelector('.plot svg');
              const clipped=svg?[...svg.querySelectorAll('text')].filter(t=>t.getBBox().x<0 || t.getBBox().x+t.getBBox().width>svg.clientWidth+1).map(t=>t.textContent):[];
              return {id:e.id,title:text('h2'),unit:text('header span').split('·').at(-1).trim(),symbols:text('.symbols'),denom:text('.denominator'),missing:text('.missing'),example:text('.worked'),formulas:formulas.map(f=>f.querySelector('annotation')?.textContent),broken:broken.length,overflow:overflow.map(a=>a.className),clipped}
            }""")
            if not demo and name in ("works","links","added","population","bands","coverage","weight"):
                tick_text=chart.locator(".plot svg g text").all_text_contents()
                assert tick_text and all(t.replace(",","").strip().isdigit() for t in tick_text),(name,tick_text)
            assert not check["broken"] and not check["overflow"] and not check["clipped"],(width,check)
            assert len(check["formulas"])>=2 and all(check["formulas"])
            assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
            results.append(check)
            if name in ["flows","gd","power","reach","cd"] and width==390:
                shot(chart,"method-"+name)
            key("Space")
            assert not chart.locator(".method").evaluate("e=>e.open")
        if width==390:
            if not demo:
                (evidence/"coverage.json").write_text(json.dumps(results,ensure_ascii=False,indent=2),encoding="utf8")
            print("equations",sum(len(r["formulas"]) for r in results),flush=True)
        if not demo:
            chart=page.locator("#population")
            open_more(chart)
            for i in [1,2]:
                search(chart,labels[i]["name"])
                ready(chart)
            expect(chart.locator(".legend [aria-pressed=true]")).to_have_count(4)
            key("Escape")
            expect(chart.locator(".legend button").last).to_be_focused()
            keep=chart.locator(".legend button span").last
            color=keep.get_attribute("style")
            focused(chart.locator(".legend button").first)
            ready(chart)
            assert keep.get_attribute("style")==color
            focused(chart.locator(".legend button").first)
            ready(chart)
            focused(chart.locator(".plot svg"),"End")
            key("ArrowLeft")
            for i in range(3):
                expect(chart.locator(".readout")).to_contain_text(f"{data('subject/'+str(i))['nodes'][125]:,}")
            shot(chart,"compare")
            open_more(chart)
            search(chart,labels[1]["name"])
            ready(chart)
            expect(chart.locator(".legend [aria-pressed=true]")).to_have_count(3)
            key("Escape")
            flow=page.locator("#flows")
            open_more(flow)
            focused(flow.locator(".change"))
            search(flow,labels[1]["name"])
            search(flow,labels[0]["name"])
            search(flow,labels[0]["name"],1)
            search(flow,labels[2]["name"])
            ready(flow)
            key("Escape")
            focused(flow.locator(".plot svg"),"End")
            key("ArrowLeft")
            p=data("pair/0")["1"]
            for i,v in enumerate([p["reverse"][125],p["forward"][125],data("pair/1")["2"]["forward"][125]]):
                expect(flow.locator(".readout span").nth(i)).to_contain_text(f"{v:,}")
            shot(flow,"pair")
            ent=page.locator("#entropy")
            open_more(ent)
            search(ent,labels[1]["name"])
            ready(ent)
            assert ent.locator(".readout").inner_text().count("作品全网")==1
            key("Escape")
            for layer in ("f","s"):
                page.locator("#discipline").select_option(layer)
                gd=page.locator("#gd")
                ready(gd)
                expect(gd.locator(".readout")).to_contain_text(index["layers"][layer][0]["name"])
            if interim:
                expect(page.locator("#reach .gap").first).to_contain_text("临时试算")
                assert "零方差警告" in page.locator("#reach table").text_content()
                assert "百分点" in page.locator("#reach table").text_content()
            elif complete:
                for ref,warn in [("reach","1.188"),("hops","6.18")]:
                    trend=page.locator("#"+ref)
                    expect(trend.locator(".warning")).to_contain_text(warn)
                    expect(trend.locator(".warning")).to_contain_text("探索性估计")
                    focused(trend.locator(".plot svg"),"End")
                    key("ArrowLeft")
                    expect(trend.locator(".readout")).to_contain_text("64 源")
                    expect(trend.locator(".readout")).to_contain_text("标准误")
                    key("ArrowLeft")
                    expect(trend.locator(".readout")).to_contain_text(str(data("bfs")["sources"][124])+" 源")
                assert not any("interim" in u or "pilot" in u or "baseline16" in u for u in requests)
            else:
                assert not any("bfs" in u for u in requests)
        assert not errors,errors
        print(width,"PASS",flush=True)
        page.close()
    browser.close()
server.shutdown()
