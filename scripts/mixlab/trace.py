"""When and how fast each move uses the tools:  python3 scripts/mixlab/trace.py [move ids]  (needs npx vite --port 3200)"""
import sys
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    br = p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
    pg = br.new_page()
    pg.route('**/fonts.g*/**', lambda r: r.abort())
    pg.goto('http://127.0.0.1:3200/scripts/mixlab/index.html')
    pg.wait_for_function('window.lab', timeout=60000)
    pg.evaluate('window.lab.prepare()')
    rows = pg.evaluate('o => window.lab.trace(o)', sys.argv[1:] or None)
    br.close()
for r in rows:
    print(f"\n{r['id']}  ({r['bars']} bars, {r['bpm']} bpm, next song speed x{r['rate']:.3f})   one column per beat")
    for k in ('oldLow', 'oldMid', 'newLow', 'newMid'): print(f"  {k:7}", ' '.join(f"{v:3}" for v in r[k]))
