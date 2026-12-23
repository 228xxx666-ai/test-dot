"""Drive the compiled game in Chromium via keyboard and mouse; inspector is read-only.
CHROMIUM=/path/to/chrome python tests/desktop-smoke.py [--local|https://host] [output]
"""
import os,json,sys,math,threading,functools
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
base=sys.argv[1] if len(sys.argv)>1 else '--local';out=Path(sys.argv[2] if len(sys.argv)>2 else 'playwright-report');out.mkdir(parents=True,exist_ok=True)
if base=='--local':
 class H(SimpleHTTPRequestHandler):
  def log_message(self,*a):pass
 server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(H,directory=str(Path(__file__).resolve().parents[1]/'dist')))
 threading.Thread(target=server.serve_forever,daemon=True).start();base='http://127.0.0.1:'+str(server.server_port)
base=base.rstrip('/'); errors=[];notes=[];results=[]
def chk(name,val):
 if not val:raise AssertionError(name)
 results.append(name);print('PASS',name,flush=True)
with sync_playwright() as pw:
 opts=dict(headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--in-process-gpu'])
 if os.getenv('CHROMIUM'):opts['executable_path']=os.getenv('CHROMIUM')
 b=pw.chromium.launch(**opts);p=b.new_page(viewport={'width':1056,'height':665},device_scale_factor=1);p.set_default_timeout(45000)
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.on('console',lambda m:(errors if m.type=='error' else notes).append(m.text) if m.type in ('warning','error') else None)
 p.goto(base+'/?inspect=1',wait_until='networkidle',timeout=90000)
 st=lambda:p.evaluate('window.__s4.state()')
 def wait(s,time=65000):p.wait_for_function('()=>window.__s4&&('+s+')',timeout=time)
 def shot(n):p.screenshot(path=str(out/(n+'.jpg')),type='jpeg',quality=84,timeout=45000)
 try:wait('window.__s4.state().frames>3',65000)
 except:print('Startup error',errors,notes,p.locator('body').inner_text()[:1000],flush=True);raise
 chk('Boot + real finite model + WebGL draw',st()['nodes']>200 and st()['beams']>600 and st()['calls']>0)
 shot('title');p.locator('#start').click();chk('Start session',st()['started'])
 p.keyboard.down('w');wait('window.__s4.state().kmh>28');shot('desktop')
 chk('Engine pulls vehicle physically along first strip',st()['z']<44 and st()['rpm']>1600)
 wait('window.__s4.state().broken>0&&window.__s4.state().impact.serial>0',100000);p.keyboard.up('w')
 wait('window.__s4.state().kmh<6||window.__s4.state().broken>20',45000)
 impact=st();chk('Wall impact reflects actual plastic deformation and broken links',impact['plastified']>5 and impact['broken']>1 and impact['damage']>0 and impact['guards']==0)
 # Orbit after the impact: see the damaged front and any independent components.
 angle=st()['yaw'];p.mouse.move(350,340);p.mouse.down();p.mouse.move(860,302,steps=9);p.mouse.up()
 p.wait_for_function('(a)=>Math.abs(window.__s4.state().yaw-a)>.40',arg=angle,timeout=15000)
 shot('crash');chk('Drag orbits damaged car',abs(st()['yaw']-angle)>.4)
 p.keyboard.press('x');chk('Live physical skeleton toggle',st()['wire']);shot('wire')
 p.keyboard.press('x');p.keyboard.press('t');chk('Slow motion toggle',st()['slow']);p.keyboard.press('t')
 p.keyboard.press('c');chk('Hood view',st()['camera']=='hood');p.keyboard.press('c')
 p.keyboard.press('r');wait('window.__s4.state().damage===0 && window.__s4.state().detached===0');chk('Repair restores structure at starting station',st()['z']>51 and st()['broken']==0)
 p.keyboard.press('v');wait('window.__s4.state().reverse');p.keyboard.down('w')
 wait('window.__s4.state().gear<0 && window.__s4.state().z>54.75');p.keyboard.up('w');chk('Reverse transmits actual reverse drive',st()['gear']<0)
 p.keyboard.press('r');p.keyboard.press('Escape');chk('Pause menu',p.locator('#pause-sheet').is_visible())
 p.locator('#pause-sheet button[data-sc="1"]').click();p.locator('#resume-btn').click();chk('Suspension bay reset with no leftover deformation',st()['scenario']==1 and abs(st()['x']-30)<.2 and st()['broken']==0)
 p.keyboard.down('w');wait('window.__s4.state().z<26');p.keyboard.up('w');chk('Physical wheels cross raised surface without exploding',st()['guards']==0)
 p.keyboard.press('Escape'); p.locator('#pause-sheet button[data-sc="2"]').click();p.locator('#resume-btn').click()
 p.keyboard.down('w');wait('window.__s4.state().kmh>9');p.keyboard.down('d')
 wait('window.__s4.state().x>-31.8');p.keyboard.up('d');p.keyboard.up('w');p.keyboard.down('s')
 wait('window.__s4.state().kmh<2.8');p.keyboard.up('s');chk('Steer right, then service brake on free pad',st()['x']>-32)
 chk('No JS/shader/runtime errors',not errors)
 (out/'desktop-report.json').write_text(json.dumps({'checks':results,'impact':impact,'final':st(),'errors':errors,'warnings':notes},ensure_ascii=False,indent=2))
 print('IMPACT',json.dumps({k:impact[k] for k in ('kmh','damage','detachedNames','broken','plastified','guards')}),flush=True);b.close()
