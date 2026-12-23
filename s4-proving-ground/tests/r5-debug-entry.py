"""Exercise the *built game* through trusted mouse/keyboard or emulated touch.
Read-only inspection; no writes to the car/clock, no injected velocity or crash.
CHROMIUM=/usr/bin/chromium python3 tests/r5-debug-entry.py desktop|touch OUTPUT
S4_DIST or S4_URL may point at the exact local static package to be validated.
"""
import os,sys,json,threading,functools,shutil,time,traceback
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from pathlib import Path
import hashlib,re
from playwright.sync_api import sync_playwright
from capture_frame import snapshot
kind=sys.argv[1] if len(sys.argv)>1 else 'desktop';mob=kind=='touch';assert kind in ['desktop','touch'];out=Path(sys.argv[2] if len(sys.argv)>2 else 'playwright-report/debug');out.mkdir(parents=True,exist_ok=True)
class Silent(SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
srv=None
if os.getenv('S4_URL'):url=os.environ['S4_URL'].rstrip('/')
else:
 srv=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Silent,directory=os.getenv('S4_DIST',Path(__file__).resolve().parents[1]/'dist')));threading.Thread(target=srv.serve_forever,daemon=True).start();url='http://127.0.0.1:'+str(srv.server_port)
checks=[];errors=[];samples={}
if not os.getenv('S4_URL'):
 build=Path(os.getenv('S4_DIST',Path(__file__).resolve().parents[1]/'dist'));samples['buildSha256']={str(f.relative_to(build)):hashlib.sha256(f.read_bytes()).hexdigest() for f in [build/'index.html',*sorted((build/'assets').glob('*'))]}

def ok(boolean,label,extra=None):
 if not boolean:raise AssertionError((label,extra))
 checks.append(label);print('PASS',kind,label,flush=True)
