"""Focused regression on the compiled game. Use real mouse / touchscreen to
open Frame and the hood socket probe, then verify the four live anchor masses
and the displacement shown to the player. Does not advance or modify physics.
"""
from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
import functools,hashlib,json,math,os,shutil,sys,threading,time
from playwright.sync_api import sync_playwright
from capture_frame import snapshot
kind=sys.argv[1];assert kind in ['desktop','touch'];mobile=kind=='touch';W,H=(390,780) if mobile else (900,620);out=Path(sys.argv[2]);out.mkdir(exist_ok=True,parents=True);build=Path(os.environ.get('S4_DIST',Path(__file__).resolve().parents[1]/'dist'))
class Silent(SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
srv=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Silent,directory=build));threading.Thread(target=srv.serve_forever,daemon=True).start();start=time.monotonic();e=[];log={'mode':kind,'viewport':[W,H],'passed':False,'checks':[],'errors':e,'buildSha256':{str(f.relative_to(build)):hashlib.sha256(f.read_bytes()).hexdigest() for f in [build/'index.html',*sorted((build/'assets').glob('*'))]}}
def checkpoint(msg):log['checks'].append(msg);(out/(kind+'-socket-smoke.json')).write_text(json.dumps(log,indent=2,ensure_ascii=False));print(kind,msg,flush=True)
try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM') or shutil.which('chromium'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--in-process-gpu']);ctx=b.new_context(viewport={'width':W,'height':H},device_scale_factor=1,has_touch=mobile,is_mobile=mobile);page=ctx.new_page();page.set_default_timeout(120000);page.on('pageerror',lambda h:e.append(str(h)));page.on('console',lambda m:e.append(m.text) if m.type=='error' else None);page.goto(f'http://127.0.0.1:{srv.server_port}/?inspect=1',wait_until='load',timeout=150000);page.wait_for_function('()=>window.__s4?.state().ready');act=lambda s:page.locator(s).tap() if mobile else page.locator(s).click();act('#start');page.wait_for_function('()=>window.__s4.state().started');act('#wire-btn');page.wait_for_function('()=>window.__s4.debug().active');
  if not page.evaluate('window.__s4.debug().expanded'):act('#s4d-expand')
  checkpoint('real Frame control opens; physical view active, stock start');
  for key,val in [('mode','mounts'),('scope','hood'),('tab','probe'),('family','socket')]:page.locator('#s4d-'+key).select_option(val)
  page.wait_for_function('()=>{const d=window.__s4.debug(),s=d.sample?.selected;return d.solidHidden&&s?.part==="hood"&&s.base?.length===4&&Number.isFinite(s.travelM)&&document.querySelector("#s4d-data").textContent.includes("ΔXYZ")}');d=page.evaluate('window.__s4.debug()');q=d['sample']['selected'];assert len(set(q['base']))==4 and q['node'] not in q['base'];assert abs(math.hypot(q['dx'],q['dy'],q['dz'])-q['travelM'])<1e-10;assert not e,e;log.update(socket=q,step=d['sample']['step'],actualText=page.locator('#s4d-data').inner_text(),solidBodyHidden=d['solidHidden']);checkpoint('hood socket displays four distinct live receiver nodes; |ΔXYZ| agrees with live travel within 1e-10 m; zero browser errors');
  shot=out/(kind+'-socket-smoke.jpg');snapshot(page,shot);log['screenshot']=shot.name;
  page.locator('#s4d-mode').select_option('limits');page.locator('#s4d-scope').select_option('all');page.wait_for_function('()=>{const s=window.__s4.debug().view;return s.finiteBelts===320&&s.belts===320&&s.pinned===0}');s=page.evaluate('window.__s4.debug().view');log['audit']={k:s[k] for k in ['pinned','conditionalSeats','unlimitedOther','finiteBelts','belts','brokenBelts']};checkpoint('audit distinguishes all 320 finite-strength tyre strands from the single-sided stops');act('#wire-btn');page.wait_for_function('()=>!window.__s4.debug().active&&!window.__s4.debug().solidHidden');assert not e,e;log['passed']=True;log['elapsedSeconds']=round(time.monotonic()-start,1);checkpoint('ordinary vehicle restored; no JavaScript/WebGL/page errors');b.close()
finally:
 (out/(kind+'-socket-smoke.json')).write_text(json.dumps(log,indent=2,ensure_ascii=False));srv.shutdown()
