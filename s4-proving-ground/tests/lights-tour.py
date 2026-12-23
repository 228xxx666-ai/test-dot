"""Desktop keys + touch lighting tour through the built/public WebGL game.
S4_URL=https://... or S4_DIST=dist; CHROMIUM and S4_QA_OUT optional.
No control, gear, lamp, scene, camera or vehicle state is injected. DOM input
is real; the read-only inspector and screen pixels are used only for checks.
"""
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
import base64,functools,io,json,os,tempfile,threading
from PIL import Image,ImageChops,ImageStat
from playwright.sync_api import sync_playwright
base=Path(os.environ.get('S4_DIST',Path(__file__).resolve().parents[1]/'dist'));out=Path(os.environ.get('S4_QA_OUT') or tempfile.mkdtemp(prefix='s4-lights-'));out.mkdir(exist_ok=True,parents=True)
class H(SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
server=None;url=os.environ.get('S4_URL','').rstrip('/')
if not url:
 server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(H,directory=str(base)));threading.Thread(target=server.serve_forever,daemon=True).start();url='http://127.0.0.1:'+str(server.server_port)
args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--in-process-gpu']
def state(p):return p.evaluate('window.__s4.state()')
def wait(p,expr,timeout=140000):
 try:p.wait_for_function('()=>{const s=window.__s4?.state();return !!s && ('+expr+')}',timeout=timeout)
 except Exception:
  try:
   print('WAIT FAILED',expr, 'errors',errors, p.evaluate('''()=>{let s=window.__s4?.state();return s?{started:s.started,ready:s.ready,frames:s.frames,camera:s.camera,dusk:s.dusk,lights:s.lights,lampView:s.lampView,signedSpeed:s.signedSpeed,inputs:s.inputs}:{text:document.body.innerText.slice(0,350)}}'''),flush=True)
  finally:raise
def frames(p,n=3):
 f=state(p)['frames'];wait(p,f's.frames>={f+n}')
def snap(p,label):
 # Capture the actual final WebGL colour buffer immediately after the app's
 # render in the same animation frame. A compositor screenshot can block for
 # over a minute on a loaded software GPU. No renderer settings are changed.
 url=p.evaluate("""()=>new Promise(resolve=>requestAnimationFrame(()=>{
    const c=document.querySelector('#game');resolve(c.toDataURL('image/png'));
 }))""");r=base64.b64decode(url.split(',',1)[1]);img=Image.open(io.BytesIO(r)).convert('RGB')
 assert max(v[1]-v[0] for v in img.getextrema())>25,'empty WebGL colour buffer'
 img.save(out/(label+'.png'));return img
def score(img1,img2,area=(.34,.575,.66,.65)):
 # Exclude HUD at corners, speedometers at bottom and the sky above the road.
 w,h=img1.size;roi=tuple(round(q*z) for q,z in zip(area,(w,h,w,h)))
 a,b=img1.crop(roi).convert('L'),img2.crop(roi).convert('L')
 diff=ImageChops.subtract(b,a)
 levels=diff.histogram();count=sum(levels)
 return {'meanWithout':ImageStat.Stat(a).mean[0],'meanWith':ImageStat.Stat(b).mean[0],
         'fractionBrighterBy6':sum(levels[6:])/count,'positiveDeltaMean':ImageStat.Stat(diff).mean[0],'roi':roi}
def watch(p,errors):
 p.on('pageerror',lambda e:(errors.append(str(e)),print('WEBGL ERROR',str(e),flush=True)))
 p.on('console',lambda m:errors.append(m.text) if m.type=='error' and 'favicon' not in m.text.lower() else None)
 p.goto(url+'/?inspect=1',wait_until='load',timeout=120000);print('GAME loaded',url,flush=True);wait(p,'s.ready && s.lights && s.lampView && s.frames>1');print('GAME optics ready',flush=True)
def check_out(p):
 s=state(p);return {'mode':s['lights']['mode'],'brake':s['lights']['brake'],'reverse':s['lights']['reverse'],
   'gear':s['gear'],'speed':s['signedSpeed'],'emitters':s['lampView']['on'],'beamsCd':s['lampView']['beams'],'dusk':s['dusk']}
