"""Public-entry, read-only-inspector smoke test for local FPS meter / render-quality controls.
Set S4_URL or S4_DIST and CHROMIUM as for other browser tests. No data are submitted.
Uses genuine tap gestures in an emulated mobile Chromium viewport, not a physical phone
or a comparative speed measurement. Reloads keep the same isolated browser context.
"""
from pathlib import Path
import threading,os,functools,json
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from playwright.sync_api import sync_playwright
class Handler(SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
server=None
try:
 if os.environ.get('S4_URL'):url=os.environ['S4_URL'].rstrip('/')
 else:
  base=Path(os.environ.get('S4_DIST',Path(__file__).resolve().parents[1]/'dist'));server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(base)));threading.Thread(target=server.serve_forever,daemon=True).start();url='http://127.0.0.1:'+str(server.server_port)
 with sync_playwright() as pw:
  br=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM') or pw.chromium.executable_path,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--in-process-gpu'])
  try:
   p=br.new_page(viewport={'width':480,'height':650},has_touch=True,is_mobile=True)
   p.set_default_timeout(60000)
   errors=[];milestones=[];p.on('pageerror',lambda e:errors.append(str(e)))
   p.on('console',lambda e:errors.append(e.text) if e.type=='error' and 'favicon' not in e.text.lower() else None)
   entry=url+'/?fps=1&inspect=1'
   def state():return p.evaluate("()=>{const s=window.__s4.state();return {quality:s.quality,adaptiveResolution:s.adaptiveResolution,fps:s.localFrameMeter,paused:s.paused,ready:s.ready,started:s.started,frames:s.frames}}")
   def ready():p.wait_for_function('window.__s4?.state().ready && window.__s4.state().frames>1',polling=250,timeout=90000)
   def tap(selector):p.locator(selector).tap()
   def check(name,on,atFull=False,ui=False):
    s=state();assert s['adaptiveResolution'] is on,(name,s)
    if atFull:assert s['quality']==1,(name,s)
    sample=dict(name=name,quality=s['quality'],adaptiveResolution=s['adaptiveResolution'],paused=s['paused'])
    if ui:
     field=p.locator('#env-adaptive');assert field.is_visible() and field.is_checked()==on,(name,'UI checkbox',s)
     b=field.bounding_box();assert b and b['x']>=0 and b['y']>=0 and b['x']+b['width']<=480.5 and b['y']+b['height']<=650.5,(name,'checkbox outside viewport',b)
     sample['uiChecked']=field.is_checked()
    milestones.append(sample)
   def options():
    tap('#pause-btn');tap('#environment-btn')
    assert state()['paused'] and p.locator('#env-adaptive').is_visible()
   def resume():tap('#env-back');tap('#resume-btn')
   p.goto(entry);ready()
   assert p.evaluate("document.documentElement.dataset.touch")== 'true'
   check('clean context before start',False,True)
   tap('#start')
   p.wait_for_function('window.__s4.state().localFrameMeter?.fps>0 && document.querySelector("#s4-fps").textContent.includes("ms/tick")',polling=250,timeout=65000)
   meter=state()['fps'];label=p.locator('#s4-fps').inner_text();assert meter['pixelScale']==1,(label,meter)
   check('after gameplay FPS sample',False,True)
   options();check('quality opt-in defaults off in visible UI',False,True,True)
   tap('#env-adaptive');check('opted in by touch',True,False,True)
   assert state()['paused'],'enabling adaptive resolution must not resume physics'
   p.reload();ready();check('persisted on after reload',True,False)
   tap('#start');options();check('visible persisted checkbox',True,False,True)
   tap('#env-adaptive');check('off restores full quality immediately, while paused',False,True,True)
   resume();check('full quality after resume',False,True)
   p.reload();ready();check('persisted off after reload',False,True)
   tap('#start');options();tap('#env-adaptive');check('second explicit opt-in',True,False,True)
   tap('#env-reset');check('Reset to defaults restores fixed resolution',False,True,True)
   assert not errors,errors
   print(json.dumps({'actualEntry':True,'label':label,'diagnostic':meter,'qualityMilestones':milestones,'scope':'Functional check only, no speed comparison; Chromium SwiftShader; emulated Android touch viewport 480x650','errors':errors}))
  finally:br.close()
finally:
 if server:server.shutdown()
