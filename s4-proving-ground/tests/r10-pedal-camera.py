"""Public-entry pedal press/release instrumentation. No setters on camera, UI, clock or cars."""
import argparse,functools,json,math,os,statistics,threading
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright
ap=argparse.ArgumentParser()
ap.add_argument('dist');ap.add_argument('output');ap.add_argument('--view',choices=['chase','cockpit','hood'],default='chase')
ap.add_argument('--touch',action='store_true');ap.add_argument('--public');ap.add_argument('--accept',action='store_true',help='apply R10 quality gates in addition to recording (baseline may fail)')
a=ap.parse_args()
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=str(Path(a.dist).resolve()))) if not a.public else None
if server:threading.Thread(target=server.serve_forever,daemon=True).start()
url=a.public or 'http://127.0.0.1:'+str(server.server_port)
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--in-process-gpu'])
 ctx=b.new_context(viewport={'width':720,'height':412} if a.touch else {'width':800,'height':480},has_touch=a.touch,is_mobile=a.touch,device_scale_factor=1)
 page=ctx.new_page();page.set_default_timeout(120000);err=[];page.on('pageerror',lambda e:err.append(str(e)))
 page.goto(url.rstrip('/')+'/?inspect=1');page.wait_for_function('window.__s4?.state().ready')
 def click(q):getattr(page.locator(q),'tap' if a.touch else 'click')()
 click('#start')
 for i in range({'chase':0,'cockpit':1,'hood':2}[a.view]):click('#camera-btn')
 page.wait_for_function('s=>window.__s4?.state().camera===s',arg=a.view)
 page.evaluate("""() => {window.r10rows=[];window.r10phase='park';function probe(){let s=__s4.state(),p=s.displayPose,e=s.cameraEye, d=s.cameraForward;
 r10rows.push({t:s.displayClock,s:s.physicsClock,k:s.kmh,phase:r10phase,gas:s.rawInputs.throttle, lx:s.headYaw,ly:s.headPitch, yaw:s.yaw,pitch:s.pitch,
 x:p.x,y:p.y,z:p.z,ex:e.x,ey:e.y,ez:e.z,dir:d,dist:Math.hypot(e.x-p.x,e.z-p.z),head:s.cockpit.driverOffsetM,hit:s.impact.serial,plast:s.plastified,br:s.broken,guard:s.guards});if(!window.r10stop)requestAnimationFrame(probe);}probe();}""")
 def wait(dt):
  t=page.evaluate('__s4.state().physicsClock');page.wait_for_function('t=>__s4.state().physicsClock>=t',arg=t+dt)
 wait(1)
 c=ctx.new_cdp_session(page)
 if a.touch:
  bb=page.locator('#throttle').bounding_box();pt={'id':1,'x':bb['x']+bb['width']*.48,'y':bb['y']+bb['height']*.43}
 def pedal(active):
  if a.touch:c.send('Input.dispatchTouchEvent',{'type':'touchStart' if active else 'touchEnd','touchPoints':[pt] if active else []})
  else:getattr(page.keyboard,'down' if active else 'up')('w')
 for i,hold in enumerate((1.1,.9,.72)):
  page.evaluate('s=>r10phase=s',f'down{i}');pedal(True)
  page.wait_for_function('__s4.state().rawInputs.throttle>.85');wait(hold)
  page.evaluate('s=>r10phase=s',f'up{i}');pedal(False)
  page.wait_for_function('__s4.state().rawInputs.throttle<.05');wait(.65)
 rows=page.evaluate('()=>{window.r10stop=true;return r10rows;}')
 assert all(r['hit']==0 for r in rows) and max(r['k'] for r in rows)>10 and not err
 if a.view=='cockpit':assert all(abs(r['lx'])+abs(r['ly'])<.0001 for r in rows),'pedal leaked into camera look'
 by={};park=[r for r in rows if r['phase']=='park'][-1]
 for phase in sorted(set(r['phase'] for r in rows)):
  rr=[r for r in rows if r['phase']==phase];ds=[r['dist'] for r in rr];d0=park['dist'];members=[r['head'] for r in rr]
  by[phase]={'n':len(rr),'kmh':[rr[0]['k'],rr[-1]['k']],'distanceM':[min(ds),max(ds)],'maxDriftM':max(abs(x-d0) for x in ds),'headZmm':[1000*min(x[2] for x in members),1000*max(x[2] for x in members)]}
 if a.accept and a.view=='chase':
  assert max(q['maxDriftM'] for k,q in by.items() if k!='park')<.055, 'pedal pumping came back on a clear straight'
 if a.accept and a.view=='cockpit':
  assert max(abs(v) for x in by.values() for v in x['headZmm'])<45
  assert max(v for x in by.values() for v in x['headZmm'])>4,'driver has been welded to the dashboard'
  # Test a player's actual orbit, pause and resume; no inspector setter.
  if a.touch:
   cx,cy=page.viewport_size['width']*.45,page.viewport_size['height']*.43
   c.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'id':7,'x':cx,'y':cy}]})
   c.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'id':7,'x':cx+50,'y':cy-15}]})
   c.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
  else:
   page.mouse.move(350,183);page.mouse.down();page.mouse.move(418,160,steps=4);page.mouse.up()
  page.wait_for_function('Math.abs(__s4.state().headYaw)>.12')
  click('#pause-btn');page.wait_for_function('__s4.state().paused')
  frozen=page.evaluate('()=>{let s=__s4.state();return [s.headYaw,s.headPitch,s.cameraEye]}')
  assert abs(frozen[0])>.12,'opening pause reset the free look'
  click('#resume-btn');page.wait_for_function('!__s4.state().paused');assert abs(page.evaluate('__s4.state().headYaw'))>.10
 out={'view':a.view,'touch':a.touch,'url':url if a.public else 'local release','rendererMode':'software Chromium, not an Android handset','errors':err,'summary':by,'rows':rows};Path(a.output).write_text(json.dumps(out))
 print(a.view,'touch',a.touch,'max framing drift m',max(x['maxDriftM'] for p,x in by.items() if p!='park'),'max speed',round(max(r['k'] for r in rows),2),'n',len(rows),flush=True)
 ctx.close();b.close()
if server:server.shutdown()
