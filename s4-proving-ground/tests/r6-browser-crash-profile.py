"""One cold tab, start at rest, up to four real-input wall runs, no repair/respawn, 120 s total.
Run on the test-only instrumented bundle. Pair a baseline and candidate using the same UI shell.
Machine, GPU backend and concurrent host load matter; these are not estimates of phones' FPS.
"""
from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
import functools,threading,os,sys,json,time,statistics,math
from playwright.sync_api import sync_playwright
base,out=Path(sys.argv[1]),Path(sys.argv[2]);testsecs=float(sys.argv[3]) if len(sys.argv)>3 else 122
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
srv=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=str(base)));threading.Thread(target=srv.serve_forever,daemon=True).start()
res={'protocol':'Cold tab; untouched single S4; start from rest at 13 m; actual keyboard W/S to hit, reverse clear and hit again. No reset, teleport, repair, injected speed or paused clocks. rAF is wall time, renderSubmit is main-thread CPU including driver waits, NOT a GPU timer. No forced GC.','device':'Chromium headless / software Vulkan SwiftShader / one desktop viewport 800x500 @1','captures':[],'errors':[]}
def persist():out.write_text(json.dumps(res,ensure_ascii=False,separators=(',',':')))
try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--in-process-gpu','--enable-precise-memory-info'])
  p=b.new_page(viewport={'width':800,'height':500},device_scale_factor=1);p.set_default_timeout(90000);p.on('pageerror',lambda e:res['errors'].append(str(e)))
  p.goto('http://127.0.0.1:%s/?inspect=1'%srv.server_port,wait_until='load');p.wait_for_function('window.__s4?.state().ready')
  res['browser']=b.version;res['renderer']=p.evaluate("""()=>{const gl=document.querySelector('canvas').getContext('webgl2'),i=gl.getExtension('WEBGL_debug_renderer_info');return i?gl.getParameter(i.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER)}""")
  # Frozen-shell protocol uses the genuine R5 station selector, pedals and following camera.
  p.locator('#welcome [data-run="0"]').click();p.locator('#start').click();p.wait_for_function('window.__s4.state().started')
  p.evaluate('window.__r6p.begin()');start=time.monotonic()
  def mark(s):p.evaluate('(s)=>window.__r6p.mark(s)',s)
  def sample(k):
   d=p.evaluate("""()=>{const s=__s4.state(),m=__r6p.gfx.info.memory;return {wallMs:performance.now()-__r6p.epoch,frames:s.frames,broken:s.broken,plastified:s.plastified,frontCrushCm:s.frontCrushCm,detached:s.detached,impactSerial:s.impact.serial,simTimeS:s.physicsClock,kmh:s.kmh,x:s.x,z:s.z,dpr:s.dpr,calls:s.calls,triangles:s.tris,geometries:m.geometries,textures:m.textures,usedJSHeapBytes:performance.memory?.usedJSHeapSize}}""")
   res['captures'].append({'label':k,**d});print(k,round(d['wallMs']/1000,1),'z',d['z'],'broken',d['broken'],'fp?',d['dpr'],flush=True);return d
  def wait(js,t=35):p.wait_for_function('()=>{const c=__r6p.car,s=c.sim,p=c.pose();return '+js+'}',polling=160,timeout=int(t*1000))
  sample('start');time.sleep(5);sample('clean')
  for i,dist in enumerate([8,11,14,None]):
   idx=i+1;before=sample('before contact '+str(idx));mark('approach'+str(idx));p.keyboard.down('w')
   try:
    # Contact report is a physical contact, not a velocity threshold. After the first pass we require
    # a new report and reaching the barrier with the same car that actually reversed clear.
    wait('s.lastImpact.serial>'+str(before['impactSerial'])+' && p.z<.4',50)
   except Exception as e:
    res['driveStopped']={'pass':idx,'phase':'contact','reason':'did not reach barrier with real input before timeout'};p.keyboard.up('w');break
   p.keyboard.up('w');mark('after'+str(idx));time.sleep(2);c=sample('contact '+str(idx))
   if dist is None:break
   mark('reverse'+str(idx));p.keyboard.down('s')
   try:wait('p.z>'+str(dist),35)
   except Exception as e:
    res['driveStopped']={'pass':idx,'phase':'reverse','reason':'damaged car did not reverse to next mark before timeout'};p.keyboard.up('s');break
   p.keyboard.up('s');p.keyboard.down('Space');mark('brake'+str(idx))
   try:wait('Math.hypot(p.velocity.x,p.velocity.z)<.5',15)
   except Exception:pass
   p.keyboard.up('Space');sample('physically clear '+str(idx))
  mark('wreck');sample('wreck start');left=testsecs-(time.monotonic()-start)
  if left>0:time.sleep(left)
  sample('end');res['columns'],res['rows']=p.evaluate('[__r6p.columns,__r6p.rows]');res['navigationCount']=p.evaluate('performance.getEntriesByType("navigation").length');persist();b.close()
finally:
 persist();srv.shutdown()
