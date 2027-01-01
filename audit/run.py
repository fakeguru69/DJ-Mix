import json, subprocess, sys, time, socket, os, signal, urllib.request
from playwright.sync_api import sync_playwright
with socket.socket() as s: s.bind(('127.0.0.1',0)); port=s.getsockname()[1]
srv=subprocess.Popen(['npx','vite','--port',str(port),'--strictPort','--host','127.0.0.1','--bypass-lock'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,start_new_session=True)
try:
  url=f'http://127.0.0.1:{port}/audit/index.html'
  for _ in range(90):
    try: urllib.request.urlopen(url); break
    except Exception: time.sleep(1)
  with sync_playwright() as p:
    br=p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
    for expr in sys.argv[1:]:
      pg=br.new_page(); pg.goto(url); pg.wait_for_function('window.p',timeout=90000)
      try: print(expr,'=>',json.dumps(pg.evaluate(f'window.p.{expr}')),flush=True)
      except Exception as x: print(expr,'ERROR',str(x)[:300],flush=True)
      pg.close()
    br.close()
finally: os.killpg(srv.pid,signal.SIGTERM)
