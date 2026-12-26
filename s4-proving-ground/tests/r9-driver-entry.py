"""Read-only camera analysis of the real packaged game: start, switch to driver mode,
look up, release, accelerate to the normal concrete barrier and watch from the seat.
No runtime code, renderer setting, car state or clock is replaced. Local HTTP only.
"""
import argparse,functools,json,math,os,threading,hashlib
from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from playwright.sync_api import sync_playwright
from capture_frame import snapshot
ap=argparse.ArgumentParser();ap.add_argument('--dist',required=True,type=Path);ap.add_argument('--out',required=True,type=Path);ap.add_argument('--touch',action='store_true');a=ap.parse_args();a.out.mkdir(parents=True,exist_ok=True)
class Handler(SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
srv=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(a.dist.resolve())));threading.Thread(target=srv.serve_forever,daemon=True).start()
flags=['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--in-process-gpu','--ignore-gpu-blocklist'];out={'protocol':__doc__.strip(),'touchEmulation':a.touch,'sha256':{f.name:hashlib.sha256(f.read_bytes()).hexdigest() for f in (a.dist/'assets').iterdir()},'errors':[]}
with sync_playwright() as pw:
 br=pw.chromium.launch(executable_path=os.getenv('CHROMIUM','/tmp/chromium'),headless=True,args=flags);ctx=br.new_context(viewport={'width':820,'height':460},has_touch=a.touch,is_mobile=a.touch,device_scale_factor=1);p=ctx.new_page();p.set_default_timeout(120000);cdp=ctx.new_cdp_session(p)
 p.on('pageerror',lambda e:out['errors'].append(str(e)));p.on('console',lambda m:out['errors'].append(m.text) if m.type=='error' and 'favicon' not in m.text else None)
 S=lambda:p.evaluate('__s4.state()');wait=lambda e:p.wait_for_function('()=>{const s=window.__s4?.state();return !!s&&('+e+')}',polling=80,timeout=240000)
 def click(sel):getattr(p.locator(sel),'tap' if a.touch else 'click')()
 def event(t,pts):cdp.send('Input.dispatchTouchEvent',{'type':t,'touchPoints':[{'id':i,'x':x,'y':y} for i,x,y in pts]})
 p.goto(f'http://127.0.0.1:{srv.server_port}/?inspect=1',wait_until='load');wait('s.ready');click('#start');wait('s.started');click('#camera-btn');wait("s.camera==='cockpit'");wait('s.physicsClock>.6');snapshot(p,a.out/'seat.jpg');print('seat selected',flush=True)
 if a.touch:event('touchStart',[(3,433,205)]);event('touchMove',[(3,433,175)]);event('touchEnd',[])
 else:p.mouse.move(433,205);p.mouse.down();p.mouse.move(433,175,steps=2);p.mouse.up()
 wait('s.headPitch>.04');out['swipeUpPitchRad']=S()['headPitch'];print('up swipe verified',flush=True);wait('s.headPitch<.01');
 p.evaluate("""()=>{const arr=window.__driverSamples=[];function measure(){let s=__s4.state(),c=s.cockpit;arr.push({t:s.physicsClock,d:c.driverOffsetM,kmh:s.kmh,xy:[s.x,s.z],f:s.cameraForward,crush:s.frontCrushCm,g:s.guards});if(arr.length<1600)requestAnimationFrame(measure)}requestAnimationFrame(measure)}""")
 if a.touch:
  hit=p.locator('#throttle').bounding_box();event('touchStart',[(4,hit['x']+hit['width']/2,hit['y']+hit['height']/2)])
 else:p.keyboard.down('w')
 wait('s.kmh>12');print('car moving',flush=True);wait('s.z<1.6&&s.frontCrushCm>2.8');hit=S();print('barrier reached',flush=True);out['screenshotAtSimS']=hit['physicsClock'];snapshot(p,a.out/'contact.jpg');
 if a.touch:event('touchEnd',[])
 else:p.keyboard.up('w')
 wait('s.physicsClock>'+str(hit['physicsClock']+1.4));snapshot(p,a.out/'after.jpg');rows=p.evaluate('__driverSamples');out['samples']=len(rows);out['peakKmh']=max(x['kmh'] for x in rows);out['peakCrushCm']=max(x['crush'] for x in rows);out['peakTravelCm']=round(100*max(math.dist(x['d'],[0,0,0]) for x in rows if x['d']),4);out['lastTravelCm']=100*math.dist(rows[-1]['d'],[0,0,0]);out['numericalGuards']=max(x['g'] for x in rows);out['browser']=br.version;out['lastCamera']=S()['camera'];br.close()
srv.shutdown();(a.out/'report.json').write_text(json.dumps(out,indent=2)+'\n');print(json.dumps(out,indent=2),flush=True);assert out['lastCamera']=='cockpit' and out['peakKmh']>26 and out['peakTravelCm']>3 and out['peakCrushCm']>3 and not out['errors']
