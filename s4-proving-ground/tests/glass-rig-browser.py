"""Both live glazing stations: production UI + physical W pedal + optical output.
   Set S4_DIST to a built app or S4_URL to an already-hosted build.
"""
import functools,os,threading
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
here=Path(__file__).resolve().parents[1]
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
server=None
if os.getenv('S4_URL'): url=os.environ['S4_URL'].rstrip('/')
else:
 server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=os.environ.get('S4_DIST',here/'dist')))
 threading.Thread(target=server.serve_forever,daemon=True).start();url='http://127.0.0.1:'+str(server.server_port)
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM') or pw.chromium.executable_path,headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--in-process-gpu'])
 for lane,pane,stage,target in [(0,'front',1,29),(1,'FR',3,19)]:
  pg=b.new_page(viewport={'width':750,'height':530},device_scale_factor=1);pg.set_default_timeout(120000)
  err=[];pg.on('pageerror',lambda e:err.append(str(e)))
  pg.goto(url+'/?inspect=1',wait_until='domcontentloaded');pg.wait_for_function('window.__s4?.state().ready')
  pg.locator('button[data-sc="3"]:visible').first.click();pg.locator('button[data-glass-test="%d"]:visible'%lane).first.click()
  pg.locator('#start').click();pg.keyboard.down('w')
  # The rear of the car has also passed the head by this point.
  pg.wait_for_function('window.__s4.state().z < '+str(target),timeout=180000)
  pg.keyboard.up('w');s=pg.evaluate('window.__s4.state()')
  stages=s['glass']['stages'];assert stages[pane]==stage and all(v==0 for k,v in stages.items() if k!=pane),stages
  lenses=s['glassView']['panes'];assert lenses[pane]['stage']==stage and lenses[pane]['sheetVisible']==(lane==0),lenses[pane]
  assert all(q['sheetVisible'] and q['stage']==0 for k,q in lenses.items() if k!=pane),lenses
  assert s['rigs'][lane]['hits']>0 and s['rigs'][lane]['impulse']>0 and s['guards']==0 and not err,(s['rigs'],err)
  print('PASS',pane,'visual stage',stage,'at z',round(s['z'],2),'impulse',round(s['rigs'][lane]['impulse'],2),flush=True);pg.close()
 b.close()
if server:server.shutdown()
