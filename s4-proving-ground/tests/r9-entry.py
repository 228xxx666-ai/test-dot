"""Reproduce the user's two scenarios in ORIGINAL built bytes with real UI.
CHROMIUM=/tmp/chromium python tests/r9-entry.py --dist dist --out /tmp/qa --mode touch --case turn
Dependencies: Playwright, Chromium with WebGL 2, local capture_frame helper. No injected control,
hidden velocity, teleport, changed solver, game callback, matrix or time scaling.
"""
import argparse,base64,functools,hashlib,json,math,os,statistics,threading,traceback
from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from playwright.sync_api import sync_playwright,TimeoutError as WaitTimeout
from capture_frame import snapshot
ap=argparse.ArgumentParser()
ap.add_argument('--dist',required=True,type=Path);ap.add_argument('--out',required=True,type=Path);ap.add_argument('--mode',choices=['desktop','touch'],required=True)
ap.add_argument('--case',choices=['wall','turn','fishhook'],required=True);ap.add_argument('--public')
args=ap.parse_args();d=args.dist.resolve();out=args.out;out.mkdir(parents=True,exist_ok=True)
touch=args.mode=='touch';W,H=(880,416) if touch else (920,512)
r={'mode':args.mode,'case':args.case,'viewport':[W,H],'errors':[],'milestones':[],'assets':{str(x.relative_to(d)):hashlib.sha256(x.read_bytes()).hexdigest() for x in d.rglob('*') if x.is_file()},'physicalPhone':False}
class Server(ThreadingHTTPServer):
 daemon_threads=True
 def handle_error(self,*a):pass
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
server=Server(('127.0.0.1',0),functools.partial(Quiet,directory=str(d))) if not args.public else None
if server:threading.Thread(target=server.serve_forever,daemon=True).start()
url=args.public or f'http://127.0.0.1:{server.server_port}/'
try:
 with sync_playwright() as pw:
  br=pw.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--in-process-gpu'])
  ctx=br.new_context(viewport={'width':W,'height':H},device_scale_factor=1,has_touch=touch,is_mobile=touch)
  ctx.add_init_script(path=str(Path(__file__).with_name('r9-entry-observe.js')))
  p=ctx.new_page();p.set_default_timeout(320_000);cdp=ctx.new_cdp_session(p)
  p.on('pageerror',lambda e:r['errors'].append(str(e)))
  p.on('console',lambda e:r['errors'].append(e.text) if e.type=='error' and 'favicon' not in e.text.lower() else None)
  def observe_wait(js):
   for j in range(32):
    try:return p.wait_for_function(js,polling='raf',timeout=12000)
    except WaitTimeout:
     live=p.evaluate("()=>{let s=window.__s4?.state();return s&&{t:s.physicsClock,fr:s.frames,spec:s.spectator,z:s.z,flyZ:s.flight?.z,gear:s.gear,kmh:s.kmh,inputs:s.rawInputs,err:r9QA.last?.eyeErr,vis:document.visibilityState,focus:document.hasFocus()}}")
     print('waiting',live,flush=True)
     (out/'progress.json').write_text(json.dumps({'waiting':js,'state':live, 'events':[e['tag'] for e in r['milestones']]}))
   raise TimeoutError('No real input result: '+js)
  def wait(expr):return observe_wait('()=>{const s=window.r9QA?.last;return !!s&&('+expr+')}')
  def raw(expr):return observe_wait('()=>{const s=window.__s4?.state();return !!s&&('+expr+')}')
  def read():return p.evaluate('r9QA.last')
  def advance(n):wait(f's.t>={read()["t"]+n}')
  def setphase(k):p.evaluate('(k)=>{r9QA.phase=k}',k)
  def mark(k,shot=True):
   a=read();r['milestones'].append(dict(tag=k,**a));print(k,round(a['t'],3),round(a['kmh'],1),'roll',round(a['roll'],2),'at',round(a['x'],1),round(a['z'],1),'impact',a['impact'],flush=True)
   if shot and touch:
    name='view-'+k;p.evaluate('(tag)=>{r9QA.snapshot=tag}',name)
    observe_wait('()=>!!window.r9QA?.photos?.['+json.dumps(name)+']')
    img=p.evaluate('(tag)=>{const s=r9QA.photos[tag];delete r9QA.photos[tag];return s.image}',name)
    (out/(k+'.jpg')).write_bytes(base64.b64decode(img))
   elif shot:snapshot(p,out/(k+'.jpg'),quality=86)
   return a
  def click(sel):
   print('UI',sel,flush=True)
   getattr(p.locator(sel),'tap' if touch else 'click')()
   print('ok',sel,flush=True)
  def coords(sel):
   box=p.locator(sel).bounding_box();assert box,sel;return box['x']+box['width']/2,box['y']+box['height']/2,box['width'],box['height']
  def tip(*pts,kind='touchStart'):cdp.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':[{'id':i,'x':x,'y':y} for i,x,y in pts]})
  def point(selector,id):x,y,_,_=coords(selector);return (id,x,y)
  def down(k):
   if touch:
    sel='#throttle' if k=='w' else '#brake';pt=point(sel,1);tip(pt)
    def registered():
     return p.locator(sel).evaluate("e=>e.classList.contains('is-down')")
    if not registered():
     print('retry actual button press',p.evaluate('r9QA.touchLog.slice(-8)'),flush=True)
     tip(kind='touchEnd');x,y,w,h=coords(sel);tip((1,x-w*.32,y-h*.20))
    if not registered():raise AssertionError(('Pedal did not capture input',p.evaluate('r9QA.touchLog.slice(-8)'),pt))
    print('actual pedal acquired',sel,pt,flush=True)
   else:p.keyboard.down(k)
  def up(k):
   if touch:tip(kind='touchEnd')
   else:p.keyboard.up(k)
  p.goto(url.rstrip('/')+'/?fps=1&inspect=1',wait_until='load',timeout=120000)
  p.wait_for_function('window.__s4?.state().ready');r['browser']=br.version
  r['renderer']=p.evaluate("""()=>{let g=document.querySelector('#game').getContext('webgl2'),i=g.getExtension('WEBGL_debug_renderer_info');return i?g.getParameter(i.UNMASKED_RENDERER_WEBGL):g.getParameter(g.RENDERER)}""")
  if args.case=='wall':
   p.evaluate('r9QA.takePictures=true;r9QA.init(__s4.state());r9QA.start()');wait('true')
  click('#start');raw('s.started');click('#camera-btn');raw('s.camera==="cockpit"')
  if args.case!='wall':
   # Establish a level dry test runway without teleporting. Remove the first
   # car through Fleet; the game enters free flight from the driver's actual
   # pose. Move backward with the real flight stick or key, spawn the same
   # default sedan there. No parked object remains in its path.
   one=p.evaluate('__s4.state().activeId');click('#fleet-btn');click('#fleet-manage-tab')
   q=f'#fleet-roster [data-car-id="{one}"] '
   click(q+'[data-fleet-action="remove"]');click(q+'[data-fleet-action="confirm-remove"]');raw('s.spectator&&!s.fleet.length')
   if p.locator('#sandbox-fleet[open]').count():click('#fleet-close')
   if touch:
    fx,fy,fw,fh=coords('#s4-flight-stick');tip((19,fx,fy));tip((19,fx,fy+fh*.33),kind='touchMove')
   else:p.keyboard.down('s')
   raw('s.flight.z>=88&&s.spawnValid')
   if touch:tip(kind='touchEnd')
   else:p.keyboard.up('s')
   r['chosenSpawn']=p.evaluate('__s4.state().spawnPose')
   click('#spawn-here');raw('s.fleet.length===1&&!s.spectator');click('#camera-btn');raw('s.camera==="cockpit"')
   p.evaluate('r9QA.init(__s4.state());r9QA.start()');wait('true')
  r['landmarks']=p.evaluate('r9QA.target');r['spec']=p.evaluate('__s4.state().garage')
  wait('s.cam==="cockpit"&&s.eyeErr<.002')
  setphase('park');advance(.55);mark('park')
  if args.case=='wall':
   setphase('approach');down('w');wait('s.z<17');mark('runup')
   wait('s.z<6.2||s.impact>0');mark('preimpact',False)
   wait('s.impact>0&&s.crush>3&&!!r9QA.photos?.impact');mark('impact')
   up('w');setphase('crashed');advance(1.0);mark('settled')
   # Unmodified pointer navigation; screen-relative upward drag must give
   # the documented upward look. No pressure during the crash is generated by this.
   c=(W*.52,H*.34);end=(c[0]+22,c[1]-36)
   if touch:tip((32,*c));tip((32,*end),kind='touchMove');tip(kind='touchEnd')
   else:p.mouse.move(*c);p.mouse.down();p.mouse.move(*end,steps=2);p.mouse.up()
   wait('s.pitchLook>.06');mark('drag-up',False)
  else:
   # The longer start selected in Free flight separates the turn from the barrier.
   speed=50 if args.case=='fishhook' else 55
   setphase('accelerate');down('w');wait(f's.kmh>={speed}&&s.z<80')
   mark('turn-in',False);setphase('turn');start=read()['t']
   if args.case=='fishhook':
    assert not touch,'Use the desktop keyboard fishhook or the touch analog turn'
    p.keyboard.down('d')
    wait('s.steer>.99')
    # Right for .8 simulated second, left for 2, full gas. Reverse only
    # after observing the step in the production renderer, so log actual times.
    wait('s.t>='+str(start+.8));mark('right-loaded',False)
    p.keyboard.up('d');p.keyboard.down('a');wait('s.steer<-.99');mark('reversed',False)
    for label,offset in [('countersteer',1.45),('reaction',2.22),('end-turn',2.8)]:
     wait('s.t>='+str(start+offset));mark(label)
    p.keyboard.up('a');p.keyboard.up('w')
   elif touch:
    # Maintain a finger on the real gas pedal at 30%, while the other
    # finger requests 65% steering travel to the right.
    gx,gy,gw,gh=coords('#throttle');sx,sy,sw,sh=coords('#steer')
    g=(1,gx,gy+.70*max(27,gh*.67));st=(2,sx+(.045+.955*.65)*max(15,sw*.40),sy)
    tip(g,kind='touchMove');tip(g,st)
   else:
    # Keyboard has no analog gas or steer: release W and hold D at 55.
    p.keyboard.up('w');p.keyboard.down('d')
   if args.case!='fishhook':
    wait('s.steer>.5');mark('wheel-on',False)
    for label,offset in [('corner',.8),('loaded',1.55),('end-turn',2.0)]:
     wait('s.t>='+str(start+offset));mark(label)
    if touch:tip(kind='touchEnd')
    else:p.keyboard.up('d')
   setphase('recover');advance(.8);mark('release')
  r['navigationCount']=p.evaluate("performance.getEntriesByType('navigation').length")
  rows=p.evaluate('r9QA.stop=true;r9QA.rows');r['pointerLog']=p.evaluate('r9QA.touchLog')
  if touch:snapshot(p,out/'mobile-controls-after.jpg',quality=84)
  if args.case=='wall':
   photos=p.evaluate('r9QA.photos');r['framePhotos']={}
   for stage,photo in photos.items():
    (out/(stage+'-frame.jpg')).write_bytes(base64.b64decode(photo.pop('image')))
    r['framePhotos'][stage]=photo
   assert {'park','impact'}==photos.keys()
  r['completed']=True;br.close()
except BaseException as e:
 print('FAILURE',repr(e),flush=True);r['failure']=str(e);r['completed']=False
 try:rows=p.evaluate('r9QA.rows')
 except:rows=[]
 raise
finally:
 if server:server.shutdown()
 (out/'run.json').write_text(json.dumps(r,ensure_ascii=False,indent=2)+'\n')
 (out/'trace.json').write_text(json.dumps(rows,ensure_ascii=False,separators=(',',':'))+'\n')
