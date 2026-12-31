"""Run the mix lab:  python3 scripts/mixlab/run.py [label] [--clips 1,2,3]
Needs the dev server (npx vite --port 3200). Writes reports/mixlab-<label>.md and .json."""
import sys, json, collections, os, wave, struct
from playwright.sync_api import sync_playwright
label = sys.argv[1] if len(sys.argv) > 1 and not sys.argv[1].startswith('--') else 'latest'
save = [int(x) for x in sys.argv[sys.argv.index('--clips') + 1].split(',')] if '--clips' in sys.argv else []
with sync_playwright() as p:
    br = p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
    pg = br.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.route('**/fonts.g*/**', lambda r: r.abort())
    pg.goto('http://127.0.0.1:3200/scripts/mixlab/index.html')
    pg.wait_for_function('window.lab', timeout=60000)
    ana = pg.evaluate('window.lab.prepare()')
    print('vocal guess', pg.evaluate('window.lab.vocalAccuracy()'))
    res = pg.evaluate('s => window.lab.judge(undefined, s)', save)
    br.close()
r = res['results']
ok = sum(1 for x in r if not x['fails'])
count = collections.Counter(f for x in r for f in x['fails'])
lines = [f'# Mix lab: {label}', '', f'**{ok} of {len(r)} handovers pass every check** (score {round(100*ok/len(r))}).', '', '## Faults', '']
lines += [f'- {k}: {v}' for k, v in count.most_common()] or ['- none']
locked = sum(1 for x in r if x.get('keyLocked'))
max_pitch = max((abs(x.get('pitchSemis', 0)) for x in r), default=0)
lines += ['', '## Pitch preservation', '', f'- Production key-lock buffer used: {locked} of {len(r)} handovers', f'- Maximum residual pitch offset: {max_pitch:.2f} semitones']
lines += ['', '## Moves used', ''] + [f'- {k}: {v}' for k, v in collections.Counter(x['tech'] for x in r).most_common()]
lines += ['', '## Each handover', '', '| # | From | To | Move | Bars | Tempo % | Keys | Faults |', '|---|---|---|---|---|---|---|---|']
lines += [f"| {x['n']} | {x['from']} | {x['to']} | {x['tech']} | {x['bars']} | {x['tempo']} | {x['keys']} | {', '.join(x['fails']) or 'ok'} |" for x in r]
bad = [a for a in ana if abs(a['bpmErr']) > 0.5 or abs(a['beatErrMs']) > 25 or min(a['barOff'], 1 - a['barOff']) > 0.1]
lines += ['', f'## Beat grid: {len(bad)} of {len(ana)} songs measured wrongly', ''] + [f"- {a['title']}: tempo off {a['bpmErr']}, beat off {a['beatErrMs']} ms, bar offset {a['barOff']}" for a in bad]
os.makedirs('reports', exist_ok=True)
open(f'reports/mixlab-{label}.md', 'w').write('\n'.join(lines) + '\n')
json.dump(res['results'], open(f'reports/mixlab-{label}.json', 'w'), indent=1)
for n, c in zip(save, res['clips']):
    os.makedirs('/tmp/mixclips', exist_ok=True)
    w = wave.open(f'/tmp/mixclips/{label}-{n}.wav', 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(22050)
    w.writeframes(struct.pack('<%dh' % len(c), *(int(v or 0) for v in c))); w.close()
print('\n'.join(lines))
for x in r: print({k: x[k] for k in ('n','singers','basses','clash','flamMs','holeDb','noKickBeats','stepDb','offOut','offIn','levelGapDb','bars','oldQ','newQ')})
print('errors', errs[:5])
