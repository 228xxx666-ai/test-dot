"""Integration test: real WebGL2 and independent CDP multi-touch in the built game.
Usage: python tests/mobile-smoke.py [portrait] [landscape], after npm run build.
Requires: pip install playwright; python -m playwright install chromium.
Set S4_DIST or S4_URL and CHROMIUM to select a local build or live public URL and browser.
"""
import os,sys,threading,functools,math,tempfile
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
from capture_frame import snapshot
base=Path(os.environ.get('S4_DIST',Path(__file__).resolve().parents[1]/'dist'));out=Path(os.environ.get('S4_QA_OUT') or tempfile.mkdtemp(prefix='s4-qa-'));out.mkdir(exist_ok=True,parents=True)
class H(SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
server=None
if os.environ.get('S4_URL'):
 url=os.environ['S4_URL'].rstrip('/')+'/?inspect=1'
else:
 server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(H,directory=str(base)))
 threading.Thread(target=server.serve_forever,daemon=True).start()
 url=f'http://127.0.0.1:{server.server_port}/?inspect=1'
def run(pw,mode):
 w,h=(390,844) if mode=='portrait' else (844,390)
 b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM') or pw.chromium.executable_path,headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--in-process-gpu'])
 c=b.new_context(viewport={'width':w,'height':h},has_touch=True,is_mobile=True,device_scale_factor=1)
 p=c.new_page();err=[];p.set_default_timeout(30000)
 p.on('pageerror',lambda e:err.append(str(e)))
 p.on('console',lambda msg:print('CONSOLE',msg.type,msg.text[:220],flush=True) if msg.type in ('error','warning') and 'ReadPixels' not in msg.text else None)
 p.goto(url,wait_until='load',timeout=90000);p.wait_for_function('window.__s4?.state().ready && window.__s4.state().frames>1',timeout=120000)
 def st():return p.evaluate('window.__s4.state()')
 def wait(js,t=40000):return p.wait_for_function('()=>{const s=window.__s4.state();return ('+js+');}',timeout=t)
 def frames(n):z=st()['frames'];wait(f's.frames>={z+n}',t=90000)
 def snap(suffix):snapshot(p,out/f'{mode}-{suffix}.png')
 def tap(selector):
  # Bounds are verified below before issuing a real OS-level touch tap. No click handler injection.
  a=rect(selector);p.touchscreen.tap(a['x']+a['width']/2,a['y']+a['height']/2)
 def rect(id):
  r=p.locator(id).bounding_box();assert r and min(r['x'],r['y'])>=-1 and r['x']+r['width']<=w+1 and r['y']+r['height']<=h+1,(id,r)
  return r
 def center(id):
  r=rect(id);return r['x']+r['width']/2,r['y']+r['height']/2
 print('READY',mode,'screenshots:',str(out),flush=True)
 rect('#welcome');snap('welcome')
 for i in [1,3,2,0]:
  tap(f'#welcome button[data-sc="{i}"]');wait(f's.scenario==={i}')
  assert p.locator('#welcome [data-runup-row]').is_visible()==(i==0)
  assert p.locator('#welcome [data-pad-row]').is_visible()==(i==2)
  assert p.locator('#welcome [data-glass-row]').is_visible()==(i==3)
  if i==3:
   axes=[]
   for j in [1,0]:
    tap(f'#welcome [data-glass-test="{j}"]');wait(f"s.glassTest==={j}");axes.append(st()['x'])
   assert abs(axes[0]-axes[1])>7
  if i==2:
   states=[]
   for j,name in [(1,'wet'),(2,'gravel'),(3,'grass'),(0,'dry')]:
    tap(f'#welcome [data-pad="{j}"]');wait(f"s.padIndex==={j} && s.surfaceId==='{name}'")
    pos=st();states.append(round(pos['x'],1));assert pos['kmh']<1.6
    assert p.locator(f'#welcome [data-pad="{j}"]').get_attribute('aria-pressed')=='true'
   assert max(states)-min(states)>34 and len(set(states))==4,states
   print('PADS',mode,'physical contact and start x:',states,flush=True)
 # Runups change the physical start point, not just a label or initial speed.
 middle=st()['z']
 tap('#welcome button[data-run="0"]');wait('s.runup===0');short=st()
 tap('#welcome button[data-run="2"]');wait('s.runup===2');long=st()
 tap('#welcome button[data-run="1"]');wait('s.runup===1');medium=st()
 assert long['z']-short['z']>64 and short['z']+28<medium['z']<long['z']-28,(short['z'],medium['z'],long['z'])
 assert abs(middle-medium['z'])<.7 and max(short['kmh'],long['kmh'],medium['kmh'])<1.6
 print('RUNUPS',mode,*(round(x['z'],1) for x in (short,medium,long)),flush=True)
 tap('#start');wait('s.started && !s.paused')
 for k in ['#steer','#throttle','#brake','#handbrake','#drive-range','#slow-btn','#wire-btn','#camera-btn','#pause-btn','#inspect-btn','.instruments']:rect(k)
 # The range readout is not an actuator. The same two physical pedals do both directions.
 assert p.locator('#reverse-btn').count()==0 and p.locator('#drive-range').evaluate("e => e.tagName !== 'BUTTON'")

 assert p.locator('#surface-readout,#widget-test').count()==0 and st()['surfaceLabel']
 tap('#inspect-btn');wait("s.camera==='inspect'");tap('#inspect-btn');wait("s.camera==='chase'")
 # Click actual touch controls; don't mutate game state from automation.
 tap('#lights-btn');screen=rect('#lights-pop');pedal=rect('#throttle')
 assert screen['y']+screen['height']<pedal['y']+1,(screen,pedal)
 for m in ['parking','low','high','off']:
  tap('#lamp-mode');wait("s.lights.mode==='"+m+"'")
 tap('#signal-left');wait("s.lights.turn==='left'&&!s.lights.hazard")
 assert p.locator('#signal-left').get_attribute('aria-pressed')=='true'
 tap('#signal-right');wait("s.lights.turn==='right'");tap('#signal-hazard');wait('s.lights.hazard')
 tap('#lamp-daylight');wait('s.dusk');snap('lights-dusk')
 tap('#signal-hazard');wait('!s.lights.hazard');tap('#lamp-daylight');wait('!s.dusk')
 tap('#lights-pop [data-light-close]');assert p.locator('#lights-pop').is_hidden()

 tap('#slow-btn');wait('s.slow');tap('#wire-btn');wait('s.wire');tap('#wire-btn');wait('!s.wire');tap('#slow-btn');wait('!s.slow')
 tap('#camera-btn');wait("s.camera==='cockpit'");assert p.locator('#view-label').inner_text()=='Cockpit'
 assert st()['glassView']['panes']['front']['stage']==0 and st()['glassView']['panes']['front']['segments']==0
 snap('cockpit')
 tap('#camera-btn');wait("s.camera==='hood'");tap('#camera-btn');wait("s.camera==='chase'")

 cd=c.new_cdp_session(p)
 def te(kind,pts):
  cd.send('Input.dispatchTouchEvent',dict(type=kind,touchPoints=pts))
 def pt(x,y,i):return dict(x=x,y=y,id=i,radiusX=4,radiusY=4)
 x,y=center('#steer');ax,ay=center('#throttle');bx,by=center('#brake');cx,cy=w*.59,h*.40
 # Real CDP finger input only. Record body displacement/speed, not just a switched flag.
 # Both direction changes must include service braking, rest, then physical drive torque.
 tap('#reset-btn');wait('Math.abs(s.signedSpeed)<0.6 && !s.reverse')
 p.evaluate('''() => {window.__s4UITest={on:true,samples:[]}; function mark(){
   const probe=window.__s4UITest;if(!probe||!probe.on)return;
   const s=window.__s4.state(); if(probe.samples.length<2000)probe.samples.push([s.signedSpeed,s.reverse,s.z]);
   requestAnimationFrame(mark);
 } requestAnimationFrame(mark); }''')
 origin=st()
 te('touchStart',[pt(ax,ay,1)])
 wait(f"s.rawInputs.throttle>.90 && s.signedSpeed>2.2 && !s.reverse && s.z<{origin['z']-.45}",t=90000)
 forward=st()
 te('touchEnd',[]);te('touchStart',[pt(bx,by,1)])
 wait('s.rawInputs.brake>.9 && !s.reverse && s.inputs.brake>.4 && s.signedSpeed>.35',t=90000)
 # No pointer lift/repress or gear selector between initial braking and backing up.
 wait('s.rawInputs.brake>.9 && s.reverse && s.gear<0 && s.inputs.throttle>.4 && s.signedSpeed< -1.5',t=120000)
 back_a=st()
 wait(f"s.reverse && s.z>{back_a['z']+.47} && s.signedSpeed< -1.4",t=90000)
 back_b=st()
 assert p.locator('#direction-label').inner_text()=='R' and p.locator('#brake-label').inner_text()=='Reverse'
 te('touchEnd',[]);te('touchStart',[pt(ax,ay,1)])
 wait('s.rawInputs.throttle>.9 && s.reverse && s.inputs.brake>.4 && s.signedSpeed< -.35',t=90000)
 wait('s.rawInputs.throttle>.9 && !s.reverse && s.gear>0 && s.inputs.throttle>.4 && s.signedSpeed>1.5',t=120000)
 ahead_a=st();wait(f"!s.reverse && s.z<{ahead_a['z']-.47} && s.signedSpeed>1.4",t=90000)
 ahead_b=st()
 te('touchEnd',[])
 samples=p.evaluate('''()=>{window.__s4UITest.on=false;return window.__s4UITest.samples}''')
 switches=[min(abs(q[0]),abs(r[0])) for q,r in zip(samples,samples[1:]) if q[1]!=r[1]]
 assert len(switches)==2 and max(switches)<.8,('range changed in motion',switches)
 assert p.locator('#direction-label').inner_text()=='D'
 print('PEDALS',mode,'forward / reverse / forward speeds m/s:',*(round(v['signedSpeed'],2) for v in (forward,back_b,ahead_b)),
       'reverse/forward proved by z displacement m:',round(back_b['z']-back_a['z'],2),round(ahead_b['z']-ahead_a['z'],2),'shift |speed|:',switches,flush=True)
 tap('#reset-btn');wait('!s.reverse && Math.abs(s.signedSpeed)<.5')
 # Cockpit wheel angle is the actual smoothed road wheel steering, not merely a spinning HUD SVG.
 tap('#camera-btn');wait("s.camera==='cockpit'")
 te('touchStart',[pt(x+25,y,1)]);wait('Math.abs(s.steeringWheelRadians)>.22&&s.inputs.steer>.30')
 te('touchEnd',[]);wait('Math.abs(s.steeringWheelRadians)<.15 && s.inputs.steer===0')
 tap('#camera-btn');wait("s.camera==='hood'");tap('#camera-btn');wait("s.camera==='chase'")
 before=st()
 te('touchStart',[pt(x,y,1)])
 te('touchMove',[pt(x+25,y,1)])
 te('touchStart',[pt(x+25,y,1),pt(ax,ay,2)])
 te('touchStart',[pt(x+25,y,1),pt(ax,ay,2),pt(cx,cy,3)])
 te('touchMove',[pt(x+25,y,1),pt(ax,ay+9,2),pt(cx+34,cy+18,3)])
 wait('s.inputs.steer>.30 && s.inputs.throttle>.40 && s.kmh>1.0',t=90000)
 frames(4);after=st()
 assert math.hypot(float(after['x'])-before['x'],float(after['z'])-before['z'])>.015,(before,after)
 assert abs(after['yaw']-before['yaw'])>.01 or abs(after['pitch']-before['pitch'])>.01,(before,after)
 snap('run')
 te('touchEnd',[]);wait('Math.abs(s.inputs.steer)<.01 && s.inputs.throttle<.01')
 bx,by=center('#brake');hx,hy=center('#handbrake')
 te('touchStart',[pt(bx,by,1)]);te('touchStart',[pt(bx,by,1),pt(hx,hy,2)]);wait('s.rawInputs.brake>.9 && s.rawInputs.handbrake>.9')
 te('touchCancel',[]);wait('s.rawInputs.brake<.01 && s.rawInputs.handbrake<.01')
 tap('#pause-btn');wait('s.paused');rect('#pause-sheet .card');tap('#mute-btn')
 tap('#pause-sheet button[data-run="0"]');wait('s.runup===0');assert abs(st()['z']-short['z'])<.8
 tap('#pause-sheet button[data-sc="1"]');wait('s.scenario===1');assert p.locator('#pause-sheet [data-runup-row]').is_hidden()
 if st()['paused']:tap('#resume-btn')
 wait('!s.paused && s.started');tap('#reset-btn');wait('s.kmh<2.8')
 # Same mobile and WebGL session: move and resize the real digital display, remove
 # notifications, and verify both persisted across a reload under this orientation.
 before_box=rect('#widget-digital');tap('#widgets-btn');wait('s.paused');rect('.catalog')
 tap('[data-widget-toggle="status"]');assert p.locator('#widget-status').is_hidden()
 tap('[data-widget-pick="digital"]');tap('#widget-plus');snap('catalog')
 tap('#catalog-arrange');p.locator('#arrange-bar').wait_for()
 def slide(x0,y0,dx,dy):
  te('touchStart',[pt(x0,y0,7)])
  for i in [1,2,3,4]:te('touchMove',[pt(x0+dx*i/4,y0+dy*i/4,7)])
  te('touchEnd',[])
 box0=rect('#widget-digital');slide(box0['x']+box0['width']*.45,box0['y']+box0['height']*.43,39,-48)
 box1=rect('#widget-digital');assert box1['x']>box0['x']+20 and box1['y']<box0['y']-27,(box0,box1)
 knob=rect('#widget-digital .widget-resizer');slide(knob['x']+.5*knob['width'],knob['y']+.5*knob['height'],19,8)
 box2=rect('#widget-digital');assert box2['width']>box1['width']+8,(box2,box1);tap('#arrange-done');wait('!s.paused')
 p.reload(wait_until='load',timeout=90000);wait('s.ready && s.frames>1');tap('#start');wait('s.started && !s.paused')
 saved=rect('#widget-digital');assert p.locator('#widget-status').is_hidden()
 assert all(abs(saved[k]-box2[k])<2 for k in ('x','y','width')),(saved,box2)
 tap('#pause-btn');wait('s.paused');tap('#menu-widgets');tap('#catalog-reset');tap('#catalog-done')
 assert p.locator('#pause-sheet').is_visible();tap('#resume-btn');wait('!s.paused')
 assert abs(rect('#widget-digital')['width']-before_box['width'])<2 and p.locator('#widget-status').is_visible()
 assert not err,err
 print('WIDGETS',mode,'real finger drag, resize, status removal, persistence after reload and pause restore',flush=True)
 print('PASS',mode,'real steering, throttle, simultaneous orbit, brake/handbrake, repair, two-pedal forward/reverse/forward with rest, cameras, overlays, scenario switch and menu',flush=True)
 b.close()
if __name__=='__main__':
 assert not server or (base/'index.html').is_file(),base
 with sync_playwright() as pw:
  for mode in sys.argv[1:] or ['portrait','landscape']:run(pw,mode)
 if server:server.shutdown()
