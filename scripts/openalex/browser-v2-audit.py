"""Verify an isolated candidate bundle via loopback. No data is copied into the app."""
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from threading import Thread
import sys
import gzip
from functools import lru_cache
from time import monotonic
import json
from playwright.sync_api import sync_playwright, expect

workspace = Path(sys.argv[1]).resolve()
web = workspace / "web"
prod = "--production" in sys.argv
viewer = workspace if prod else workspace / "audit-view"
interim = "--interim" in sys.argv
measure = "--measure" in sys.argv
same = prod or "--same-origin" in sys.argv
assert not (same and interim)
if prod:
    web = viewer/"data/openalex/20261014-v2-rc2d8"
    metadata = json.loads((web/"version.json").read_text())
    assert metadata["complete"] and metadata["files"]==16313
    version = metadata["version"]
else:
    version = json.loads((workspace/"checksums.json").read_text())["version"] if same else None
if same and (viewer/"data/openalex"/(version+"d8")).is_dir():
    version+="d8"
prefix = f"/data/openalex/{version}/" if same else "/v2-audit/"
pending=same and not prod and not json.loads((workspace/"checksums.json").read_text())["complete"]

@lru_cache(maxsize=30)
def compressed(file):
    return gzip.compress(file.read_bytes(),compresslevel=6,mtime=0)
assert (viewer/"index.html").exists()
assert not (viewer/"v2-audit").exists()

def read(path):
    return json.loads((web/path).read_text(encoding="utf8"))