data={};errors=[]
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM') or pw.chromium.executable_path,headless=True,args=args)
 p=b.new_page(viewport={'width':660,'height':405},device_scale_factor=1);p.set_default_timeout(60000)
 watch(p,errors);p.locator('[data-sc="2"]:visible').click();p.locator('#start').click();wait(p,'s.started && s.camera==="chase"')
 # Hood camera has no dashboard occluding the test asphalt.
 p.keyboard.press('c');p.keyboard.press('c');wait(p,"s.camera==='hood'");p.keyboard.press('n');wait(p,'s.dusk');frames(p,4)
 assert state(p)['lights']['mode']=='off';off=snap(p,'01-road-dusk-off')
 p.keyboard.press('l');wait(p,"s.lights.mode==='parking'&&s.lampView.plate&&!s.lampView.beams.FL&&s.lampView.on.FL.marker&&s.lampView.on.RR.marker")
 p.keyboard.press('l');wait(p,"s.lights.mode==='low'&&s.lampView.beams.FL>100&&s.lampView.beams.FR>100");frames(p)
 low_cd=state(p)['lampView']['beams']['FL'];low=snap(p,'02-road-dusk-low')
 p.keyboard.press('l');wait(p,"s.lights.mode==='high'&&s.lampView.on.FL.high&&s.lampView.on.FR.high");frames(p)
 hi_cd=state(p)['lampView']['beams']['FL'];hi=snap(p,'03-road-dusk-high');assert hi_cd>low_cd*1.4
 data['road']={'low':score(off,low),'high':score(off,hi),'farLow':score(off,low,(.43,.526,.57,.565)),'farHigh':score(off,hi,(.43,.526,.57,.565)),'candelas':[low_cd,hi_cd]}
 print('LIGHTS road',data['road'],flush=True)
 assert all(data['road'][k]['fractionBrighterBy6']>.12 for k in ('low','high')),'emitters are powered but no road illumination is visible in pixels'
 assert data['road']['farHigh']['meanWith']>data['road']['farLow']['meanWith']+3,'high beam does not visibly illuminate the farther road patch more than low beam'
 # Shift+Comma and Shift+Period exercise the actual < > shortcut keys.
 p.keyboard.press('Shift+Comma');wait(p,"s.lights.turn==='left'&&s.lampView.on.FL.indicator&&s.lampView.on.RL.indicator&&!s.lampView.on.FR.indicator")
 wait(p,"s.lights.turn==='left'&&!s.lampView.on.FL.indicator&&!s.lampView.on.RL.indicator")
 p.keyboard.press('Shift+Period');wait(p,"s.lights.turn==='right'&&s.lampView.on.FR.indicator&&s.lampView.on.RR.indicator&&!s.lampView.on.FL.indicator")
 p.keyboard.press('Slash');wait(p,"s.lights.hazard&&Object.values(s.lampView.on).every(o=>o.indicator)")
 wait(p,"s.lights.hazard&&Object.values(s.lampView.on).every(o=>!o.indicator)")
 p.keyboard.press('Slash');wait(p,"!s.lights.hazard&&s.lights.turn==='right'")
 p.keyboard.press('Period');wait(p,"s.lights.turn==='off'");p.keyboard.press('c');wait(p,"s.camera==='chase'")
 p.keyboard.down('w');wait(p,'s.signedSpeed>3.1');p.keyboard.up('w');p.keyboard.down('s')
 wait(p,'s.inputs.brake>.1&&s.lights.brake&&!s.lights.reverse&&s.lampView.on.RL.stop&&s.lampView.on.RR.stop&&s.lampView.centerStop')
 data['braking']=check_out(p);snap(p,'04-service-stop')
 wait(p,"s.signedSpeed<-.7&&s.lights.reverse&&!s.lights.brake&&s.lampView.on.RL.reverse&&s.lampView.on.RR.reverse&&!s.lampView.on.RL.stop")
 data['backing']=check_out(p);snap(p,'05-reverse-white');p.keyboard.up('s');p.keyboard.down('w')
 wait(p,'s.signedSpeed>0.6&&!s.lights.reverse&&!s.lights.brake');p.keyboard.up('w')
 assert state(p)['guards']==0;print('LIGHTS desktop shortcuts, turn phase, stop, actual reverse passed',flush=True)
 p.close()
 # Emulated Android touch: use genuine touchscreen taps, not key callbacks.
 m=b.new_page(viewport={'width':393,'height':790},device_scale_factor=1.0,is_mobile=True,has_touch=True);m.set_default_timeout(90000);watch(m,errors)
 m.locator('#start').tap();wait(m,'s.started');m.locator('#lights-btn').tap();assert m.locator('#lights-pop').is_visible()
 m.locator('#lamp-mode').tap();m.locator('#lamp-mode').tap();wait(m,"s.lights.mode==='low'&&s.lampView.beams.FR>100")
 m.locator('#signal-left').tap();wait(m,"s.lights.turn==='left'&&s.lampView.on.FL.indicator")
 m.locator('#signal-hazard').tap();wait(m,"s.lights.hazard&&s.lampView.on.FR.indicator&&s.lampView.on.RL.indicator")
 m.locator('#lamp-daylight').tap();wait(m,'s.dusk');snap(m,'06-touch-dusk-scene')
 assert m.locator('#signal-hazard').get_attribute('aria-pressed')=='true';assert m.locator('#lamp-mode-label').inner_text()=='Low'
 m.locator('[data-light-close]').tap();assert not m.locator('#lights-pop').is_visible()
 data['mobile']=check_out(m);assert state(m)['guards']==0;assert not errors,errors;b.close()
data['errors']=errors;(out/'lights-tour.json').write_text(json.dumps(data,indent=2))
if server:server.shutdown()
print('PASS: dusk pixels, optical projectors, keys, brake/backup switching and Android-sized touch controls',out,flush=True)
