"""Smoke-test the local production build. Requires Playwright Python and Chrome."""
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
import json
from threading import Thread
from playwright.sync_api import sync_playwright, expect

class Static(SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path.startswith('/charts/'):
            self.path='/index.html'
        super().do_GET()
    def log_message(self,*args):
        pass

server=ThreadingHTTPServer(('127.0.0.1',0),lambda *args:Static(*args,directory='dist'))
Thread(target=server.serve_forever,daemon=True).start()
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='chrome',headless=True)
    for width,height in [(1440,960),(390,844)]:
        page=browser.new_page(viewport=dict(width=width,height=height))
        errors=[]
        page.set_default_timeout(8000)
        requests=[]
        page.on('request',lambda r:requests.append(r.url))
        page.on('pageerror',lambda e:errors.append(str(e)))
        url=f'http://127.0.0.1:{server.server_port}/charts/openalex-'
        page.goto(url+'foundations')
        page.locator('canvas').first.wait_for()
        print(width,'ms to canvas',page.evaluate('performance.now()'))
        assert '464,765,485' in page.locator('.totals').inner_text()
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        controls=page.locator('.chart-controls select')
        controls.nth(0).select_option('degree')
        page.locator('canvas').first.wait_for()
        controls.nth(1).select_option('total')
        page.locator('input[type=checkbox]').check()
        if width==390:
            page.wait_for_timeout(700)
            page.screenshot(path='docs/screenshots/openalex-snapshot-mobile.png',full_page=True)
        controls.nth(0).select_option('discipline')
        for key,size in [('c0',19),('c1',284),('s',252),('f',26)]:
            controls.nth(1).select_option(key)
            page.wait_for_function("n => document.querySelectorAll('.chart-controls select')[2]?.options.length===n",arg=size)
            controls.nth(2).select_option(index=1)
            controls.nth(3).select_option(index=1)
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        page.wait_for_timeout(800)
        if width==1440:
            page.screenshot(path='docs/screenshots/openalex-snapshot-fields.png',full_page=True)
        requests.clear()
        page.goto(url+'node-edge?type=edge_dx#history')
        page.locator('.endpoint').wait_for()
        assert 'view=growth' in page.url and page.url.endswith('#history')
        assert controls.first.input_value()=='edge_dx'
        original=json.loads(Path('public/data/openalex-node-edge.json').read_bytes())
        for key, row in original.items():
            controls.first.select_option(key)
            expect(page.locator('.endpoint strong')).to_have_text(f"{row['y'][-1]:,}")
            expect(page.locator('.endpoint')).to_contain_text(row['x'][0])
        controls.first.select_option('node')
        page.locator('canvas').first.wait_for()
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        page.wait_for_timeout(900)
        if width==1440:
            page.screenshot(path='docs/screenshots/openalex-history-growth.png',full_page=True)
        assert not any('/operators/' in r for r in requests)
        page.locator('.snapshots a').nth(2).click()
        page.locator('tbody td').first.wait_for()
        assert not any('/operators/' in r for r in requests)
        assert not page.locator('.totals').count()
        page.goto(url+'entropy?metric=nodes&direction=Out&subject=Physics&year=2012')
        expect(controls.first).to_have_value('Out')
        expect(page.locator('.readings select')).to_have_value('2012')
        expect(page.locator('tbody th').first).to_have_text('Physics')
        assert 'view=size' in page.url
        page.goto(url+'entropy')
        page.locator('canvas').first.wait_for()
        expect(page.locator('tbody tr').first.locator('td').last).to_have_text('6,703,143')
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        page.wait_for_timeout(900)
        page.screenshot(path=f'docs/screenshots/openalex-entropy-{width}.png',full_page=True)
        folder=Path('public/data/openalex-entropy')
        degree=json.loads((folder/'degreeEntropy/mathematics.json').read_bytes())
        struct=json.loads((folder/'structEntropy/mathematics.json').read_bytes())
        for op,src,suffix in [('degree',degree,'E'),('normalized',struct,'SE'),('structure',struct,'E')]:
            controls.first.select_option(op)
            for direction in ['In','Out','Undirected']:
                controls.nth(1).select_option(direction)
                row=page.locator('tbody tr').first.locator('td')
                expect(row.first).to_have_text(f'{src[direction+suffix][-1]:.6f}')
                if op=='degree':
                    expect(row).to_have_count(1)
                else:
                    expect(row.last).to_have_text(f"{struct[direction+'Length'][-1]:,}")
                assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        page.locator('.readings select').select_option('2001')
        expect(row.last).to_have_text(f"{struct['UndirectedLength'][101]:,}")
        page.locator('.actions a').last.click()
        expect(page.locator('.readings select')).to_have_value('2001')
        expect(controls.first).to_have_value('Undirected')
        expect(page.locator('tbody td').first).to_have_text(f"{struct['UndirectedLength'][101]:,}")
        if width==1440:
            page.screenshot(path='docs/screenshots/openalex-history-size.png',full_page=True)
        page.locator('.actions a').last.click()
        expect(controls.nth(1)).to_have_value('Undirected')
        expect(page.locator('.readings select')).to_have_value('2001')
        expect(page.locator('tbody td').first).to_have_text(f"{struct['UndirectedE'][101]:.6f}")
        page.goto(url+'entropy?metric=degree&subject=Machine+learning')
        expect(page.locator('tbody th').first).to_have_text('Machine learning')
        controls.first.select_option('structure')
        expect(page.locator('[role=status]').first).to_contain_text('Machine learning')
        expect(page.locator('tbody th').first).to_have_text('Mathematics')
        assert not any('/20261014-v1/' in r or '/openalex-entropy/' in r or '/openalex-node-edge.json' in r for r in requests)
        page.goto(url+'node-edge')
        expect(controls.first).to_have_value('node')
        page.locator('.snapshots a').first.click()
        page.locator('.totals').wait_for()
        page.route('**/base/size/*.json',lambda r:r.abort())
        page.goto(url+'entropy?metric=normalized&direction=Out')
        expect(page.locator('tbody td').first).to_have_text(f"{struct['OutSE'][122]:.6f}")
        expect(page.get_by_text('同源节点数暂时不可用',exact=False)).to_be_visible()
        page.route('https://openalex-omni-tree-demo.nikepai.com/**',lambda r:r.fulfill(body='external'))
        page.goto(url+'concepts',wait_until='commit')
        page.wait_for_url('https://openalex-omni-tree-demo.nikepai.com/')
        assert not errors, errors
        print(width, 'passed')
        page.close()
    browser.close()
server.shutdown()
