"""Drives an unmodified car against the two glazing rigs through the real web entry point.
Records the driver's clear view, then true local glass damage and repair.
S4_URL=https://... or S4_DIST=dist; optional CHROMIUM=/path/to/chrome, S4_QA_OUT.
No test injects glass damage, vehicle speed, or a wreck pose into the page.
"""
import json,os,threading,functools,tempfile
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
from capture_frame import snapshot
base=Path(os.environ.get('S4_DIST',Path(__file__).resolve().parents[1]/'dist'));out=Path(os.environ.get('S4_QA_OUT') or tempfile.mkdtemp(prefix='s4-glass-'));out.mkdir(exist_ok=True,parents=True)
class H(SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
server=None
if os.environ.get('S4_URL'):url=os.environ['S4_URL'].rstrip('/')
else:
 server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(H,directory=str(base)))
 threading.Thread(target=server.serve_forever,daemon=True).start();url='http://127.0.0.1:'+str(server.server_port)
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM') or pw.chromium.executable_path,headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--in-process-gpu'])
 page=b.new_page(viewport={'width':960,'height':590},device_scale_factor=1);page.set_default_timeout(40000);err=[]
 page.on('pageerror',lambda e:err.append(str(e)))
 page.on('console',lambda msg:err.append(msg.text) if msg.type=='error' and 'favicon' not in msg.text.lower() else None)
 page.goto(url+'/?inspect=1',wait_until='load',timeout=90000)
 def read():return page.evaluate('window.__s4.state()')
 def wait(j,t=150000):return page.wait_for_function('()=>{const s=window.__s4?.state();return !!s && ('+j+');}',timeout=t)
 def img(name):snapshot(page,out/('glass-'+name+'.jpg'),quality=91)
 def summary(state):return {k:state[k] for k in ('physicsClock','camera','kmh','z','glass','glassView','frontCrushCm','guards')}
 wait('s.ready && s.glassView?.panes.front && s.frames>1')
 page.locator('#welcome [data-sc="3"]').click();wait('s.scenario===3 && s.glassTest===0')
 page.locator('#start').click();page.keyboard.press('c');wait("s.camera==='cockpit'")
 pristine=summary(read());assert all(v['stage']==0 and not v['open'] and not v['segments'] for v in pristine['glassView']['panes'].values())
 img('01-driver-clear');print('GLASS clear cockpit',flush=True)
 # Glancing local central impact in the windshield station; no synthetic glass damage.
 page.keyboard.down('w');wait("s.glassView.panes.front.segments>0 && s.glassView.panes.front.sheetVisible",160000);page.keyboard.up('w')
 hit=summary(read());page.mouse.move(380,273);page.mouse.down();page.mouse.move(519,267,steps=6)
 img('02-driver-cracked');page.mouse.up();print('GLASS windshield / real head',hit,flush=True)
 assert hit['glassView']['panes']['front']['hits']>=1 and all(v['stage']==0 for k,v in hit['glassView']['panes'].items() if k!='front')
 page.keyboard.press('Escape');wait('s.paused');page.locator('#pause-sheet [data-glass-test="1"]').click();wait('s.glassTest===1 && s.x>50 && s.glass.serial===0')
 page.locator('#resume-btn').click();wait('!s.paused');page.keyboard.press('c');wait("s.camera==='cockpit'")
 # Look toward the front passenger window using the same orbit control the player uses.
 page.mouse.move(300,280);page.mouse.down();page.mouse.move(570,278,steps=6);page.mouse.up()
 page.evaluate("""()=>{window.__glassTimeline=[];let last='';function observe(){
 let s=__s4.state(),o=s.glassView,k=JSON.stringify(s.glass.stages)+'/'+(o.activeShards>0);
 if(k!==last&&__glassTimeline.length<80){last=k;__glassTimeline.push({clock:s.physicsClock,stages:{...s.glass.stages},shards:o.activeShards});}
 if(__glassTimeline.length<80)requestAnimationFrame(observe);}observe();}""")
 page.keyboard.down('w');wait('s.z<33');page.keyboard.press('t');wait('s.slow')
 wait("s.glassView.panes.FR.open && s.glassView.emittedShards>0",160000);page.keyboard.up('w')
 ext=summary(read());assert not ext['glassView']['panes']['FR']['sheetVisible'] and ext['glassView']['panes']['FR']['segments']==0
 # Player looks right; do not change the sim or place a developer-only camera.
 page.mouse.move(325,280);page.mouse.down();page.mouse.move(620,278,steps=6)
 img('03-passenger-aperture');page.mouse.up()
 assert all(v['stage']==0 and v['sheetVisible'] for k,v in ext['glassView']['panes'].items() if k!='FR'),ext
 hist=page.evaluate('window.__glassTimeline');assert any(x['shards']>0 for x in hist),hist
 assert ext['guards']==0
 page.keyboard.press('r')
 wait("s.frontCrushCm<2 && s.glass.serial===0 && Object.values(s.glassView.panes).every(p=>p.stage===0&&p.segments===0&&p.sheetVisible) && s.glassView.activeShards===0")
 page.wait_for_function("document.querySelector('#status-lines')?.textContent.includes('Vehicle reset')",timeout=20000)
 assert all(not any(q in text.lower() for q in ['detached','cracked','shattered','ejected']) for text in page.locator('#status-lines li').all_text_contents())
 fixed=summary(read());assert not err,err
 (out/'glass-tour.json').write_text(json.dumps({'pristine':pristine,'windshield':hit,'side':ext,'sideTimeline':hist,'repair':fixed,'consoleErrors':err},ensure_ascii=False,indent=2))
 print('PASS real windshield and side impact rigs; localized cockpit crack, independent opening/shards, intact others and restored optics',out,flush=True);b.close()
if server:server.shutdown()
