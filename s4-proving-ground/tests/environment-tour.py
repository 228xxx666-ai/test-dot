"""Drives the shipped Environment menu on desktop and a touch phone.
Uses read-only ?inspect=1 for scene/solver observations. All input is through
real buttons, native slider keys, taps, or CDP touch gestures. A patch of the
actual canvas outside the panel is sampled; no light or gravity is injected.

After npm run build: python tests/environment-tour.py [desktop] [phone]
S4_URL=https://... or S4_DIST=/path/to/dist, CHROMIUM, S4_QA_OUT optional.
Python dependencies: playwright and Pillow; install Chromium for Playwright
or set CHROMIUM to a system executable. Full screenshots + readings are saved.
"""
import os,sys,json,shutil,tempfile,functools,threading
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from PIL import Image,ImageStat
from playwright.sync_api import sync_playwright
from capture_frame import snapshot

root=Path(__file__).resolve().parents[1]
out=Path(os.environ.get('S4_QA_OUT') or tempfile.mkdtemp(prefix='s4-environment-'));out.mkdir(exist_ok=True,parents=True)
base=Path(os.getenv('S4_DIST',root/'dist'));server=None
class H(SimpleHTTPRequestHandler):
 def log_message(self,*_): pass
if os.getenv('S4_URL'): url=os.environ['S4_URL'].rstrip('/')+'/?inspect=1'
else:
 server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(H,directory=str(base)));threading.Thread(target=server.serve_forever,daemon=True).start()
 url=f'http://127.0.0.1:{server.server_port}/?inspect=1'
