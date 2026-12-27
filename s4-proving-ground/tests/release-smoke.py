"""Short final real-page check, including the actual published branch of the UI.
S4_URL=https://... else S4_DIST=dist; CHROMIUM optional; mode desktop|touch.
Use the larger feature-specific suites for deformation, glazing, grip and LEDs."""
import os,sys,threading,functools,json,tempfile
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
from capture_frame import snapshot
mode=sys.argv[1] if len(sys.argv)>1 else 'desktop';mob=mode=='touch'
out=Path(os.environ.get('S4_QA_OUT') or tempfile.mkdtemp(prefix='release-check-'));out.mkdir(exist_ok=True,parents=True)
class H(SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
server=None
if os.getenv('S4_URL'):url=os.getenv('S4_URL').rstrip('/')
else:
 server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(H,directory=os.getenv('S4_DIST',str(Path(__file__).resolve().parents[1]/'dist'))));threading.Thread(target=server.serve_forever,daemon=True).start();url='http://127.0.0.1:'+str(server.server_port)
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM') or pw.chromium.executable_path,headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--in-process-gpu','--num-raster-threads=2'])
 ctx=b.new_context(viewport={'width':390 if mob else 900,'height':740 if mob else 570},device_scale_factor=1,has_touch=mob,is_mobile=mob)
 p=ctx.new_page();p.set_default_timeout(100000);errs=[];p.on('pageerror',lambda e:errs.append(str(e)));p.goto(url+'/?inspect=1',wait_until='load',timeout=120000)
 def wait(t):
  print('wait',t,flush=True);p.wait_for_function('()=>{const s=window.__s4?.state();return !!s && ('+t+');}',timeout=100000)
 def hit(selector):
  print('use',selector,flush=True);w=p.locator(selector);w.tap() if mob else w.click()
 def st():return p.evaluate('window.__s4.state()')
 wait('s.ready && s.frames>1 && s.lights && s.sky')
 assert p.locator('html').get_attribute('lang')=='en'
 assert p.locator('#welcome [data-sc],#welcome [data-pad]').count()==0,'obsolete spawn chooser has returned'
 hit('#start');wait("s.started && s.surfaceId==='dry' && s.audio.state==='running'")
 hit('#camera-btn');wait("s.camera==='cockpit' && Math.abs(s.cameraEye.y-s.y-1.16)<.18")
 hit('#lights-btn');hit('#lamp-mode');hit('#lamp-mode');hit('#signal-hazard');wait("s.lights.mode==='low' && s.lights.hazard && s.lampView.beams.FL>0")
 hit('[data-light-close]');hit('#pause-btn');hit('#environment-btn');hit('[data-env-preset="night"]');wait("s.paused && s.environment.hour===0 && s.sky.night>.97")
 hit('#env-back');hit('#resume-btn');wait('!s.paused');hit('#widgets-btn')
 assert p.locator('[data-widget-config="damage"]').is_visible() and p.locator('[data-widget-config="digital"]').is_visible()
 hit('#catalog-done');wait('!s.paused')
 if mob:
  q=p.locator('#throttle').bounding_box();c=ctx.new_cdp_session(p);c.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':q['x']+q['width']/2,'y':q['y']+q['height']/2,'id':3}]});wait('s.signedSpeed>1');c.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]});c.detach()
 else:
  p.keyboard.down('w');wait('s.signedSpeed>1');p.keyboard.up('w')
 s=st();assert s['guards']==0 and s['partDamage']['hood']['damage']<.01 and s['glass']['serial']==0 and not errs,(s['guards'],s['glass'],errs)
 result={'mode':mode,'location':url,'vehicleKmh':s['kmh'],'drawCalls':s['calls'],'emitterCandela':s['lampView']['beams'],'surface':s['surfaceLabel'],'nightHour':s['environment']['hour'],'audio':s['audio']['state'],'errors':errs}
 print('PASS',json.dumps(result,ensure_ascii=False),flush=True);(out/(mode+'-verified.json')).write_text(json.dumps(result,indent=2));ctx.close();b.close()
if server:server.shutdown()
