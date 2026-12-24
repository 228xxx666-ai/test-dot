"""Profile real two-car contact through the RELEASE HTML, no game-state writes.
python3 tests/r7-browser-contact.py --dist ../baseline/dist --out ../evidence/browser/R6 --mode desktop
Optional --url checks a deployed entry. Python Playwright, Chromium and capture_frame.py required.
Stops on missing physical contact; never mistakes a wall impact for a second car.
"""
import argparse,functools,hashlib,json,math,os,statistics,threading,time
from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from playwright.sync_api import sync_playwright
from capture_frame import snapshot
ap=argparse.ArgumentParser()
ap.add_argument('--dist',type=Path);ap.add_argument('--url');ap.add_argument('--out',type=Path,required=True)
ap.add_argument('--mode',choices=['desktop','portrait','landscape'],default='desktop')
ap.add_argument('--gap',type=float,default=10.5,help='target centre-to-centre spawn distance in metres')
ap.add_argument('--hold',type=float,default=8.0,help='simulated seconds to hold forward after first physical car-car contact')
ap.add_argument('--quick-pair',action='store_true',help='Quiet paired rerun: measure before and contact only, not the already-tested full release/respawn route.');ap.add_argument('--cpu-control',action='store_true',help='Lab ONLY: bypass WebGL draw methods to remove pixel/driver load. DO NOT use these results as displayed FPS.');ap.add_argument('--no-cycle',action='store_true');ap.add_argument('--quiet',action='store_true')
args=ap.parse_args();out=args.out;out.mkdir(parents=True,exist_ok=True)
dims={'desktop':(640,400),'portrait':(390,720),'landscape':(760,390)}
w,h=dims[args.mode];touch=args.mode!='desktop'
flags=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--in-process-gpu','--enable-precise-memory-info']
Q='?fps=1&inspect=1'
report={'schema':'s4/r7/real-entry-contact-1','protocol':'Released HTML + unmodified bundled JS, Start -> actual spectator -> move backwards in current camera heading -> spawn here -> real forward control. Both cars use stock build and true dynamics; no resets/teleports/input injection into game state or step-time changes. Performance observer reads game inspector once per new rAF, after the game callback. WebGL create/delete counters wrap native methods, not draws; inverse timing is NOT a GPU timer. Same tab and renderer across lifecycle. Touch is a Chromium emulation, not physical hardware.','mode':args.mode,'viewport':[w,h],'dprRequested':1,'args':{'centreDistanceM':args.gap,'holdSimS':args.hold},'errors':[],'events':[],'passed':False,'quickPair':args.quick_pair,'hostLoadStart':os.getloadavg() if hasattr(os,'getloadavg') else None}
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
def save(report,f):f.write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n')
def say(*s):
 if not args.quiet:print(*s,flush=True)