def run(browser,mode):
 mobile=mode=='phone';w,h=(390,844) if mobile else (1000,620)
 con=browser.new_context(viewport={'width':w,'height':h},device_scale_factor=1,has_touch=mobile,is_mobile=mobile)
 p=con.new_page();p.set_default_timeout(50000);errors=[]
 def page_error(e):errors.append(str(e));print('PAGE ERROR',mode,e,flush=True)
 p.on('pageerror',page_error)
 p.on('console',lambda m:errors.append(m.text) if m.type=='error' and 'favicon' not in m.text.lower() else None)
 observations={'viewport':[w,h],'mode':mode,'settings':{},'cropLuma':{},'checks':[],'errors':errors}
 def check(test,predicate,details=None):
  if not predicate: raise AssertionError((test,details))
  observations['checks'].append(test)
 def snapstate():
  return p.evaluate("""()=>{const s=__s4.state();return {frames:s.frames,en:s.environment,sky:s.sky,g:s.gravityMps2,clock:s.physicsClock,paused:s.paused,controls:s.rawInputs,kmh:s.kmh,guards:s.guards}}""")
 def wait(expr,t=70000):p.wait_for_function('()=>{const s=window.__s4?.state();return !!s && ('+expr+')}',timeout=t)
 def frames(n=2):
  fr=snapstate()['frames'];p.wait_for_function('n=>__s4.state().frames>=n',arg=fr+n,timeout=90000)
 def hit(selector):
  q=p.locator(selector);print('control',mode,selector,flush=True);q.scroll_into_view_if_needed()
  if mobile:q.tap()
  else:q.click()
 def artifact(name):
  # The left-hand region is clear on desktop; the sky above the portrait sheet
  # is clear on the phone. Never hide the UI to make screenshots look better.
  target=out/f'environment-{mode}-{name}.png';snapshot(p,target)
  img=Image.open(target).convert('RGB');reg=(.08,.12,.38,.45) if not mobile else (.08,.07,.87,.29)
  box=(round(reg[0]*w),round(reg[1]*h),round(reg[2]*w),round(reg[3]*h))
  pt=[(box[0]+box[2])//2,(box[1]+box[3])//2]
  assert p.evaluate('([x,y])=>document.elementFromPoint(x,y)?.id==="game"||document.elementFromPoint(x,y)?.classList.contains("edge")',pt),('panel overlaps sampled canvas!',pt)
  values=ImageStat.Stat(img.crop(box)).mean; y=.2126*values[0]+.7152*values[1]+.0722*values[2]
  observations['cropLuma'][name]=round(y,3);return y
 def drag(selector,fraction):
  loc=p.locator(selector);loc.scroll_into_view_if_needed();box=loc.bounding_box();assert box
  x,y=box['x'],box['y']+box['height']*.5;usable=box['width']-18
  val=loc.evaluate('e=>(+e.value - (+e.min))/(+e.max - (+e.min))')
  start=x+9+usable*val;end=x+9+usable*fraction
  if not mobile:p.mouse.move(start,y);p.mouse.down();p.mouse.move(end,y,steps=6);p.mouse.up();return
  # Pointer ownership during a genuine touch slider movement, not JS assignment.
  client=con.new_cdp_session(p)
  for i,t in enumerate(['touchStart']+['touchMove']*6+['touchEnd']):
   a=min(i/6,1);touch=[] if t=='touchEnd' else [{'x':start+(end-start)*a,'y':y,'id':5,'radiusX':3,'radiusY':3,'force':.7}]
   client.send('Input.dispatchTouchEvent',{'type':t,'touchPoints':touch})
  client.detach()
 print('opening',mode,url,flush=True);p.goto(url,wait_until='load',timeout=90000);
 try:wait('s.ready && s.frames>1 && s.sky && s.environment',110000)
 except Exception:
  print('boot details',errors,p.locator('body').inner_text()[:750],p.evaluate('(()=>{try{const s=window.__s4?.state();return s?{ready:s.ready,frames:s.frames,sky:!!s.sky,en:!!s.environment}:null}catch(e){return String(e)}})()'),flush=True);raise
 print('ready',mode,flush=True)
 hit('#start');wait('s.started && !s.paused');hit('#pause-btn');wait('s.paused');hit('#environment-btn')
 box=p.locator('#environment-panel').bounding_box();check('Environment visible and contained in the viewport',box and box['x']>=0 and box['y']>=-1 and box['x']+box['width']<=w+1 and box['y']+box['height']<=h+1,box)
 check('At least one third of the 3D scene remains visible',box['width']*box['height']<.67*w*h,box)
 check('Dialog named and Pause menu excluded from focus',p.get_by_role('dialog',name='Environment').is_visible() and p.locator('#pause-sheet').evaluate('e=>e.inert'))
 initial=snapstate();saved=initial['en'];pausedClock=initial['clock'];observations['settings']['default']=saved
 check('Defaults match live time, fog, gravity and pausing',abs(initial['g']-9.81)<1e-5 and saved['hour']==13.5 and abs(saved['fog']-.14)<1e-6 and not saved['auto'] and p.locator('#env-time-value').inner_text()=='13:30')
 for preset,hour,label in [('dawn',6.25,'06:15'),('dusk',19.4,'19:24'),('day',13.5,'13:30'),('night',0,'00:00')]:
  hit('[data-env-preset="'+preset+'"]');wait(f'Math.abs(s.environment.hour - {hour})<.001')
  frames(2);s=snapstate();observations['settings'][preset]={'hour':s['en']['hour'],'sun':s['sky']['sunPower'],'night':s['sky']['night'],'density':s['sky']['fogDensity']}
  check(preset+' preset shows the actual simulation hour',p.locator('#env-time-value').inner_text()==label and p.locator('[data-env-preset="'+preset+'"]').get_attribute('aria-pressed')=='true' and s['clock']==pausedClock)
  if preset in ('day','night'):artifact(preset)
 ld,ln=observations['cropLuma']['day'],observations['cropLuma']['night']
 check('Visible canvas region really darkens at night, not just the label',ld-ln>16 and ld>ln*1.3,(ld,ln))
 check('Lighting power changes in the real renderer',observations['settings']['day']['sun']>observations['settings']['night']['sun']*5)
 # Custom time in native control. UI native behavior including default arrows must survive.
 if mobile:drag('#env-time',.395);wait('s.environment.hour>8.6 && s.environment.hour<10.35')
 else:
  p.locator('#env-time').focus();p.keyboard.press('Home');p.keyboard.press('ArrowRight');wait('Math.abs(s.environment.hour-.05)<.002')
  check('Keyboard native slider reaches 00:03',p.locator('#env-time-value').inner_text()=='00:03')
  # Character shortcuts on the form must not start or control the stopped car.
  p.keyboard.down('w');p.keyboard.down('s');frames(3);hold=snapstate();p.keyboard.up('w');p.keyboard.up('s')
  check('W/S in the dialog cannot accelerate, brake or advance physics',hold['clock']==pausedClock and hold['controls']['throttle']==0 and hold['controls']['brake']==0)
 hit('[data-env-preset="day"]')
 drag('#env-fog',.03);wait('s.environment.fog<.12');frames();clear=snapstate();fogClear=artifact('clear')
 drag('#env-fog',.96);wait('s.environment.fog>.85');frames();mist=snapstate();fogMist=artifact('fog')
 check('Fog reaches the scene, not merely a HUD output',mist['sky']['fogDensity']>clear['sky']['fogDensity']+.014 and '%' in p.locator('#env-fog-value').inner_text())
 # Fog's tint can match the sky. A screenshot delta on non-sky pixels
 # verifies that actual drawn geometry gained atmospheric extinction.
 ia=Image.open(out/f'environment-{mode}-clear.png').convert('RGB');ib=Image.open(out/f'environment-{mode}-fog.png').convert('RGB')
 from PIL import ImageChops
 diff=ImageChops.difference(ia,ib);b=(20,int(.07*h),w-20,min(int(box['y']-7),int(.62*h))) if mobile else (20,int(.25*h),int(.62*w),int(.78*h))
 delta=ImageStat.Stat(diff.crop(b)).mean;fogDelta=sum(delta)/3;observations['fogPixelMeanAbsoluteChange']=round(fogDelta,3)
 check('Fog changes visible rendered pixels outside the sheet',fogDelta>.40,fogDelta)
 drag('#env-gravity',.22);wait('s.environment.gravity>.42&&s.environment.gravity<.62');s=snapstate()
 check('Gravity slider changes the real node solver and value label',abs(s['g']-s['en']['gravity']*9.81)<1e-6 and format(s['en']['gravity'],'.2f') in p.locator('#env-gravity-value').inner_text())
 observations['settings']['custom']={'fog':s['en']['fog'],'gravity':s['en']['gravity'],'solverGravity':s['g']}
 hit('#env-auto');wait('s.environment.auto');t0=snapstate()['en']['hour'];frames(3);check('A running-clock preference does not play through a Pause menu',snapstate()['en']['hour']==t0)
 hit('#env-back')
 check('Back leaves game paused with menu/button focus restored',not p.locator('#environment-panel').is_visible() and p.locator('#pause-sheet').is_visible() and p.evaluate('document.activeElement?.id')=='environment-btn' and snapstate()['paused'])
 hit('#resume-btn');wait(f'!s.paused && s.environment.auto && s.environment.hour>{t0+.045}')
 s=snapstate();check('World clock advances when resumed',s['clock']>pausedClock+.1);observations['advancedByHours']=round(s['en']['hour']-t0,4)
 hit('#pause-btn');hit('#environment-btn');hit('#env-reset');wait('s.environment.auto===false && s.environment.gravity===1 && s.environment.hour===13.5 && s.environment.fog===.14')
 after=snapstate();check('Reset restores all four settings and 9.81 in solver while remaining paused',after['en']==saved and after['paused'] and abs(after['g']-9.81)<1e-6)
 if mobile:hit('#env-back')
 else:
  p.locator('#env-time').focus();p.keyboard.press('Escape')
 check('Exit returns to Pause without implicitly resuming',p.locator('#pause-sheet').is_visible() and not p.locator('#environment-panel').is_visible() and snapstate()['paused'])
 check('No runtime/console errors or numerical clipping',not errors and snapstate()['guards']==0,errors)
 (out/f'environment-{mode}.json').write_text(json.dumps(observations,ensure_ascii=False,indent=2))
 print('PASS',mode,len(observations['checks']),'day/night area luminance:',ld,ln,'fog pixel Δ:',fogDelta,'settings:',observations['settings']['custom'],'artifacts:',out,flush=True)
 con.close()
try:
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM') or shutil.which('chromium') or pw.chromium.executable_path,headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--in-process-gpu'])
  for mode in (sys.argv[1:] or ['desktop','phone']):run(browser,mode)
  browser.close()
finally:
 if server:server.shutdown()
