"""Console tools on the bench:  python3 scripts/mixlab/tools.py  (needs npx vite --port 3200). Exit 1 on any fault."""
import sys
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

# What must hold for the controls to count as working
hz = r['hz']
at = lambda name, f: r['response'][name][hz.index(f)]
checks = {
    'untouched deck is flat within 1 dB': all(abs(x) <= 1 for x in r['response']['flat (nothing set)']),
    'bass knob removes 50 Hz (20 dB or more)': at('bass knob off', 50) <= -20,
    'mid knob cuts 1 kHz (20 dB or more)': at('mid knob off', 1000) <= -20,
    'high knob cuts 8 kHz (15 dB or more)': at('high knob off', 8000) <= -15,
    'echo is heard for 4 beats': r['echo1k'][3] >= -20,
    'reverb is heard for 3 beats': r['reverb1k'][2] >= -24,
    'brake leaves the position right': abs(d['brake']['believed'] - d['brake']['actual']) <= 0.1,
    'loop is the length asked and starts on a beat': abs(d['loop']['believed'] - d['loop']['actual']) <= 0.1 and abs(d['loop']['loopStart'] * 2 - round(d['loop']['loopStart'] * 2)) < 0.01,
    'loud overlap does not distort': d['limiterPeak'] < 1.0,
    'key lock keeps the note': isinstance(d['keyLock'], dict) and abs(d['keyLock']['heardHz'] - 440) <= 3,
}
for name, ok in checks.items(): print('ok  ' if ok else 'FAIL', name)
print(f"{sum(checks.values())} of {len(checks)} pass")
sys.exit(0 if all(checks.values()) else 1)