hooks="""
(()=>{
 const obs={rows:[],phase:'off',active:false,gl:{},ready:false};
 for(const t of ['Buffer','Texture','Framebuffer','Renderbuffer','VertexArray','Program','Shader','Sampler','Query','TransformFeedback','Sync']){
   const g=obs.gl[t]={make:0,freed:0,live:0,max:0};
   for(const [op,slot] of [['create','make'],['delete','freed']]){
    const name=op+t;let owner=window.WebGL2RenderingContext?.prototype;
    while(owner&&!Object.prototype.hasOwnProperty.call(owner,name))owner=Object.getPrototypeOf(owner);
    if(!owner)continue;const orig=owner[name];owner[name]=function(...a){
      const ret=orig.apply(this,a);
      if(op==='create'?!!ret:!!a[0]){g[slot]++;g.live+=op==='create'?1:-1;g.max=Math.max(g.max,g.live);}return ret;};
   }
 }
 obs.snap=()=>{const s=window.__s4?.state();if(!s)return null;
  let fleet=s.fleet.map(c=>({id:c.id,x:c.x,y:c.y,z:c.z,broken:c.brokenBeams,crush:c.frontCrushCm,sleeping:c.sleeping})),gl={};
  for(let [k,d] of Object.entries(obs.gl))gl[k]=d.live;
  return {now:performance.now(),frame:s.frames,sim:s.physicsClock||0,serial:s.impact?.serial??0,imp:s.fleetPhysics.impulses,phys:s.timing.physicsMs,model:s.timing.modelMs,draw:s.timing.drawMs,step:s.timing.steps,wall:s.timing.frameMs,calls:s.calls,tris:s.tris,geo:s.resources.geometries,tex:s.resources.textures,prog:s.resources.programs,heap:performance.memory?.usedJSHeapSize??null,gl,guards:s.guards||0,fleet,active:s.activeId,x:s.x,z:s.z,kmh:s.kmh,forward:s.carForward,flight:s.flight,spawn:s.spawnPose,spawnValid:s.spawnValid,ready:s.ready,started:s.started,spectator:s.spectator,paused:s.paused,q:s.quality,dpr:s.dpr,adaptive:s.pixelBudget.adaptive,rawThrottle:s.rawInputs?.throttle,rawBrake:s.rawInputs?.brake,damage:[s.broken,s.plastified,s.frontCrushCm],extra:s.fleetPhysics,clock:s.timing.clock??null};
 };
 obs.record=()=>{if(obs.active){const t=performance.now(),s=obs.snap();
   if(s&&obs.last!==s.frame){obs.last=s.frame;obs.lastSnap=s;
    const cost=performance.now()-t;
    obs.rows.push([obs.phase,s.frame,t,s.sim,s.imp,s.serial,s.wall,s.phys,s.model,s.draw,s.step,s.calls,s.tris,s.geo,s.tex,s.prog,s.gl.Buffer,s.gl.Texture,s.gl.VertexArray,s.gl.Program,s.heap,s.guards,s.q,s.dpr,s.kmh,s.x,s.z,s.extra.sleeping,s.fleet.length,cost,s.rawThrottle,s.rawBrake,s.clock?.limited??null,s.clock?.queued??null,s.clock?.droppedTicks??null,s.clock?.admissionLostS??null]);}}
   requestAnimationFrame(obs.record);
 };window.__r7Obs=obs;requestAnimationFrame(obs.record);
})()
"""
fields='phase frame now sim imp serial wall phys model draw step calls tris geo tex prog buf glTex vao glProg heap guards q dpr kmh x z sleeping cars observerMs inputW inputS limited queued droppedTicks admissionLostS'.split()
def pct(v,q):
 if not v:return None
 s=sorted(v);a=(len(s)-1)*q;b=int(a);return round(s[b]+(s[min(len(s)-1,b+1)]-s[b])*(a-b),4)
def summarize(rs):
 if not rs:return {'n':0}
 out={'n':len(rs),'physicsSteps':sum(s['step'] for s in rs),'deltaImpulses':sum(s.get('di',0) for s in rs),'activeContactFrames':sum(s.get('di',0)>0 for s in rs)}
 for x in ('frameFollowingMs','wall','phys','physPerStep','model','draw','step','calls','tris','geo','tex','prog','buf','glTex','vao','glProg','observerMs','kmh','sleeping'):
  ar=[s[x] for s in rs if isinstance(s.get(x),(int,float))]
  if ar:out[x]={'p50':pct(ar,.50),'p95':pct(ar,.95),'max':max(ar)}
 ar=[s['frameFollowingMs'] for s in rs if s.get('frameFollowingMs',0)>0]
 if ar and all('step' in r for r in rs):out['simSecondsPerWallSecond']=round(sum(r['step']/120 for r in rs if 'frameFollowingMs' in r)/(sum(ar)/1000),4)
 if ar:out['fps']={'mean':round(1000/ (sum(ar)/len(ar)),2),'p50':round(1000/pct(ar,.50),2),'slow5pct':round(1000/pct(ar,.95),2),'secondsCovered':round(sum(ar)/1000,3),'intervals':len(ar)}
 out['countGt200ms']=sum(x>=199.9 for x in ar);out['countGt100ms']=sum(x>=99.9 for x in ar)
 return out
