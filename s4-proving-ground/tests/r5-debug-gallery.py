"""Capture the undamaged narrow collision primitives through the normal game UI.
No physics setters. Two good canvas frames must be captured in succession. A
uniform inter-frame during adaptive canvas resizing is not a useful picture.
"""
import base64,functools,hashlib,io,json,os,shutil,sys,threading
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright
from PIL import Image,ImageStat
kind=sys.argv[1];assert kind in ('desktop','touch');mobile=kind=='touch';root=Path(os.environ.get('S4_DIST',Path(__file__).resolve().parents[1]/'dist'));out=Path(sys.argv[2]);out.mkdir(exist_ok=True,parents=True)
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
srv=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=root));threading.Thread(target=srv.serve_forever,daemon=True).start()
hashes={str(f.relative_to(root)):hashlib.sha256(f.read_bytes()).hexdigest() for f in [root/'index.html',*sorted((root/'assets').glob('*'))]};checks=[]
try:
 with sync_playwright() as pw:
  W,H=(390,780) if mobile else (1056,685);b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM') or shutil.which('chromium'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--in-process-gpu']);ctx=b.new_context(viewport={'width':W,'height':H},device_scale_factor=1,has_touch=mobile,is_mobile=mobile);page=ctx.new_page();client=ctx.new_cdp_session(page)
  page.set_default_timeout(120000);errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('console',lambda msg:errors.append(msg.text) if msg.type=='error' else None);page.goto(f'http://127.0.0.1:{srv.server_port}/?inspect=1',wait_until='load',timeout=150000)
  page.wait_for_function('()=>window.__s4?.state().frames>1');act=lambda s:page.locator(s).tap() if mobile else page.locator(s).click();act('#welcome [data-run="0"]');act('#start');page.wait_for_function('()=>window.__s4.state().started');act('#wire-btn');page.wait_for_function('()=>window.__s4.debug().active');
  if not page.evaluate('window.__s4.debug().expanded'):act('#s4d-expand')
  page.locator('#s4d-mode').select_option('contact');page.wait_for_function('()=>window.__s4.debug().view.contactFaces>50');page.locator('#s4d-tab').select_option('summary');act('#inspect-btn')
  from r5_debug_screens import intact
  intact(page,client,act,mobile,W,H,out,hashes);assert not errors,errors;b.close()
finally:srv.shutdown()
