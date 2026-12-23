"""Two real UI launches at different distances. Back away after the first
impact before measuring lasting crush. Reads telemetry; never edits the car.
Usage: CHROMIUM=/path/to/chrome python tests/crash-tour.py [--local|URL] [output]
"""
import functools,json,os,sys,threading
from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from playwright.sync_api import sync_playwright
from capture_frame import snapshot
url=sys.argv[1] if len(sys.argv)>1 else '--local';out=Path(sys.argv[2] if len(sys.argv)>2 else 'playwright-report/crash-tour');out.mkdir(exist_ok=True,parents=True)
if url=='--local':
 class Quiet(SimpleHTTPRequestHandler):
  def log_message(self,*a):pass
 sv=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=os.getenv('S4_DIST',str(Path(__file__).resolve().parents[1]/'dist'))));threading.Thread(target=sv.serve_forever,daemon=True).start();url='http://127.0.0.1:'+str(sv.server_port)
with sync_playwright() as pw:
 cfg=dict(headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--in-process-gpu']);
 if os.environ.get('CHROMIUM'):cfg['executable_path']=os.environ['CHROMIUM']
 b=pw.chromium.launch(**cfg);p=b.new_page(viewport={'width':1024,'height':650});p.set_default_timeout(50000);err=[];p.on('pageerror',lambda e:err.append(str(e)));p.goto(url.rstrip('/')+'/?inspect=1',wait_until='networkidle',timeout=90000)
 read=lambda:p.evaluate('window.__s4.state()')
 def wait(expr,t=70000):p.wait_for_function('()=>{const s=window.__s4?.state();return !!s&&('+expr+');}',timeout=t)
 def timed(sec):
  t=read()['physicsClock']+sec;p.wait_for_function('(t)=>window.__s4.state().physicsClock>=t',arg=t,timeout=60000)
 def shot(fn):snapshot(p,out/(fn+'.jpg'))
 def small(s):return {k:s[k] for k in ('frontCrushCm','broken','plastified','detachedNames','kmh','physicsClock','x','z','nodes','beams','guards')}
 wait('s.ready&&s.frames>2');p.locator('#welcome [data-run="0"]').click();wait('s.runup===0&&s.z>11&&s.z<14&&s.kmh<2');p.locator('#start').click();wait('s.started');p.keyboard.down('w');wait('s.impact.serial>0&&s.frontCrushCm>3',120000);p.keyboard.up('w');timed(.8);contact=read();print('13 m at barrier',small(contact),flush=True)
 # Actual reverse traction clears the target; not a removed wall or teleport.
 p.keyboard.down('s');wait('s.gear<0&&s.signedSpeed<-.6');target=contact['z']+3.1;p.wait_for_function('(z)=>window.__s4.state().z>z',arg=target,timeout=80000);p.keyboard.up('s');p.keyboard.down('Space');wait('s.kmh<1.6',80000);timed(.65)
 ret=read();assert ret['z']-contact['z']>3.0 and ret['frontCrushCm']>4 and ret['plastified']>4 and ret['guards']==0,(small(contact),small(ret));assert 'frontBumper' not in ret['detachedNames'],small(ret)
 p.keyboard.press('f');wait("s.camera==='inspect'");shot('13-after-unloading');p.keyboard.press('x');wait('s.wire');shot('13-permanent-wire');p.keyboard.press('x');p.keyboard.up('Space');print('13 m reversed clear / measured',small(ret),flush=True)
 p.keyboard.press('Escape');wait('s.paused');p.locator('#pause-sheet [data-run="2"]').click();wait('s.runup===2&&s.z>85&&s.kmh<2&&s.broken===0');p.locator('#resume-btn').click();wait('!s.paused');p.keyboard.down('w');wait('s.impact.serial>0&&s.frontCrushCm>5',150000);p.keyboard.up('w');timed(1.2);hard=read();assert hard['frontCrushCm']>ret['frontCrushCm']+7 and hard['guards']==0,(small(ret),small(hard));p.keyboard.press('f');wait("s.camera==='inspect'");shot('90-impact');assert not err,err
 (out/'crash-tour.json').write_text(json.dumps({'shortAtBarrier':small(contact),'shortAfterReversingClear':small(ret),'long':small(hard),'errors':err},ensure_ascii=False,indent=2));print('90 m',small(hard),'PASS',flush=True);b.close()