srv=None;page=None;pressed=None;rows=[]
try:
 if args.url:url=args.url.rstrip('/')+'/'
 else:
  base=(args.dist or Path(__file__).resolve().parents[1]/'dist').resolve()
  report['assetSha256']={x.name:hashlib.sha256(x.read_bytes()).hexdigest() for x in (base/'assets').iterdir() if x.suffix in ('.js','.css')}
  srv=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=str(base)));threading.Thread(target=srv.serve_forever,daemon=True).start();url='http://127.0.0.1:%s/'%srv.server_port
 with sync_playwright() as pw:
  br=pw.chromium.launch(executable_path=os.getenv('CHROMIUM') or '/usr/bin/chromium',headless=True,args=flags)
  ctx=br.new_context(viewport={'width':w,'height':h},device_scale_factor=1,has_touch=touch,is_mobile=touch)
  # This is deliberately separate from ALL release FPS runs. Only the diagnostic
  # pair replaces draw entry points; it never replaces physics, clock, rAF or UI.
  if args.cpu_control:
   report['scope']='NO RASTER DIAGNOSTIC, NO DISPLAYED GAME FPS';report['protocol']+=' DIAGNOSTIC ONLY: native WebGL draw submissions are suppressed, so the 3D scene is not drawn. Shader/raster/driver costs tied to draw calls are removed; this measures the control and JS pipeline, not visible device FPS.'
   ctx.add_init_script("""(()=>{window.__r7DrawsSkipped=0;const gl=WebGL2RenderingContext.prototype;
    for(const k of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced','drawRangeElements']){
     if(typeof gl[k]==='function')gl[k]=function(){++window.__r7DrawsSkipped;};
    }})()""")
  ctx.add_init_script(hooks);page=ctx.new_page();page.set_default_timeout(65000);cdp=ctx.new_cdp_session(page)
  page.on('pageerror',lambda e:report['errors'].append(str(e)))
  page.on('console',lambda msg:report['errors'].append(msg.text) if msg.type=='error' and 'favicon' not in msg.text.lower() else None)
  def snap():return page.evaluate('window.__r7Obs.snap()')
  def wait(js,sec=70):page.wait_for_function('()=>{const s=__r7Obs.active?__r7Obs.lastSnap:__r7Obs.snap();return !!s&&('+js+')}',polling=80,timeout=int(sec*1000))
  def phase(k):page.evaluate('x=>window.__r7Obs.phase=x',k)
  def evt(name,detail=None):
   s=snap();report['events'].append(dict(name=name,**s,detail=detail));save(report,out/'events.partial.json')
   say(name,'f',s['frame'],'sim',round(s['sim'],2),'imp',s['imp'],'pos',round(s.get('x') or 0,1),round(s.get('z') or 0,1),'speed',round(s.get('kmh') or 0,1),'sleep',s['extra']['sleeping'],'geo',s['geo']);return s
  def click(sel):getattr(page.locator(sel),'tap' if touch else 'click')()
  def point(q,dx=0.,dy=0.):
   b=page.locator(q).bounding_box();assert b and b['x']>=-1 and b['y']>=-1 and b['x']+b['width']<=w+1 and b['y']+b['height']<=h+1,(q,b)
   return {'x':b['x']+b['width']*(.5+dx),'y':b['y']+b['height']*(.5+dy),'id':10}
  def dispatch(t,points):cdp.send('Input.dispatchTouchEvent',{'type':t,'touchPoints':points})
  def release():
   global pressed
   if pressed:
    if touch:dispatch('touchEnd',[])
    else:page.keyboard.up(pressed)
    pressed=None
  def control(k,flight=False):
   global pressed
   release();pressed=k
   if not touch:page.keyboard.down(k);return
   if flight:
    a=point('#s4-flight-stick');dispatch('touchStart',[a]);dispatch('touchMove',[point('#s4-flight-stick',0,.34 if k=='s' else -.34)]);return
   dispatch('touchStart',[point({'w':'#throttle','s':'#brake'}[k])])
  def nframes(n):
   a=snap()['frame'];wait('s.frame>='+str(a+n),max(40,n*1.6))
  def drop(ident):
   click('#fleet-btn');click('#fleet-manage-tab');q='#fleet-roster [data-car-id="'+str(ident)+'"] '
   click(q+'[data-fleet-action=remove]');click(q+'[data-fleet-action=confirm-remove]')
   if page.locator('#sandbox-fleet[open]').count():click('#fleet-close')
  def start_fleet(dist):
   one=snap();id1=one['active'];z=one['z'];x=one['x']
   click('#spectate-btn');wait('s.spectator');a=snap()
   # Back away exactly along the initial chase ray; nose points at target at spawn.
   if math.hypot(a['flight']['x']-x,a['flight']['z']-z)<dist:
    control('s',True)
    try:wait('s.spawnValid&&Math.hypot(s.flight.x-('+str(x)+'),s.flight.z-('+str(z)+'))>='+str(dist),50)
    finally:release()
   wait('s.spawnValid');at=snap()['spawn'];click('#spawn-here');wait('s.fleet.length===2&&!s.spectator&&s.active!=='+str(id1));s=evt('spawned striker',{'spawn':at,'target':id1,'initialDistanceM':math.hypot(at['x']-x,at['z']-z)})
   assert s['active']!=id1;return id1,s['active']
  def repeat_after_remove():
   # With the struck car removed, fresh replacement from spectator ray points
   # towards the *remaining* vehicle, even after it has moved. Real controls only.
   click('#reset-btn');nframes(8);t=evt('remaining car repaired via UI before repeat')
   assert t['damage'][0]==0 and t['damage'][1]<20,('repair did not restore original',t['damage'])
   first,second=start_fleet(8.);b=snap()['imp'];phase('repeat-approach');control('w')
   try:wait('s.imp>'+str(b),65)
   finally:release()
   evt('repeat physical contact');phase('repeat-finish');nframes(5);drop(first);wait('s.fleet.length===1')
   single=evt('repeat target removed');drop(second);wait('s.fleet.length===0');nframes(8);evt('last car removed / empty')
   if not snap()['spawnValid']:
    for k in ('w','s','w'):
     control(k,True)
     try:wait('s.spawnValid',7)
     except Exception:pass
     finally:release()
     if snap()['spawnValid']:break
   wait('s.spawnValid',3);click('#spawn-here');wait('s.fleet.length===1&&!s.spectator');nframes(8);fresh=evt('respawn after empty')
   assert fresh['active'] not in (first,second)
  try:
   page.goto(url+Q,wait_until='load',timeout=90000);wait('s.ready&&!s.started');report['browser']=br.version
   report['renderer']=page.evaluate("""()=>{const gl=document.querySelector('#game').getContext('webgl2'),i=gl.getExtension('WEBGL_debug_renderer_info');return i?gl.getParameter(i.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER)}""")
   report['entryPath']=page.evaluate('location.pathname+location.search')
   click('#start');wait('s.started&&s.fleet.length===1&&!s.spectator');nframes(6);evt('Start')
   target,striker=start_fleet(args.gap);page.evaluate("__r7Obs.phase='warm';__r7Obs.active=true")
   wait('s.extra.sleeping>=1',55);nframes(8);evt('two cars warm / target settled')
   phase('before');nframes(36 if args.quick_pair else 50);evt('before completed');phase('approach');b=snap();control('w')
   try:
    wait('s.imp>'+str(b['imp']),80);hit=evt('first positive inter-car impulse');phase('held')
    wait('s.sim>='+str(hit['sim']+args.hold),max(165,args.hold*23));held=evt('end held-forward window')
    if not args.cpu_control and not args.quick_pair:
     phase('contact-capture');snapshot(page,out/('contact-'+args.mode+'.jpg'),quality=80)
   finally:release()
   phase('release');nframes(8);evt('forward released')
   if not args.quick_pair:
    # Reverse under legitimate brake / reverse pedal, never teleport. A separation
    # needs BOTH a >8 m distance AND no new impulses for at least 0.6 sim seconds.
    phase('reverse');control('s');rev0=snap()
    try:
     try:
      wait('(s.fleet.length===2&&Math.hypot(s.fleet[0].x-s.fleet[1].x,s.fleet[0].z-s.fleet[1].z)>8&&s.kmh>1)||s.sim>='+str(rev0['sim']+13),115)
      at=snap();f=at['fleet']
      if math.hypot(f[0]['x']-f[1]['x'],f[0]['z']-f[1]['z'])<=8:report['naturalSeparation']='Did not open an 8 m gap within 13 simulated seconds of reverse.'
     except Exception:report['naturalSeparation']='Could not open 8 metres with the damaged driveline during the allowed reverse window.'
    finally:release()
    if 'naturalSeparation' not in report:
     post=snap();nframes(12);a=snap()
     if a['imp']==post['imp']:report['naturalSeparation']='Confirmed >8 m under normal inputs and no new solver impulses for 12 wall frames.'
     else:report['naturalSeparation']='Recontact occurred before confirmation.'
    evt('after backing / coasting',report['naturalSeparation']);phase('post');nframes(38);evt('two-car post measured')
    phase('lifecycle');page.evaluate('__r7Obs.active=false');drop(target);wait('s.fleet.length===1&&!s.spectator');nframes(9);evt('damaged target removed')
    click('#pause-btn');page.locator('#resume-btn').wait_for();click('#resume-btn');wait('!s.paused');evt('pause / resume')
    if not args.no_cycle:repeat_after_remove()
    if not args.cpu_control:snapshot(page,out/('entry-'+args.mode+'.jpg'),quality=80)
   report['skippedWebGLDrawCalls']=page.evaluate('window.__r7DrawsSkipped??0');assert (report['skippedWebGLDrawCalls']>0)==args.cpu_control
   report['navigationCount']=page.evaluate('performance.getEntriesByType("navigation").length')
   report['hooksTotals']=page.evaluate('__r7Obs.gl');assert report['navigationCount']==1
   report['passed']=not report['errors'] and held['imp']>b['imp'] and held['sim']-hit['sim']>=args.hold-.001
  except Exception as e:
   report['failure']=str(e);say('FAILED',report['failure'])
   try:snapshot(page,out/'failure.jpg',quality=78);evt('failure state')
   except Exception:pass
  finally:
   try:release();raw=page.evaluate('__r7Obs.rows');rows=[dict(zip(fields,r)) for r in raw];save({'fields':fields,'rows':raw},out/'frames.json')
   except Exception as e:report['rowReadError']=str(e)
   br.close()
