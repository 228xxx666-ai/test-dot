"""Two real drive-through lab rigs. The test only uses ordinary menu controls and gas.
No simulation values are assigned in the page. S4_URL or S4_DIST; CHROMIUM optional."""
import json,os,threading,functools,tempfile
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
from capture_frame import snapshot
base=Path(os.environ.get('S4_DIST',Path(__file__).resolve().parents[1]/'dist'));out=Path(os.environ.get('S4_QA_OUT') or tempfile.mkdtemp(prefix='glazing-'));out.mkdir(exist_ok=True,parents=True)
class H(SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
server=None
if os.getenv('S4_URL'):url=os.getenv('S4_URL').rstrip('/')
else:
 server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(H,directory=str(base)));threading.Thread(target=server.serve_forever,daemon=True).start();url='http://127.0.0.1:'+str(server.server_port)
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM') or pw.chromium.executable_path,headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--in-process-gpu'])
 p=b.new_page(viewport={'width':960,'height':590},device_scale_factor=1);p.set_default_timeout(50000);err=[];p.on('pageerror',lambda e:err.append(str(e)))
 p.goto(url+'/?inspect=1',wait_until='networkidle',timeout=90000);read=lambda:p.evaluate('window.__s4.state()')
 def wait(j,t=105000):p.wait_for_function('()=>{const s=window.__s4?.state();return !!s && ('+j+');}',timeout=t)
 def img(n):snapshot(p,out/(n+'.jpg'),86)
 wait('s.ready && s.frames>=2');p.locator('#welcome [data-sc="3"]').click();p.locator('#welcome [data-glass-test="0"]').click();p.locator('#start').click();p.keyboard.press('c');wait("s.camera==='cockpit' && s.glass.serial===0");img('driver-view-clear')
 p.keyboard.down('w');wait("s.glass.stages.front>0 && s.glassView.panes.front.segments>0");img('driver-view-laminated')
 wait('s.z<28');p.keyboard.up('w');p.keyboard.down('Space');wait('s.kmh<2',90000);p.keyboard.up('Space');f=read();assert f['glass']['stages']=={'front':1,'rear':0,'FL':0,'FR':0,'RL':0,'RR':0},f['glass'];assert f['partDamage']['glassFront']['damage']>0 and f['rigs'][0]['impulse']>0 and f['glassView']['panes']['front']['sheetVisible'] and f['guards']==0;print('PASS drive through first actual rig: attached local star',flush=True)
 p.keyboard.press('Escape');p.locator('#pause-sheet [data-glass-test="1"]').click();p.locator('#resume-btn').click();wait('s.glassTest===1 && s.x>52.8 && s.glass.serial===0')
 p.keyboard.down('w');wait("s.glass.stages.FR===3 && s.glassView.emittedShards>0");wait('s.z<18');p.keyboard.up('w');p.keyboard.down('Space');wait('s.kmh<2',100000);p.keyboard.up('Space');s=read();assert s['glass']['stages']=={'front':0,'rear':0,'FL':0,'FR':3,'RL':0,'RR':0},s['glass'];assert s['partDamage']['glassFR']['open'] and s['partDamage']['doorFR']['damage']<.01 and s['rigs'][1]['impulse']>0 and not s['glassView']['panes']['FR']['sheetVisible'] and s['guards']==0
 p.keyboard.press('f');wait("s.camera==='inspect'");img('driver-view-side-open');p.keyboard.press('r');wait('s.glass.serial===0 && s.glassView.panes.FR.sheetVisible && !s.partDamage.glassFR.open')
 assert not err,err;print('PASS isolated tempered side window shatters, door intact, following window remains, repair restores glass',flush=True)
 (out/'glazing.json').write_text(json.dumps({'front':{'glass':f['glass'],'render':f['glassView'],'status':f['statusEvents']},'side':{'glass':s['glass'],'render':s['glassView'],'status':s['statusEvents']},'errors':err},indent=2));b.close()
if server:server.shutdown()
