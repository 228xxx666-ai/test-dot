"""120 real seconds on the FINAL unmodified static public entry.
CHROMIUM=/path/to/chromium python tests/r6-production-drive.py DIST REPORT
No test bundle, reset, respawn, spectator, teleport, speed assignment or injected state.
Use actual keys and the read-only public-entry inspect state to cruise at low speed.
Measured FPS is the ratio of genuine frame counts to page performance.now(), never capped dt.
"""
import os,sys,time,json,threading,functools,statistics,hashlib
from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from playwright.sync_api import sync_playwright
base=Path(sys.argv[1] if len(sys.argv)>1 else 'dist');out=Path(sys.argv[2] if len(sys.argv)>2 else 'docs/R6-PRODUCTION-DRIVE.json')
testsecs=120
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
srv=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=str(base)));threading.Thread(target=srv.serve_forever,daemon=True).start()
sha={f.name:hashlib.sha256(f.read_bytes()).hexdigest() for f in (base/'assets').iterdir() if f.suffix in ('.js','.css')}
result={'schema':'s4-production-drive/v1','assetSha256':sha,'protocol':'Unmodified public start page /?fps=1&inspect=1, single stock sedan at z=53; real key W/S with coast/handbrake as needed; up to 3 consecutive frontal impacts; one foreground tab; 120 s REAL wall time after Start. No instrumentation added to game, no reload, no state writes, no speed injection, no reset, no spectator, no respawn. State snapshots at 0.25 s for control, recorded once each ~2 s for evidence. Frame count differences over monotonic page time measure aggregate wall FPS. Local game FPS readout is its own last complete bucket. Renderer/host load matter; no real user GPU or A/B claims.','viewport':[640,400],'expectedPolicy':'default fixed quality; opt-in adaptive resolution unchecked','errors':[],'samples':[],'events':[],'passed':False}
try:
 with sync_playwright() as pw:
  br=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--in-process-gpu','--enable-precise-memory-info'])
  p=br.new_page(viewport={'width':640,'height':400},device_scale_factor=1);p.set_default_timeout(90000)
  p.on('pageerror',lambda e:result['errors'].append(str(e)))
  p.on('console',lambda msg:result['errors'].append(msg.text) if msg.type=='error' and 'favicon' not in msg.text.lower() else None)
  p.goto('http://127.0.0.1:%s/?fps=1&inspect=1'%srv.server_port,wait_until='load')
  p.wait_for_function('window.__s4?.state().ready')
  result['browser']=br.version;result['renderer']=p.evaluate("""()=>{const gl=document.querySelector('canvas').getContext('webgl2'),i=gl.getExtension('WEBGL_debug_renderer_info');return i?gl.getParameter(i.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER)}""")
  result['welcome']=p.evaluate('(()=>{let s=__s4.state();return {x:s.x,z:s.z,cfg:s.garage,id:s.activeId,one:s.fleet.length,adaptive:s.pixelBudget?.adaptive,quality:s.quality,dpr:s.dpr}})()')
  p.locator('#start').click();p.wait_for_function('window.__s4.state().started')
  read='''()=>{let s=__s4.state();return {now:performance.now(),frames:s.frames,x:s.x,z:s.z,kmh:s.kmh,signedSpeed:s.signedSpeed,forward:s.carForward,physicsClock:s.physicsClock,fleetPhysics:s.fleetPhysics,resources:s.resources,calls:s.calls,tris:s.tris,quality:s.quality,dpr:s.dpr,timing:s.timing,meter:s.localFrameMeter,meterText:document.querySelector('#s4-fps')?.textContent,pixelBudget:s.pixelBudget,environment:s.environment,adaptive:s.pixelBudget?.adaptive,frontCrushCm:s.frontCrushCm,broken:s.broken,plastified:s.plastified,detached:s.detached,glass:s.glass,glassView:s.glassView,guards:s.guards,impact:s.impact,gear:s.gear,inputs:s.inputs,activeId:s.activeId,fleetLength:s.fleet.length,paused:s.paused,spectator:s.spectator,heapBytes:performance.memory?.usedJSHeapSize}}'''
  s=p.evaluate(read);t0=s['now'];phase='clean';held=None;start=time.monotonic();last_log=-10;last_impact_serial=s['impact']['serial'];last_damage=0;hitCount=0;clearances=[8.,12.,10.];attemptIndex=0;latchWall=False;beforeContact=None;reversingSince=0
  initial_id=s['activeId']
  def elapsed():return (s['now']-t0)*.001
  def key(k):
   global held
   if held==k:return
   if held:p.keyboard.up(held)
   if k:p.keyboard.down(k)
   held=k
  def mark(name,extra={}):
   d={'event':name,'tWallS':elapsed(),'z':s['z'],'x':s['x'],'kmh':s['kmh'],'clock':s['physicsClock'],'damage':[s['frontCrushCm'],s['broken'],s['plastified']], 'impact':s['impact']['serial'],**extra}
   result['events'].append(d);print(json.dumps(d),flush=True)
  def record():
   global last_log
   t=elapsed();r={'tWallS':t,'phase':phase,'heldKey':held,**{k:v for k,v in s.items() if k!='now'}}
   if result['samples']:
    prev=result['samples'][-1];d=t-prev['tWallS'];r['measuredFPS']=(r['frames']-prev['frames'])/d if d>0 else None;r['simSPerWallS']=(r['physicsClock']-prev['physicsClock'])/d if d>0 else None
   result['samples'].append(r);last_log=t;print(f"{t:6.1f}s {phase:12s} FPS {r.get('measuredFPS',0):6.1f} Z={s['z']:7.1f} V={s['kmh']:5.1f} quality={s['quality']:.2f} damage={s['broken']}/{s['plastified']} crush={s['frontCrushCm']:.2f}",flush=True)
  record()
  while elapsed()<testsecs:
   t=elapsed();z=s['z'];speed=s['kmh'];v=s['signedSpeed'];impact=s['impact']['serial']
   if phase=='clean' and t>=3:
    phase='approach';beforeContact=impact;mark('forward from rest')
   if phase=='approach':
    # No synthetic speed. 24–29 km/h cruise leaves functioning suspension and
    # driveline; near an obstacle a little reserve keeps a lightweight impact.
    if impact>beforeContact and z<3.0:
     key(None);hitCount+=1;mark('physical wall impact '+str(hitCount));phase='back';reversingSince=t
    else:
     if v<0 or speed<24:key('w')
     elif speed>29:key(None)
   elif phase=='back':
    if t<reversingSince+.4:key(None)
    elif hitCount>=3: key(None);phase='wreck';mark('completed 3 wall runs')
    elif z>clearances[min(hitCount-1,len(clearances)-1)] and v<-.2:
     phase='stopreverse';key('w');mark('backed physically clear '+str(hitCount))
    else:
     # Back out under ordinary reverse gear. Do not lose the ability to steer
     # forward by restarting; let the service pedal select R after stopping.
     if speed>=17 and v<0:key(None)
     elif speed<11 or v>=0:key('s')
   elif phase=='stopreverse':
    if v>=-.15:
     if abs(v)>3. or abs(s['x'])>4.5: mark('rear stop reserve',{'v':v})
     phase='approach';beforeContact=impact;mark('forward again without reset')
    else:key('w')
   elif phase=='wreck':key(None)
   if t-last_log>=2:record()
   if s['activeId']!=initial_id or s['fleetLength']!=1 or s['paused'] or s['spectator']:raise AssertionError('The test no longer drives one unchanged active car')
   left=max(0,testsecs-elapsed())
   if left<.25:time.sleep(left)
   else:time.sleep(.20)
   s=p.evaluate(read)
  key(None);record()
  result['wallSeconds']=elapsed();result['navigationCount']=p.evaluate('performance.getEntriesByType("navigation").length');result['actualEntry']=True
  result['realWallImpacts']=hitCount;result['clears']=sum(e['event'].startswith('backed physically clear') for e in result['events'])
  a,b=result['samples'][0],result['samples'][-1];result['overallFPS']=(b['frames']-a['frames'])/(b['tWallS']-a['tWallS']);result['frameCount']=b['frames']-a['frames']
  result['resolutionInvariant']=all(r['quality']==1 and r['dpr']==a['dpr'] and r['adaptive'] is False for r in result['samples'])
  result['finalCarAttached']=b['activeId']==initial_id and b['fleetLength']==1 and not b['paused'] and not b['spectator']
  result['finalMode']={'spectator':b['spectator'],'paused':b['paused'],'activeId':b['activeId'],'count':b['fleetLength'],'detachedParts':b['detached']}
  result['passCriteria']={'multiplePhysicalImpacts':hitCount>=2,'actualReverseBetweenHits':result['clears']>=1,'singleNavigation':result['navigationCount']==1,'noSolverGuards':all(r['guards']==0 for r in result['samples']),'fixedResolution':result['resolutionInvariant'],'activeCarRetained':result['finalCarAttached']}
  result['passed']=result['resolutionInvariant'] and result['finalCarAttached'] and not result['errors'] and result['navigationCount']==1 and hitCount>=2 and result['clears']>=1 and all(r['guards']==0 for r in result['samples'])
  br.close()
finally:
 out.parent.mkdir(parents=True,exist_ok=True);out.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n');srv.shutdown();print('REPORT',str(out),'passed',result['passed'],flush=True)
