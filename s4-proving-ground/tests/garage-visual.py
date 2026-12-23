"""Player-path paint check, plus a real modest impact in Vermilion.
Run after npm run build: CHROMIUM=/path/to/chrome python tests/garage-visual.py
The game is controlled only through its UI. Read-only telemetry accompanies actual WebGL pixels.
"""
import functools, json, os, sys, threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright
from capture_frame import snapshot
root=Path(__file__).resolve().parents[1]
out=Path(sys.argv[2]) if len(sys.argv)>2 else root/'playwright-report'/'garage-visual'
out.mkdir(parents=True,exist_ok=True)
url=sys.argv[1] if len(sys.argv)>1 else '--local'
if url=='--local':
 class Quiet(SimpleHTTPRequestHandler):
  def log_message(self,*a):pass
 server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=str(root/'dist')))
 threading.Thread(target=server.serve_forever,daemon=True).start();url='http://127.0.0.1:'+str(server.server_port)
with sync_playwright() as pw:
 opts=dict(args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'],headless=True)
 if os.environ.get('CHROMIUM'):opts['executable_path']=os.environ['CHROMIUM']
 browser=pw.chromium.launch(**opts);p=browser.new_page(viewport={'width':960,'height':650},device_scale_factor=1);p.set_default_timeout(120000)
 errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 p.goto(url.rstrip('/')+'/?inspect=1',wait_until='networkidle',timeout=120000)
 read=lambda:p.evaluate('window.__s4.state()')
 def wait(js):
  p.wait_for_function('()=>{const s=window.__s4?.state(); return !!s && ('+js+');}',timeout=160000)
 def frames(n=3):
  f=read()['frames'];p.wait_for_function('(minimum)=>window.__s4.state().frames>=minimum',arg=f+n)
 def shot(name):
  path=out/(name+'.png');snapshot(p,path);return path
 def redpixels(path):
  with Image.open(path) as im:
   w,h=im.size
   return sum(r-g>29 and r-b>33 for r,g,b in im.convert('RGB').crop((int(w*.24),int(h*.32),int(w*.81),int(h*.85))).getdata())
 wait('s.ready&&s.frames>2')
 p.locator('#welcome [data-run="0"]').click()
 def car(which,color):
  p.locator(which).click();p.locator('input[name="garage-color"][value="'+color+'"]').locator('..').click()
  p.locator('#garage-spawn').click();wait('s.started&&!s.paused && s.garage.color==="'+color+'"')
  p.keyboard.press('f');wait("s.camera==='inspect'");p.mouse.move(530,328);p.mouse.wheel(0,230);frames(7)
 car('#welcome-garage','lagoon');blue=shot('factory-lagoon')
 p.keyboard.press('Escape');wait('s.paused')
 car('#menu-garage','vermilion');red=shot('vermilion')
 bp,rp=redpixels(blue),redpixels(red);snapshot(p,out/'vermilion-sedan.jpg',quality=91)
 assert rp-bp>150,(bp,rp)
 # Repair status not a proxy for deformation: actually drive into the short
 # wall, release throttle and let the deformed sedan settle before capturing it.
 p.keyboard.press('f');wait("s.camera==='chase'")
 p.keyboard.down('w');wait('s.impact.serial>0&&s.frontCrushCm>3')
 p.keyboard.up('w');at=read()['physicsClock']
 p.wait_for_function('(t)=>window.__s4.state().physicsClock>t+.52',arg=at)
 p.keyboard.press('f');wait("s.camera==='inspect'");frames(4)
 hard=shot('vermilion-ground-impact');st=read()
 assert st['frontCrushCm']>2 and st['guards']==0 and redpixels(hard)>250
 assert not errors,errors
 report={'preImpactRedPixels':{'Lagoon':bp,'Vermilion':rp},'postImpactRedPixels':redpixels(hard),'garage':st['garage'],'physicalCrushCm':st['frontCrushCm'],'guards':st['guards'],'detached':st['detachedNames'],'errors':errors}
 (out/'report.json').write_text(json.dumps(report,indent=2));print(json.dumps(report),flush=True);browser.close()
