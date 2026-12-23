"""Real UI → real scene + wheel forces, using only physical browser controls.
python tests/r4-entry.py [desktop|touch]  (S4_URL, S4_DIST and CHROMIUM optional)
"""
import os,sys,threading,functools,json
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
mob=(sys.argv[1:] or ['desktop'])[0]=='touch'
W,H=(390,780) if mob else (850,565)
cfg=dict(drive='awd' if mob else 'rwd',engine='sport' if mob else 'turbo',tyres='drift',color='moss' if mob else 'vermilion')
paint='#517658' if mob else '#b44738'
class Silent(SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
server=None
if os.getenv('S4_URL'):url=os.environ['S4_URL'].rstrip('/')
else:
 server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Silent,directory=os.getenv('S4_DIST',str(Path(__file__).resolve().parents[1]/'dist'))))
 threading.Thread(target=server.serve_forever,daemon=True).start();url='http://127.0.0.1:'+str(server.server_port)
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM') or pw.chromium.executable_path,headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--in-process-gpu'])
 ctx=b.new_context(viewport={'width':W,'height':H},device_scale_factor=1,has_touch=mob,is_mobile=mob)
 p=ctx.new_page();p.set_default_timeout(100000);errs=[];p.on('pageerror',lambda e:errs.append(str(e)))
 def hit(selector):
  print('use',selector,flush=True);loc=p.locator(selector);loc.tap() if mob else loc.click()
 def field(key,val):
  hit('label.garage-option:has(input[name="garage-'+key+'"][value="'+val+'"])')
 def wait(test):
  print('wait',test,flush=True);p.wait_for_function('()=>{const s=window.__s4?.state(); return !!s && ('+test+');}',timeout=100000)
 def st():return p.evaluate('window.__s4.state()')
 def assert_build():
  s=st();assert s['garage']==cfg and s['paintHex'].lower()==paint,(s['garage'],s['paintHex'])
 p.goto(url+'/?inspect=1',wait_until='load',timeout=120000);wait('s.ready && s.frames > 0')
 hit('#welcome [data-sc="2"]');hit('#welcome-garage')
 assert p.locator('#garage-sheet[open]').is_visible()
 for k,v in cfg.items():field(k,v)
 assert not st()['started'];hit('#garage-spawn');wait('s.started && !s.paused');assert_build()
 assert p.locator('#widget-test').count()==0 and p.locator('#inspect-btn').is_visible()
 hit('#camera-btn');wait("s.camera==='cockpit' && s.frames>1")
 # Use a patch of canvas unobstructed by the HUD. Moving the pointer UP
 # must rotate the actual rendered camera toward the sky, not just its UI dial.
 pos=p.evaluate("""()=>{for(const y of [.44,.38,.53,.60])for(const x of [.55,.48,.60,.37,.69]){
 const X=innerWidth*x,Y=innerHeight*y;if(document.elementFromPoint(X,Y)?.id==='game'&&document.elementFromPoint(X,Y-43)?.id==='game')return [X,Y];}return null}""")
 assert pos is not None, 'No clear canvas for look gesture'
 x,y=pos;before=st()['cameraForward'][1];c=ctx.new_cdp_session(p) if mob else None
 if mob:
  def touch(kind,point=None):c.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':[] if point is None else [{'x':point[0],'y':point[1],'id':1}]})
  touch('touchStart',(x,y));touch('touchMove',(x,y-43));touch('touchEnd')
 else:p.mouse.move(x,y);p.mouse.down();p.mouse.move(x,y-43,steps=2);p.mouse.up()
 wait('s.headPitch>.08');look_up=st()['cameraForward'][1];assert look_up>before+.07,(before,look_up)
 if mob:touch('touchStart',(x,y-43));touch('touchMove',(x,y+2));touch('touchEnd')
 else:p.mouse.move(x,y-43);p.mouse.down();p.mouse.move(x,y+2,steps=2);p.mouse.up()
 wait('s.headPitch<.04');look_down=st()['cameraForward'][1];assert look_down<look_up-.06,(look_up,look_down)
 # No writable test hook. Read physical torques during gas input.
 if mob:
  r=p.locator('#throttle').bounding_box();touch('touchStart',(r['x']+r['width']/2,r['y']+r['height']/2))
 else:p.keyboard.down('w')
 wait("s.signedSpeed>.35 && s.wheelDrive[2].torque>4")
 driven=st()['wheelDrive'];share=sum(abs(k['torque']) for k in driven[:2])/sum(abs(k['torque']) for k in driven)
 assert abs(share-(.45 if mob else 0))<.002,driven
 if mob:touch('touchEnd')
 else:p.keyboard.up('w')
 # Cancel retains both the live vehicle and the last accepted build. Repair
 # and a page reload retain the accepted build; the cached colour feeds its skin.
 hit('#pause-btn');hit('#menu-garage');field('color','saffron');hit('#garage-cancel');assert_build()
 hit('#resume-btn');hit('#reset-btn');assert_build()
 p.reload(wait_until='load',timeout=120000);wait('s.ready && !s.started');assert_build()
 hit('#start');wait('s.started && !s.paused');assert_build()
 # Explicitly spawn a second, different build from the pause menu; FWD
 # must now genuinely drive the front two contact patches.
 hit('#pause-btn');hit('#menu-garage');field('drive','fwd');field('engine','touring');field('tyres','road');field('color','saffron');hit('#garage-spawn')
 wait("s.started && !s.paused && s.garage.drive==='fwd' && s.garage.engine==='touring' && s.garage.tyres==='road' && s.paintHex.toLowerCase()==='#d9a737'")
 if mob:
  r=p.locator('#throttle').bounding_box();touch('touchStart',(r['x']+r['width']/2,r['y']+r['height']/2))
 else:p.keyboard.down('w')
 wait('s.wheelDrive[0].torque>4 && s.signedSpeed>.35')
 second=st()['wheelDrive'];assert all(abs(k['torque'])<.001 for k in second[2:]),second
 if mob:touch('touchEnd')
 else:p.keyboard.up('w')
 assert st()['guards']==0 and not errs,errs
 print('PASS',json.dumps({'mode':'touch' if mob else 'desktop','origin':url,'paint':paint,'firstBuild':cfg,'measuredFrontTorqueShare':round(share,4),'secondBuildFrontTorqueShare':1,'lookRayY':[round(v,3) for v in (before,look_up,look_down)],'errors':errs},ensure_ascii=False),flush=True)
 ctx.close();b.close()
if server:server.shutdown()
