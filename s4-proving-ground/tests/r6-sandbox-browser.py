"""Public-entry acceptance: no injected state, no skip-over scenes, no page reload.
CHROMIUM=/path/to/chromium S4_QA_OUT=/tmp/s4-proof python tests/r6-sandbox-browser.py desktop
Run portrait or landscape to exercise the real touch targets. Set S4_URL to check the published Worker.
Requires the same Python Playwright, Chromium and capture_frame helper as R5.
"""
import os,math,json,time,sys,functools,threading,tempfile
from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from playwright.sync_api import sync_playwright
from capture_frame import snapshot
BASE=Path(__file__).resolve().parents[1]
OUT=Path(os.environ.get('S4_QA_OUT') or tempfile.mkdtemp(prefix='s4-fleet-check-'));OUT.mkdir(parents=True,exist_ok=True)
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
def run(pw,url,mode):
 touch=mode!='desktop';W,H={'desktop':(1040,686),'portrait':(390,844),'landscape':(844,390)}[mode]
 report={'viewport':[W,H],'touch':touch,'errors':[],'milestones':[],'backend':'Chromium / SwiftShader; phone is a touch viewport, not physical hardware'}
 b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM') or pw.chromium.executable_path,
   args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--in-process-gpu'])
 try:
  ctx=b.new_context(viewport={'width':W,'height':H},device_scale_factor=1,has_touch=touch,is_mobile=touch)
  p=ctx.new_page();p.set_default_timeout(30000);p.on('pageerror',lambda e:report['errors'].append(str(e)))
  p.on('console',lambda msg:report['errors'].append(msg.text) if msg.type=='error' and 'favicon' not in msg.text.lower() else None)
  c=ctx.new_cdp_session(p)
  def state():return p.evaluate('window.__s4.state()')
  def wait(js,sec=70):p.wait_for_function('()=>{const s=window.__s4?.state();return !!s&&('+js+')}',polling=160,timeout=int(sec*1000))
  def move_to(js):p.keyboard.down('d');wait(js);p.keyboard.up('d')
  def hit(sel):q=p.locator(sel);(q.tap if touch else q.click)()
  def stamp(tag):
   initial=state()['frames'];wait('s.frames>='+str(initial+3));s=state();report['milestones'].append({'event':tag,**{k:s.get(k) for k in ('frames','activeId','spectator','fleet','flight','spawnPose','resources','x','y','z','broken','plastified','physicsClock')}})
   print(mode,tag,'fleet',len(s['fleet']),'active',s['activeId'],'resources',s['resources'],flush=True);return s
  def hold_move_mobile():
   r=p.locator('#s4-flight-stick').bounding_box();assert r
   x,y=r['x']+r['width']/2,r['y']+r['height']/2
   def dispatch(t,points):c.send('Input.dispatchTouchEvent',{'type':t,'touchPoints':points})
   dispatch('touchStart',[{'x':x,'y':y,'id':31}]);dispatch('touchMove',[{'x':x+r['width']*.45,'y':y,'id':31}]);return lambda:dispatch('touchEnd',[])
  def drop(carid):
   hit('#fleet-manage-tab');q='#fleet-roster [data-car-id="'+str(carid)+'"] '
   hit(q+'[data-fleet-action="remove"]');hit(q+'[data-fleet-action="confirm-remove"]')
  p.goto(url+'/?inspect=1',wait_until='load')
  wait('s.ready && !s.started')
  assert p.locator('[data-sc], [data-run], [data-pad], [data-glass-test]').count()==0
  hit('#start');wait('s.started && s.fleet.length===1 && !s.spectator')
  s=stamp('initial car');one=s['activeId'];baseGeo=s['resources']['geometries'];firstCfg=s['garage']
  if not touch:
   # Deliberately crash the original using only the actual forward pedal. That
   # damage must still be there after driving, repairing and removing car #2.
   p.keyboard.down('w')
   try:wait('s.impact.serial>=1 && (s.plastified>0||s.broken>0)',80)
   finally:p.keyboard.up('w')
   s=stamp('real impact in original');assert s['frontCrushCm']>0
   p.keyboard.press('x');wait('s.wire');assert p.evaluate('window.__s4.debug().active')
  hit('#spectate-btn');wait('s.spectator && !s.wire')
  a=state()['flight'];stop=None
  if touch:stop=hold_move_mobile()
  else:p.keyboard.down('d')
  try:wait('Math.hypot(s.flight.x-('+str(a['x'])+'),s.flight.z-('+str(a['z'])+'))>10 && s.spawnValid')
  finally:
   if stop:stop()
   else:p.keyboard.up('d')
  s=stamp('moved spectator');assert len(s['fleet'])==1
  at=s['spawnPose']
  hit('#spawn-setup');p.locator('#garage-sheet[open]').wait_for()
  for k,v in [('drive','awd'),('engine','turbo'),('tyres','drift'),('color','vermilion')]:
   hit('#garage-sheet input[name="garage-'+k+'"][value="'+v+'"]')
  hit('#garage-spawn');wait('s.fleet.length===2 && !s.spectator')
  s=stamp('second physical car');two=s['activeId'];assert two!=one
  assert s['garage']==dict(drive='awd',engine='turbo',tyres='drift',color='vermilion'),s['garage']
  assert math.hypot(s['x']-at['x'],s['z']-at['z'])<.7,(s['x'],s['z'],at)
  f=s['carForward'];assert f['x']*(-math.sin(at['yaw']))+f['z']*(-math.cos(at['yaw']))>.98
  assert s['resources']['geometries']>baseGeo
  hit('#fleet-btn');p.locator('#sandbox-fleet[open]').wait_for()
  hit('#fleet-compare-tab')
  tbl=p.locator('#compare-table');tbl.wait_for();assert tbl.locator('thead th').count()==3
  for x in ('AWD','Turbo','Drift','Front crush','Broken beams'):assert x in tbl.inner_text(),x
  snapshot(p,OUT/(mode+'-compare.jpg'))
  hit('#fleet-manage-tab');hit('#fleet-roster [data-car-id="'+str(one)+'"] [data-fleet-action="drive"]')
  wait('s.activeId==='+json.dumps(one)+' && !s.spectator')
  s=stamp('switched, original preserved');assert s['garage']==firstCfg
  if not touch:assert s['plastified']>0 or s['broken']>0
  # Removing a different, parked vehicle must not reset the current driver's view.
  hit('#camera-btn');wait("s.camera==='cockpit'")
  hit('#fleet-btn');drop(two);wait('s.fleet.length===1')
  assert state()['camera']=='cockpit', 'removing another car silently reset the driver camera'
  if p.locator('#sandbox-fleet[open]').count():hit('#fleet-close')
  s=stamp('second removed');assert s['activeId']==one
  assert s['resources']['geometries']<report['milestones'][3 if not touch else 2]['resources']['geometries']
  hit('#fleet-btn');drop(one);wait('s.spectator && s.fleet.length===0')
  if p.locator('#sandbox-fleet[open]').count():hit('#fleet-close')
  s=stamp('empty world');assert s['activeId'] is None and s['resources']['geometries']<baseGeo
  a=s['flight']
  if not s['spawnValid']:
   if touch:stop=hold_move_mobile()
   else:p.keyboard.down('d');stop=lambda:p.keyboard.up('d')
   try:wait('s.spawnValid && Math.hypot(s.flight.x-('+str(a['x'])+'),s.flight.z-('+str(a['z'])+'))>7')
   finally:stop()
  hit('#spawn-here');wait('s.fleet.length===1 && !s.spectator')
  s=stamp('spawned after removing last');assert s['activeId'] not in (one,two)
  if not touch:
   # Remove → respawn the last car three more times in the SAME renderer.
   # All cars use the same intact, saved build. No page refresh or synthetic GC.
   empty_resources=[];full_resources=[]
   for cycle in range(3):
    hit('#fleet-btn');drop(s['activeId']);wait('s.spectator && s.fleet.length===0')
    if p.locator('#sandbox-fleet[open]').count():hit('#fleet-close')
    wait('s.spawnValid');n=state()['frames'];wait('s.frames>='+str(n+3));empty_resources.append(state()['resources'])
    hit('#spawn-here');wait('s.fleet.length===1 && !s.spectator')
    n=state()['frames'];wait('s.frames>='+str(n+3));s=state();full_resources.append(s['resources'])
   # Each removal adopts the old chase eye; repeated spawns therefore move across
   # the facility. Newly visible static assets can be uploaded on any cycle.
   # Measure actual same-cycle geometry allocation/release, not equality of two
   # different camera views. The separately required same-mark/prewarmed R6
   # resources test enforces exact equality of all nine final resource counters.
   gains=[full['geometries']-empty['geometries'] for empty,full in zip(empty_resources,full_resources)]
   releases=[full_resources[i-1]['geometries']-empty_resources[i]['geometries'] for i in range(1,len(empty_resources))]
   assert min(gains+releases)>70 and all(r['geometries']<baseGeo for r in empty_resources),(empty_resources,full_resources,gains,releases)
   report['repeatedLifecycle']={'empty':empty_resources,'oneIntact':full_resources,'pairedGeometryGains':gains,'pairedGeometryReleases':releases,'scope':'Natural moving viewpoints: at least 70 actual vehicle geometries were returned every measured cycle. Strict per-object disposal and stable post-warmup counts are checked by r6-browser-resources.py.'}
   stamp('three additional release/recreate cycles in same WebGL renderer')
  snapshot(p,OUT/(mode+'-drive.jpg'))
  assert p.evaluate("performance.getEntriesByType('navigation').length")==1 and not report['errors'],report['errors']
  report['passed']=True
 except Exception as e:
  report['failure']=str(e); 
  try:snapshot(p,OUT/(mode+'-failure.jpg'))
  except Exception:pass
  raise
 finally:
  (OUT/(mode+'.json')).write_text(json.dumps(report,indent=2));b.close()
srv=None
try:
 if os.environ.get('S4_URL'):url=os.environ['S4_URL'].rstrip('/')
 else:
  srv=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=str(os.environ.get('S4_DIST',BASE/'dist'))));threading.Thread(target=srv.serve_forever,daemon=True).start();url='http://127.0.0.1:'+str(srv.server_port)
 with sync_playwright() as pw:
  for mode in sys.argv[1:] or ['desktop','portrait','landscape']:run(pw,url,mode)
finally:
 if srv:srv.shutdown()
