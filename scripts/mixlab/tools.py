"""Console tools on the bench:  python3 scripts/mixlab/tools.py  (needs npx vite --port 3200)"""
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    br = p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
    pg = br.new_page()
    pg.route('**/fonts.g*/**', lambda r: r.abort())
    pg.goto('http://127.0.0.1:3200/scripts/mixlab/index.html')
    pg.wait_for_function('window.lab', timeout=60000)
    r = pg.evaluate('window.lab.bench()')
    d = pg.evaluate('window.lab.desk()')
    br.close()
print('level in dB against the untouched deck, by frequency')
print(f"{'':20}", ' '.join(f"{h:6}" for h in r['hz']))
for k, v in r['response'].items(): print(f"{k:20}", ' '.join(f"{x:6}" for x in v))
for k in ('echo1k', 'echo200', 'reverb1k', 'reverb4k'): print(f"{k:9} beats 1-9 after the burst:", r[k])
print('manual brake  :', d['brake'], '(believed and actual must match)')
print('manual loop   :', d['loop'])
print('limiter peak  :', d['limiterPeak'], '(1.0 or more would distort)')
print('key lock      :', d['keyLock'], '(440 Hz played 6% faster)')