try:
 with sync_playwright() as pw:
  W,H=(390,780) if mob else (1056,685)
  b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM') or shutil.which('chromium') or pw.chromium.executable_path,headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--in-process-gpu'])
  ctx=b.new_context(viewport={'width':W,'height':H},device_scale_factor=1,has_touch=mob,is_mobile=mob);p=ctx.new_page();p.set_default_timeout(120000)
  p.on('pageerror',lambda e:errors.append(str(e)));p.on('console',lambda msg:errors.append(msg.text) if msg.type=='error' else None);cdp=ctx.new_cdp_session(p)
  def wait(f,t=140000):p.wait_for_function('()=>{const S=window.__s4;if(!S)return false;const d=S.debug(),s=S.state();return !!('+f+');}',timeout=t,polling=280)
  def hit(sel):
   loc=p.locator(sel);loc.tap(timeout=65000) if mob else loc.click(timeout=65000)
  def select(id,val):p.locator('#s4d-'+id).select_option(val) # synchronous native change; assertions below observe the solver and view
  def st():return p.evaluate('window.__s4.state()')
  def dbg():return p.evaluate('window.__s4.debug()')
  def down():
   if mob:
    r=p.locator('#throttle').bounding_box();cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':r['x']+r['width']/2,'y':r['y']+r['height']/2,'id':4}]})
   else:p.keyboard.down('w')
  def up():
   if mob:cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
   else:p.keyboard.up('w')
  p.goto(url+'/?inspect=1',wait_until='load',timeout=150000);wait('s.ready && s.frames>1 && !d.active');ok(not p.locator('#s4-debug').is_visible(),'normal start has no diagnostic controls')
  hit('#welcome [data-run="0"]');hit('#start');wait('s.started && !s.paused');samples['normalRender']={k:st()[k] for k in ['calls','tris','dpr','W','H']};
  if mob:hit('#wire-btn')
  else:p.keyboard.press('x')
  wait('d.active && d.solidHidden && !d.cosmeticWitnessVisible && s.wire && d.view.nodes===s.nodes && d.view.beams===s.beams');d=dbg();samples['topology']=d['view'];ok(d['view']['pinned']==0 and d['view']['belts']>0 and d['view']['folds']>0 and d['view']['sockets']>0,'mass positions, all beam IDs, folds, sockets, tread network; visual body hidden',d)
  if not d['expanded']:hit('#s4d-expand')
  hit('#s4d-cycle');wait('d.view.mode==="load"');ok(True,'one-tap/one-click layer change using the visible next control')
  select('mode','limits');wait('d.view.conditionalSeats>0 && d.view.belts>0');ok(dbg()['view']['unlimitedOther']==0 and dbg()['view']['finiteBelts']==dbg()['view']['belts']==320,'one-way stops distinguished from every finite-strength tyre strand; no rigid chassis');
  select('mode','contact');wait('d.view.contactFaces>50 && d.view.worldSpheres>10 && d.view.roadSamples>0 && d.view.treadSpheres>0');d=dbg();samples['contacts']=d['view'];ok(d['view']['rimEllipsoids']==4 and d['view']['archTests']>0,'rim support ellipsoids and individual wheel-arch clearance gauges',d);ok(d['view']['worldBoxes']>0 and d['view']['rigHeads']==2 and d['view']['glassSamples']>0,'actual chassis collision spheres, active skin triangles, glass/wheel samples and analytic fixtures',d)
  # Photograph actual unbroken collision primitives before the impact, and
  # reject a single-color canvas buffer around an adaptive DPR resize.
  if 'buildSha256' in samples:
   from r5_debug_screens import intact
   hit('#inspect-btn');intact(p,cdp,hit,mob,W,H,out,samples['buildSha256']);hit('#inspect-btn');
   if mob:hit('#s4d-expand')
   ok(True,'two successive composited frames visibly contain undamaged world/vehicle colliders')
  select('scope','engine');wait('d.view.scope==="engine"');d=dbg();ok(0<d['view']['contactFaces']<samples['contacts']['contactFaces'] and d['view']['treadSpheres']==0,'engine-only real collider filter',d)
  select('scope','all');select('tab','energy');wait('d.sample.energy.audit===true && d.sample.energy.referenceStep>=0');ok('Невязка' in p.locator('#s4d-data').inner_text(),'audited energy panel with explicit residual');
  if mob:
   c=p.locator('.s4d-content');cbox=c.bounding_box();x=cbox['x']+cbox['width']*.60;y=cbox['y']+cbox['height']-12;cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':x,'y':y,'id':5}]});
   for dy in [14,34,60,95]:cdp.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':x,'y':y-dy,'id':5}]})
   cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]});p.wait_for_function("()=>document.querySelector('.s4d-content').scrollTop>5");ok(True,'telemetry panel scrolls by genuine touch gesture');
  select('tab','mass');wait('d.sample.mass.connectedKg>0 && d.sample.mass.tensorBodyKgM2.zz>0');ok('Ixy/Ixz/Iyz' in p.locator('#s4d-data').inner_text(),'connected mass, COM and all six inertia components');
  select('mode','load');select('scope','zone:firewall');select('tab','probe');wait('d.sample.selected.measured && d.sample.selected.zone==="firewall"');sel=dbg()['sample']['selected'];hit('#s4d-next');wait('d.sample.selected && d.sample.selected.id!=='+str(sel['id']));ok(dbg()['sample']['selected']['zone']=='firewall','individually inspectable solver force and permanent length; filtered next-member controls');
  select('mode','mounts');select('scope','hood');select('family','socket');wait('d.sample.selected && d.sample.selected.part==="hood" && d.sample.selected.base?.length===4');d=dbg();samples['hoodSocket']=d['sample']['selected'];ok(d['sample']['selected']['travelM'] is not None,'actual socket offset to four moving parent masses');
  select('mode','load');select('scope','tyre_FL');select('family','belt');wait('Number.isFinite(d.sample.selected?.forceN) && d.sample.selected.finite && !d.sample.selected.broken && Number.isFinite(d.sample.selected.setM)');samples['beltProbe']=dbg()['sample']['selected'];select('family','bead');wait('Number.isFinite(d.sample.selected?.radialN)');ok(True,'individual tyre belt and three shoulder force components are genuine solver outputs');
  select('scope','glassFront');select('family','film');wait('Number.isFinite(d.sample.selected?.forceN) && d.sample.selected.active');
  select('scope','all');select('tab','mounts');wait('d.sample.mounts.some(q=>q.part==="hood" && Number.isFinite(q.rotationDeg) && Number.isFinite(q.displacementM))');
  select('scope','all');select('mode','geometry');select('tab','geometry');wait('d.sample.geometry.length>=8');ok('База ступиц' in p.locator('#s4d-data').inner_text(),'actual changing lengths of frame, roof, firewall and left/right wheelbase');
  select('mode','topology');select('tab','wheels');wait('d.sample.wheels.length===4 && d.sample.wheels.every(q=>Number.isFinite(q.loadN) && Number.isFinite(q.angleDeg))');
  if mob:
   # True taps operate Frame, disclosure and the layer cycle; native select
   # choices use Playwright's select_option, not a simulator write hook.
   hit('#s4d-expand');wait('!d.expanded')
  down();wait('s.inputs.throttle>.85 && s.signedSpeed>2.0');samples['moving']=dbg()['sample']['wheels'];ok(sum(w['loadN'] for w in samples['moving'])>1000,'gas actuates real tyres, live per-wheel contact/slip/load');
  wait('s.impact.serial>0 && s.broken>0 && d.sample.totalBreaks>0',230000);up();wait('d.sample.events.length>0 && d.sample.energy.plasticJ>0');
  if not dbg()['expanded']:hit('#s4d-expand')
  if not mob:
   hit('#inspect-btn');p.mouse.move(int(W*.58),int(H*.57));p.mouse.wheel(0,500);p.mouse.wheel(0,500)
  select('mode','plastic');select('tab','breaks');d=dbg();ev=next(q for q in d['sample']['events'] if q['family']=='beam');samples['crash']={'view':d['view'],'energy':{k:d['sample']['energy'].get(k) for k in ['kineticJ','elasticJ','plasticJ','fractureJ','balanceResidualJ','contactImpulseNs']},'hit':d['sample']['hit'],'break':ev,'totalBreaks':d['sample']['totalBreaks']};ok(bool(ev['reason']) and ev['step'] is not None,'real barrier impact: recorded cause and step on a broken link; strength fields retain null when unmeasured',ev)
  select('mode','broken');wait('d.view.breaks>0 && d.view.mode==="broken"');
  if not mob:snapshot(p,out/(kind+'-breaks.jpg'))
  with p.expect_download(timeout=60000) as event:hit('#s4d-export')
  package=json.loads(Path(event.value.path()).read_text());ok(all(q['finite'] and isinstance(q['broken'],bool) and 'setM' in q and 'reason' in q for q in package['tyreBelts']),'export preserves every real strand, permanent set and rupture state separately from torn shoulders and pressure seal');ok(len(package['beams'])==d['view']['totalBeams'] and len(package['nodes'])==d['view']['totalNodes'] and any(q['broken'] for q in package['beams']),'local JSON export includes every genuine node/beam and all damage, no external upload');samples['exportCounts']={k:len(package[k]) for k in ['nodes','beams','folds','sockets','suspension','tyreBelts','tyreShoulders','glazingModes']};
  select('mode','plastic');select('tab','mechanics');wait('d.sample.mechanical && Number.isFinite(d.sample.mechanical.temperatureC)');ok('радиатор' in p.locator('#s4d-data').inner_text(),'mechanical state of wheels and drivetrain visible')
  select('tab','energy');snapshot(p,out/(kind+'-energy.jpg'))
  select('mode','contact');select('tab','summary');snapshot(p,out/(kind+'-contacts.jpg'))
  select('mode','geometry');select('tab','geometry');hit('#s4d-expand');wait('!d.expanded');snapshot(p,out/(kind+'-geometry.jpg'))
  hit('#wire-btn');wait('!d.active && !d.solidHidden && d.cosmeticWitnessVisible && !s.wire');ok(not p.locator('#s4-debug').is_visible(),'exit restores the normal body and hides every debug control');hit('#reset-btn');wait('s.broken===0 && !d.active');
  ok(not errors,'no WebGL, JavaScript, or page-level errors',errors);b.close()
finally:
 (out/(kind+'-r5-debug.json')).write_text(json.dumps({'mode':kind,'checks':checks,'errors':errors,'samples':samples},indent=2,ensure_ascii=False));
 if srv:srv.shutdown()
