"""Run the shared engine tests on the engine in this checkout:

    python3 shared-tests/run.py --label my-engine            all three groups
    python3 shared-tests/run.py --label my-engine awkward    one group

Starts its own test server. Writes shared-tests/results/<label>.md and .json. Exit 1 if anything fails."""
import hashlib, json, os, signal, socket, subprocess, sys, time, urllib.request
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
args = sys.argv[1:]
label = 'unnamed'
if '--label' in args:
    i = args.index('--label'); label = args[i + 1]; del args[i:i + 2]
groups = args or ['controls', 'sound', 'awkward']
with socket.socket() as s:
    s.bind(('127.0.0.1', 0)); port = s.getsockname()[1]
server = subprocess.Popen(['npx', 'vite', '--port', str(port), '--strictPort', '--host', '127.0.0.1'], cwd=ROOT,
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
results = {}
try:
    url = f'http://127.0.0.1:{port}/shared-tests/index.html'
    for _ in range(90):
        try: urllib.request.urlopen(url); break
        except Exception: time.sleep(1)
    with sync_playwright() as p:
        br = p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
        for g in groups:
            pg = br.new_page()
            errors = []
            pg.on('pageerror', lambda e: errors.append(str(e)))
            pg.route('**/fonts.g*/**', lambda r: r.abort())
            try:
                pg.goto(url)
                pg.wait_for_function('window.suites', timeout=90000)
                results[g] = pg.evaluate('g => window.suites[g]()', g)
            except Exception as err:
                results[g] = [{'name': f'the whole {g} group', 'result': 'cannot run', 'detail': (errors[0] if errors else str(err))[:300]}]
            pg.close()
        browser = br.version
        br.close()
finally:
    os.killpg(server.pid, signal.SIGTERM)

def git(*a): return subprocess.run(['git', *a], cwd=ROOT, capture_output=True, text=True).stdout.strip()
commit = git('rev-parse', '--short', 'HEAD') + (' with unsaved changes' if git('status', '--porcelain', '--', 'src') else '')
kit = hashlib.sha1(b''.join(open(os.path.join(ROOT, 'shared-tests', f), 'rb').read() for f in ('common.ts', 'controls.ts', 'sound.ts', 'awkward.ts', 'songs.ts', 'index.html', 'run.py'))).hexdigest()[:8]
count = lambda rows, k: sum(r['result'] == k for r in rows)
lines = [f'# Shared engine tests: {label}', '', f'Commit {commit}. Test kit {kit}. Chromium {browser}. Run {time.strftime("%Y-%m-%d %H:%M %Z")}.', '',
         '| Group | Pass | Fail | Cannot run |', '|---|---|---|---|']
lines += [f"| {g} | {count(r,'pass')} | {count(r,'fail')} | {count(r,'cannot run')} |" for g, r in results.items()]
for g, rows in results.items():
    lines += ['', f'## {g}', '', '| Check | Result | Measured | Limit |', '|---|---|---|---|']
    lines += [f"| {r['name']} | {r['result']} | {r.get('detail','').replace('|','/')} | {r.get('limit','')} |" for r in rows]
os.makedirs(os.path.join(ROOT, 'shared-tests', 'results'), exist_ok=True)
for ext, text in (('md', '\n'.join(lines) + '\n'), ('json', json.dumps({'label': label, 'commit': commit, 'kit': kit, 'chromium': browser, 'results': results}, indent=1))):
    open(os.path.join(ROOT, 'shared-tests', 'results', f'{label}.{ext}'), 'w').write(text)
print('\n'.join(lines))
sys.exit(1 if any(count(r, 'fail') for r in results.values()) else 0)