index = read("index.json")
class Static(SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path.startswith("/charts/"):
            self.path = "/index.html"
        if self.path.startswith(prefix):
            if not same:
                self.path = self.path.removeprefix("/v2-audit")
                self.directory = str(workspace/"bfs-interim/web" if interim and self.path.endswith("/bfs_interim.json") else web)
            if measure:
                src=Path(self.translate_path(self.path))
                if src.is_file() and src.suffix==".json" and src.resolve().is_relative_to(Path(self.directory).resolve()):
                    buf=compressed(src)
                    self.send_response(200)
                    self.send_header("Content-Type","application/json")
                    self.send_header("Content-Encoding","gzip")
                    self.send_header("Content-Length",str(len(buf)))
                    self.end_headers()
                    self.wfile.write(buf)
                    return
        super().do_GET()
    def log_message(self,*args):
        pass

server=ThreadingHTTPServer(("127.0.0.1",0),lambda *args:Static(*args,directory=str(viewer)))
Thread(target=server.serve_forever,daemon=True).start()
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel="chrome",headless=True)
    for width,height in [(1440,960),(390,844),(320,720)]:
        page=browser.new_page(viewport=dict(width=width,height=height),reduced_motion="reduce")
        page.set_default_timeout(10000)
        errors=[]
        requests=[]
        page.on("pageerror",lambda e:errors.append(str(e)))
        page.on("request",lambda r:requests.append(r.url))
        page.on("response",lambda r:errors.append(r.url) if r.status>=400 and prefix in r.url else None)
        start=monotonic()
        page.goto(f"http://127.0.0.1:{server.server_port}/charts/openalex-v2")
        page.add_style_tag(content="*{scroll-behavior:auto!important}")
        page.locator("#works svg").wait_for()
        page.locator("#works .katex").first.wait_for()
        first=[r.split(prefix)[1] for r in requests if prefix in r]
        assert sorted(first)==["0/network.json","index.json"],first
        print("first",width,round(page.evaluate("performance.now()")),"ms",sum((web/f).stat().st_size for f in first),"bytes",flush=True)
        expect(page.locator(".v2 .top")).to_contain_text("V2 年度统计" if prod else "未验收")
        if prod:
            assert not any("/v2-demo" in r or "/v2-audit" in r for r in requests)
            expect(page.locator(".v2")).not_to_contain_text("未验收")
        controls=page.locator(".filters input")
        if measure:
            def checkpoint(name,selector):
                global start
                page.locator(selector).first.wait_for()
                page.wait_for_function("!document.querySelector('.trend [role=status]')")
                elapsed=round(1000*(monotonic()-start))
                entries=page.evaluate("""prefix => {
                    const r=performance.getEntriesByType('resource').filter(x=>x.name.includes(prefix)).map(x=>[x.name.split(prefix)[1],x.decodedBodySize,x.encodedBodySize,x.transferSize]);
                    performance.clearResourceTimings();return r}""",prefix)
                print(name,elapsed,"ms",len(entries),"requests","decoded/gzip/transfer",*[sum(e[i] for e in entries) for i in [1,2,3]], [e[0] for e in entries],flush=True)
                assert not errors,errors
                start=monotonic()
            checkpoint("cold","#works svg")
            page.locator("#discipline").select_option("f")
            checkpoint("layer-above-fold","#works svg")
            page.locator("#flows").evaluate("e=>e.scrollIntoView({block:'center'})")
            checkpoint("jump-flows","#flows svg")
            page.locator("#discipline").select_option("c1")
            page.locator("#flows").evaluate("e=>e.scrollIntoView({block:'center'})")
            checkpoint("layer-c1","#flows svg")
            page.locator("#flows .legend button").last.click()
            page.locator("#flows .more [aria-pressed=false]").first.click()
            checkpoint("same-pair-shard","#flows svg")
            page.locator("#flows .change").click()
            page.locator("#flows .more button").nth(1).click()
            page.locator("#flows .more button").nth(2).click()
            page.locator("#flows .more [aria-pressed=false]").first.click()
            checkpoint("new-pair-shard","#flows svg")
            controls.nth(0).uncheck()
            expect(page.locator(".audit")).to_contain_text("组合 2")
            checkpoint("xpac","#works svg")
            controls.nth(1).check()
            expect(page.locator(".audit")).to_contain_text("组合 3")
            checkpoint("exclude-type","#works svg")
            page.locator("#flows").evaluate("e=>e.scrollIntoView({block:'center'})")
            checkpoint("return-flows","#flows svg")
            page.locator("#bands").evaluate("e=>e.scrollIntoView({block:'center'})")
            checkpoint("bands","#bands svg")
            page.locator("#bands .legend button").last.click()
            page.locator("#bands .more [aria-pressed=false]").first.click()
            checkpoint("same-band-file","#bands svg")
            for f in ["index.json","0/network.json","0/pair/19.json","0/pair/43.json"]:
                t=page.evaluate("""s=>{const ts=[];for(let i=0;i<11;i++){const t=performance.now();JSON.parse(s);ts.push(performance.now()-t)}return ts.sort((a,b)=>a-b)[5]}""",(web/f).read_text(encoding="utf8"))
                print(f,len(compressed(web/f)),"gzip",t,"ms median parse")
            page.close()
            break
        for g in ([0,1,3,2] if width!=320 else [0]):
            controls.nth(0).set_checked(g<2)
            controls.nth(1).set_checked(bool(g%2))
            expect(page.locator(".audit")).to_contain_text(f"组合 {g}")
            net=read(f"{g}/network.json")
            for layer,labels in index["layers"].items():
                page.locator("#discipline").select_option(layer)
                # Trigger the same lazy mount as keyboard focus while avoiding scroll timing.
                page.evaluate("document.querySelectorAll('.trend').forEach(e=>e.focus({preventScroll:true}))")
                page.wait_for_function("[...document.querySelectorAll('.trend')].every(e=>(e.querySelector('.plot svg') || e.querySelector('[role=alert]')) && e.querySelector('.katex'))")
                assert page.locator(".v2 [role=alert]").count()==(2 if pending else 0)
                if pending:
                    expect(page.locator("#reach [role=alert]")).to_contain_text("尚待")
                    assert not any("bfs" in url for url in requests)
                assert not any("/exact/" in url for url in requests)
                if same:
                    expect(page.locator("#bands .readout span").first).to_contain_text(f"{read(f'{g}/bands/-1.json')['in'][-1][0]:,}")
                assert not page.locator(".katex-error").count()
                expect(page.locator("#works .readout")).to_contain_text(f"{net['nodes'][-1]:,}")
                a,b=labels[0]["label"],labels[1]["label"]
                pair=read(f"{g}/pair/{a}.json")[str(b)]
                for i,direction in enumerate(["forward","reverse"]):
                    expect(page.locator("#flows .readout span").nth(i)).to_contain_text(f"{pair[direction][-1]:,}")
                expect(page.locator("#flows .readout span").first).to_contain_text(labels[0]["name"]+" → "+labels[1]["name"])
                expect(page.locator("#gd tbody").last).to_contain_text(f"N {net['nodes'][-1]:,}",use_inner_text=False)
                expect(page.locator("#cd tbody")).to_have_count(121)
                expect(page.locator("#cd tbody").last).to_contain_text("2020",use_inner_text=False)
                fit=read(f"{g}/fit/{a}.json")
                for j,d in enumerate(["in","out"]):
                    path=page.locator("#power svg path").nth(j+2).get_attribute("d")
                    alpha=fit[d]["alpha"]
                    starts=sum(v is not None and (not i or alpha[i-1] is None) for i,v in enumerate(alpha))
                    assert path.count("M")==starts and path.count("M")+path.count("L")==sum(v is not None for v in alpha)
                    if None in alpha:
                        expect(page.locator("#power .gap")).to_contain_text("缺测处断线")
                        expect(page.locator("#power tbody").nth(alpha.index(None)).locator("tr").nth(j+2)).to_contain_text("尾部样本或不同度值不足")
                if interim:
                    expect(page.locator("#reach .gap").first).to_contain_text("临时试算")
                    assert "零方差警告" in page.locator("#reach table").text_content()
                    assert "共抽取 8 源" in page.locator("#hops table").text_content()
                bad=page.evaluate("""[...document.querySelectorAll('.trend aside,.plot,.equation,.legend,.readout')].filter(a=>a.scrollWidth>a.clientWidth+1).map(a=>[a.closest('.trend').id,a.className])""")
                assert not bad,(width,g,layer,bad)
                assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
                if width==320:break
            print("passed",width,g,flush=True)
        assert not any("/v2-demo/" in r or ("/data/openalex" in r and prefix not in r) for r in requests)
        assert not errors,errors
        page.close()
    browser.close()
server.shutdown()