finally:
 if srv:srv.shutdown()
for i,r in enumerate(rows):
 r['di']=r['imp']-rows[i-1]['imp'] if i else 0
 if r['step']>0:r['physPerStep']=r['phys']/r['step']
 # The reported native rAF delta covering CPU in frame i is delivered with i+1.
 if i+1<len(rows) and rows[i+1]['frame']==r['frame']+1:r['frameFollowingMs']=rows[i+1]['wall']
sets={ph:[r for r in rows if r['phase']==ph] for ph in dict.fromkeys(r['phase'] for r in rows)}
hframes=[r for r in rows if r['phase'] in ('approach','held') and r['di']>0]
onset=next((i for i,r in enumerate(rows) if r['phase'] in ('approach','held') and r['di']>0),None)
if onset is not None:sets['first-12-frames']=rows[onset:onset+12]
sets['direct-impulse-only']=hframes
sets['fixed-before']=sets.get('before',[])
if onset is not None:
 sets['first-1s']=[r for r in rows[onset:] if r['now']<=rows[onset]['now']+1000]
 sets['held-after-1s']=[r for r in sets.get('held',[]) if r['now']>rows[onset]['now']+1000]
report['summary']={k:summarize(v) for k,v in sets.items()}
report['passChecks']={'fixedQuality':all(r['q']==1 and r['dpr']==1 for r in rows),'noGuard':all(r['guards']==0 for r in rows),'intercarImpulseConfirmed':bool(hframes),'beforeSampleCount':len(sets['fixed-before']),'phaseFrames':{k:len(v) for k,v in sets.items()},'noReload':report.get('navigationCount')==1}
report['passed']=report['passed'] and all(report['passChecks'][k] for k in ('fixedQuality','noGuard','intercarImpulseConfirmed','noReload')) and len(sets['fixed-before'])>=35
report['hostLoadEnd']=os.getloadavg() if hasattr(os,'getloadavg') else None
save(report,out/'report.json')
say('REPORT',out/'report.json','pass',report['passed'], {k:(v.get('n'),v.get('fps',{}).get('mean'),v.get('phys',{}).get('p50')) for k,v in report['summary'].items()})
if not report['passed']:raise SystemExit(1)
