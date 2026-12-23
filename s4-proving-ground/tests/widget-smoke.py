"""Actual browser entry, mouse and touchscreen: display, add/remove, drag, resize, reload and reset.
CHROMIUM=/path/to/chrome S4_QA_OUT=/tmp/proof python tests/widget-smoke.py [desktop|portrait|landscape]
"""
import os,sys,threading,functools,tempfile,json
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
from capture_frame import snapshot
base=Path(os.environ.get('S4_DIST',Path(__file__).resolve().parents[1]/'dist'));out=Path(os.environ.get('S4_QA_OUT') or tempfile.mkdtemp(prefix='s4-widget-'));out.mkdir(exist_ok=True,parents=True)
class H(SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
server=None
if os.environ.get('S4_URL'):url=os.environ['S4_URL'].rstrip('/')
else:
 server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(H,directory=str(base)))
 threading.Thread(target=server.serve_forever,daemon=True).start();url='http://127.0.0.1:'+str(server.server_port)
def run(pw,mode):
 w,h=(960,600) if mode=='desktop' else (390,844) if mode=='portrait' else (844,390)
 touch=mode!='desktop';b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM') or pw.chromium.executable_path,headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--in-process-gpu'])
 c=b.new_context(viewport={'width':w,'height':h},device_scale_factor=1,has_touch=touch,is_mobile=touch);p=c.new_page();err=[];p.set_default_timeout(40000);p.on('pageerror',lambda e:err.append(str(e)))
 p.on('console',lambda e:err.append(e.text) if e.type=='error' and 'favicon' not in e.text.lower() else None)
 def mark(name):snapshot(p,out/f'{mode}-{name}.jpg')
 def hit(selector):
  el=p.locator(selector);el.tap() if touch else el.click()
 def st():return p.evaluate('window.__s4.state()')
 def wait(j,t=100000):p.wait_for_function('()=>{const s=window.__s4?.state();return !!s&&('+j+');}',timeout=t)
 def box(el):
  r=p.locator(el).bounding_box();assert r and r['x']>=-1 and r['y']>=-1 and r['x']+r['width']<=w+1 and r['y']+r['height']<=h+1,(el,r);return r
 def start():wait('s.ready && s.frames>1');hit('#start');wait('s.started && !s.paused')
 p.goto(url+'/?inspect=1',wait_until='load',timeout=90000);start();probe='#widget-digital'
 assert p.locator('html').get_attribute('lang')=='en'
 assert p.locator('#widget-test,[data-widget-config=test]').count()==0
 for kind in ['dial','digital','damage']:box('#widget-'+kind)
 assert p.locator('#instrument-damage [data-part=hood]').count()==1
 assert p.locator('#instrument-dial [data-readout=speed]').count()>0 and p.locator('#instrument-digital [data-readout=speed]').count()>0
 mark('instruments');old=box(probe)
 hit('#widgets-btn');wait('s.paused');box('.catalog');assert p.locator('#widget-list [data-widget-toggle]').count()==4
 for k in ['digital','status','damage','dial']:
  t=f'[data-widget-toggle="{k}"]';hit(t);assert p.locator('#widget-'+k).is_hidden()
  if k!='status':hit(t);assert p.locator('#widget-'+k).is_visible()
 hit('[data-widget-pick=digital]');hit('#widget-plus');larger=int(p.locator('#widget-size-value').inner_text().split()[0])
 assert larger>old['width']+3,(old,larger)
 mark('catalog');hit('#catalog-arrange');p.locator('#arrange-bar').wait_for();r=box(probe);cd=c.new_cdp_session(p)
 def drag(x,y,dx,dy):
  if touch:
   def at(xx,yy):return [dict(x=xx,y=yy,id=1,radiusX=4,radiusY=4)]
   cd.send('Input.dispatchTouchEvent',dict(type='touchStart',touchPoints=at(x,y)))
   for i in range(1,6):cd.send('Input.dispatchTouchEvent',dict(type='touchMove',touchPoints=at(x+dx*i/5,y+dy*i/5)))
   cd.send('Input.dispatchTouchEvent',dict(type='touchEnd',touchPoints=[]))
  else:p.mouse.move(x,y);p.mouse.down();p.mouse.move(x+dx,y+dy,steps=6);p.mouse.up()
 drag(r['x']+r['width']*.45,r['y']+r['height']*.43,42,-52);m=box(probe)
 assert m['x']>r['x']+22 and m['y']<r['y']-25,('move',r,m)
 knob=box(probe+' .widget-resizer');drag(knob['x']+knob['width']*.55,knob['y']+knob['height']*.55,19,9)
 s=box(probe);assert s['width']>m['width']+8,('resize',s,m);hit('#arrange-done');wait('!s.paused')
 assert p.locator('#widget-status').is_hidden();mark('arranged')
 p.reload(wait_until='load',timeout=90000);start();rest=box(probe)
 assert p.locator('#widget-status').is_hidden()
 for v in ['x','y','width']:assert abs(rest[v]-s[v])<2,(v,s,rest)
 hit('#pause-btn');wait('s.paused');hit('#menu-widgets');box('.catalog');hit('#catalog-reset');hit('#catalog-done');wait('s.paused')
 assert p.locator('#pause-sheet').is_visible();hit('#resume-btn');wait('!s.paused')
 assert p.locator('#widget-status').is_visible();reset=box(probe);assert abs(reset['width']-old['width'])<1.5
 assert not err,err
 print('PASS',mode,'4 independent apps, catalog, drag, resize, saved reload, reset; status removed; session pause restored',json.dumps({'old':old,'saved':s,'restored':rest}),flush=True);b.close()
with sync_playwright() as pw:
 for mode in sys.argv[1:] or ['desktop','portrait','landscape']:run(pw,mode)
if server:server.shutdown()
