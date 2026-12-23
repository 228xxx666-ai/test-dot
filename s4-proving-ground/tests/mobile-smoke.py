"""Integration test: real WebGL2 and independent CDP multi-touch in the built game.
Usage: python tests/mobile-smoke.py [portrait] [landscape], after npm run build.
Requires: pip install playwright; python -m playwright install chromium.
Set S4_DIST or S4_URL and CHROMIUM to select a local build or live public URL and browser.
"""
import os,sys,threading,functools,math,tempfile
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
base=Path(os.environ.get('S4_DIST',Path(__file__).resolve().parents[1]/'dist'));out=Path(os.environ.get('S4_QA_OUT') or tempfile.mkdtemp(prefix='s4-qa-'));out.mkdir(exist_ok=True,parents=True)
class H(SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
server=None
if os.environ.get('S4_URL'):
 url=os.environ['S4_URL'].rstrip('/')+'/?inspect=1'
else:
 server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(H,directory=str(base)))
 threading.Thread(target=server.serve_forever,daemon=True).start()
 url=f'http://127.0.0.1:{server.server_port}/?inspect=1'
def run(pw,mode):
 w,h=(390,844) if mode=='portrait' else (844,390)
 b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM') or pw.chromium.executable_path,headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--in-process-gpu'])
 c=b.new_context(viewport={'width':w,'height':h},has_touch=True,is_mobile=True,device_scale_factor=1)
 p=c.new_page();err=[];p.set_default_timeout(30000)
 p.on('pageerror',lambda e:err.append(str(e)))
 p.on('console',lambda msg:print('CONSOLE',msg.type,msg.text[:220],flush=True) if msg.type in ('error','warning') and 'ReadPixels' not in msg.text else None)
 p.goto(url,wait_until='load',timeout=90000);p.wait_for_function('window.__s4?.state().ready && window.__s4.state().frames>1',timeout=120000)
 def st():return p.evaluate('window.__s4.state()')
 def wait(js,t=40000):return p.wait_for_function('()=>{const s=window.__s4.state();return ('+js+');}',timeout=t)
 def frames(n):z=st()['frames'];wait(f's.frames>={z+n}',t=90000)
 def snap(suffix):p.screenshot(path=str(out/f'{mode}-{suffix}.png'),timeout=70000)
 def tap(selector):p.locator(selector).tap()
 def rect(id):
  r=p.locator(id).bounding_box();assert r and min(r['x'],r['y'])>=-1 and r['x']+r['width']<=w+1 and r['y']+r['height']<=h+1,(id,r)
  return r
 def center(id):
  r=rect(id);return r['x']+r['width']/2,r['y']+r['height']/2
 print('READY',mode,'screenshots:',str(out),flush=True)
 rect('#welcome');snap('welcome')
 for i in [1,2,0]:
  tap(f'#welcome button[data-sc="{i}"]');wait(f's.scenario==={i}')
 tap('#start');wait('s.started && !s.paused')
 for k in ['#steer','#throttle','#brake','#handbrake','#reverse-btn','#slow-btn','#wire-btn','#camera-btn','#pause-btn','.status-slab','.instruments']:rect(k)
 # Reverse toggle only when stopped; keyboard/desktop shortcuts tested separately.
 tap('#reverse-btn');wait('s.reverse');tap('#reverse-btn');wait('!s.reverse')
 tap('#slow-btn');wait('s.slow');tap('#wire-btn');wait('s.wire');tap('#camera-btn');wait("s.camera==='hood'")
 tap('#camera-btn');wait("s.camera==='chase'");tap('#wire-btn');wait('!s.wire');tap('#slow-btn');wait('!s.slow')
 cd=c.new_cdp_session(p)
 def te(kind,pts):
  cd.send('Input.dispatchTouchEvent',dict(type=kind,touchPoints=pts))
 def pt(x,y,i):return dict(x=x,y=y,id=i,radiusX=4,radiusY=4)
 x,y=center('#steer');ax,ay=center('#throttle');cx,cy=w*.59,h*.40
 before=st()
 te('touchStart',[pt(x,y,1)])
 te('touchMove',[pt(x+25,y,1)])
 te('touchStart',[pt(x+25,y,1),pt(ax,ay,2)])
 te('touchStart',[pt(x+25,y,1),pt(ax,ay,2),pt(cx,cy,3)])
 te('touchMove',[pt(x+25,y,1),pt(ax,ay+9,2),pt(cx+34,cy+18,3)])
 wait('s.inputs.steer>.30 && s.inputs.throttle>.40 && s.kmh>1.0',t=90000)
 frames(4);after=st()
 assert math.hypot(float(after['x'])-before['x'],float(after['z'])-before['z'])>.015,(before,after)
 assert abs(after['yaw']-before['yaw'])>.01 or abs(after['pitch']-before['pitch'])>.01,(before,after)
 snap('run')
 te('touchEnd',[]);wait('Math.abs(s.inputs.steer)<.01 && s.inputs.throttle<.01')
 bx,by=center('#brake');hx,hy=center('#handbrake')
 te('touchStart',[pt(bx,by,1)]);te('touchStart',[pt(bx,by,1),pt(hx,hy,2)]);wait('s.inputs.brake>.9 && s.inputs.handbrake>.9')
 te('touchCancel',[]);wait('s.inputs.brake<.01 && s.inputs.handbrake<.01')
 tap('#pause-btn');wait('s.paused');rect('#pause-sheet .card');tap('#mute-btn');tap('#pause-sheet button[data-sc="1"]');wait('s.scenario===1')
 if st()['paused']:tap('#resume-btn')
 wait('!s.paused && s.started');tap('#reset-btn');wait('s.kmh<2.8')
 assert not err,err
 print('PASS',mode,'real steering, throttle, simultaneous orbit, brake/handbrake, repair, R/D, cameras, overlays, scenario switch and menu',flush=True)
 b.close()
if __name__=='__main__':
 assert not server or (base/'index.html').is_file(),base
 with sync_playwright() as pw:
  for mode in sys.argv[1:] or ['portrait','landscape']:run(pw,mode)
 if server:server.shutdown()
