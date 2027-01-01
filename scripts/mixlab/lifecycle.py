"""The player through awkward moments:  python3 scripts/mixlab/lifecycle.py  (needs npx vite --port 3200). Exit 1 on any fault."""
import os, sys
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    br = p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
    pg = br.new_page()
    pg.route('**/fonts.g*/**', lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{os.environ.get('LAB_PORT', 3200)}/scripts/mixlab/index.html")
    pg.wait_for_function('window.lab', timeout=120000)
    rows = pg.evaluate('o => window.lab.lifecycle(o)', sys.argv[1:] or None)
    br.close()
bad = sum(1 for r in rows if r['fault'])
for r in rows: print(f"{'FAIL' if r['fault'] else 'ok  '}  {r['name']}" + (f": {r['fault']}" if r['fault'] else ''))
print(f"{len(rows) - bad} of {len(rows)} pass")
sys.exit(1 if bad else 0)
