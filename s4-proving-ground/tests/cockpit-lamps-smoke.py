"""Exercise the built entry point (no edits to JS/energy/damage). Optional directory argv[1], output argv[2]."""
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
from PIL import Image
import os,sys,threading,functools,json,numpy as np
base=Path(sys.argv[1]) if len(sys.argv)>1 else Path(__file__).resolve().parents[1]/'dist';out=Path(sys.argv[2]) if len(sys.argv)>2 else Path.cwd()/'artifacts'/'cockpit-lights';out.mkdir(parents=True,exist_ok=True)
class H(SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
srv=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(H,directory=str(base)));threading.Thread(target=srv.serve_forever,daemon=True).start()
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/tmp/chromium'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--in-process-gpu','--ignore-gpu-blocklist']);pg=b.new_page(viewport={'width':960,'height':580});pg.set_default_timeout(60000);errors=[];pg.on('pageerror',lambda e:errors.append(str(e)));pg.on('console',lambda m:errors.append(m.text) if m.type=='error' else None);pg.goto('http://127.0.0.1:'+str(srv.server_port)+'/?inspect=1',wait_until='load');pg.wait_for_function('window.__s4?.state().ready && window.__s4.state().frames>1');S=lambda:pg.evaluate('__s4.state()');wait=lambda e:pg.wait_for_function('()=>{const s=__s4.state();return ('+e+')}');advance=lambda:pg.wait_for_function('(a)=>__s4.state().frames>=a+2',arg=S()['frames']);
 pg.locator('#start').click();pg.keyboard.press('c');wait("s.camera==='cockpit'");pg.keyboard.down('Space');advance();pg.screenshot(path=str(out/'cockpit-day.jpg'),quality=88)
 assert abs(S()['steeringWheelRadians'])<.01;pg.keyboard.down('d');wait('s.steeringWheelRadians<-.8');pg.screenshot(path=str(out/'cockpit-wheel.jpg'),quality=88);pg.keyboard.up('d');wait('Math.abs(s.steeringWheelRadians)<.1');
 pg.keyboard.press('n');wait('s.dusk');advance();pg.screenshot(path=str(out/'off.png'));modes={}
 for mode in ['parking','low','high']:
  pg.keyboard.press('l');wait("s.lights.mode==='"+mode+"'");advance();st=S();modes[mode]=st['lampView'];print('mode',mode,modes[mode]['beams'],flush=True);pg.screenshot(path=str(out/(mode+'.png')))
 assert modes['parking']['beams']['FL']==0<modes['low']['beams']['FL']<modes['high']['beams']['FL'];
 pg.keyboard.press('Comma');wait("s.lights.turn==='left'&&s.lampView.on.FL.indicator&&!s.lampView.on.FR.indicator");pg.keyboard.press('Period');wait("s.lights.turn==='right'&&s.lampView.on.FR.indicator&&!s.lampView.on.FL.indicator");pg.keyboard.press('Slash');wait('s.lights.hazard&&s.lampView.on.FL.indicator&&s.lampView.on.FR.indicator');
 counts=pg.locator('#instrument-damage [data-part]').count();assert counts>=29;pg.keyboard.up('Space');pg.keyboard.down('w');wait('s.kmh>7&&s.cockpit.speedKmh>6');speed=S()['kmh'];read=pg.locator('#instrument-digital [data-readout=speed]').text_content();print('digital',read,'telemetry',speed,'individually mapped parts',counts,flush=True)
 assert abs(int(read)-speed)<5;pg.keyboard.up('w');pg.screenshot(path=str(out/'cockpit-apps.jpg'),quality=88);pg.close();b.close()
srv.shutdown();print('runtime/shader errors',errors,flush=True);assert not errors
# The asphalt highlight must exist in the rendered image, not just telemetry. This chosen
# ROI is above the bonnet and below the far horizon. Use absolute RGB luminance delta to
# catch material/shader mistakes without relying on JPEG compression or a lamp UI icon.
imgs={k:np.asarray(Image.open(out/(k+'.png')).convert('RGB')).astype('float32') for k in ('off','parking','low','high')};H,W=imgs['off'].shape[:2];roi=(slice(round(H*.36),round(H*.462)),slice(round(W*.25),round(W*.72)));luma=lambda a:(a[...,0]*.2126+a[...,1]*.7152+a[...,2]*.0722);B=luma(imgs['parking'][roi]);L=luma(imgs['low'][roi]);M=luma(imgs['high'][roi]);quant=lambda a:float(np.quantile(a,.85));report={'physicalBeams':{k:v['beams'] for k,v in modes.items()},'roadMeanDeltaLowVsParking':float((L-B).mean()),'roadP85DeltaLowVsParking':quant(L-B),'roadP85AbsoluteHighVsLow':quant(abs(M-L)),'mappedBodyAreas':counts,'errors':errors};print('actual rendered road',report,flush=True);(out/'lights-report.json').write_text(json.dumps(report,indent=2));assert float((L-B).mean())>1.5 and quant(L-B)>3, 'Headlamp did not visibly illuminate the real road mesh';assert quant(abs(M-L))>2,'High beam looks identical to low beam';
