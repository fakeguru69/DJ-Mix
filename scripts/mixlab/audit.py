"""Every move on one matched pair:  python3 scripts/mixlab/audit.py  (needs npx vite --port 3200)"""
import json, sys
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    br = p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
    pg = br.new_page()
    pg.route('**/fonts.g*/**', lambda r: r.abort())
    pg.goto('http://127.0.0.1:3200/scripts/mixlab/index.html')
    pg.wait_for_function('window.lab', timeout=60000)
    pg.evaluate('window.lab.prepare()')
    rows = pg.evaluate('o => window.lab.audit("Cant Touch This", "Mortal Kombat", o)', sys.argv[1:] or None)
    br.close()
for r in rows:
    if 'error' in r: print(r['id'], 'ERROR', r['error']); continue
    print(f"{r['id']:15} played={r['played']:15} bars={r['bars']} quiet={r['quietestBeat']} loud={r['loudestBeat']} oldAfter={r['oldAfter']}")
    for k in ('oldOwn', 'newOwn'): print(f"   {k:8}", ' '.join(f"{v:4}" for v in r[k]))
