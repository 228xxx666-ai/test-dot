"""Play the production game with ordinary controls, reproducibly.

No writes to game state, clock, renderer, or physics. Inspector (?inspect=1)
read-only. Touch uses Chromium touch events on the actual mobile controls;
desktop uses mouse + keyboard. Use --public to specify a public URL, otherwise
a loopback server serves the exact supplied release bytes. Each run closes it.
"""
import argparse,functools,hashlib,json,math,os,statistics,threading,time
from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from playwright.sync_api import sync_playwright
from capture_frame import snapshot
ap=argparse.ArgumentParser()
ap.add_argument('--dist',type=Path);ap.add_argument('--public')
ap.add_argument('--out',required=True,type=Path);ap.add_argument('--mode',choices=['desktop','touch'],required=True)
ap.add_argument('--yaw',type=float,help='striker heading relative to target, degrees; 0=rear, 180=head-on',default=0)
ap.add_argument('--distance',type=float,default=5.9,help='initial vehicle centre distance in metres')
ap.add_argument('--hold',type=float,default=8)
ap.add_argument('--expect',choices=['record','pass'],default='record')
ap.add_argument('--side-during',action='store_true',help='Use the real Inspect camera during the thrust interval, for better visibility of the contact.')
args=ap.parse_args();out=args.out;out.mkdir(parents=True,exist_ok=True)
touch=args.mode=='touch';W,H=(900,440) if touch else (920,530)
r={'protocol':'Normal released entry. Actual Setup and camera drag, Free flight movement, Spawn at spectator, pedals, Inspect, and Fleet. Read-only shipped diagnostic sampled by rAF; no writes to engine, clock or quality. Centre distances are a coarse gross-overlap witness, not penetration depth; crushed parts can legitimately shorten a car. Final visual inspection supplements numerical material tests. Physical phone not measured.', 'mode':args.mode,'viewport':[W,H],'requested':{k:v for k,v in vars(args).items() if k not in ('out','dist')},'events':[],'errors':[]}
def save():
 (out/'run.json').write_text(json.dumps(r,indent=2,ensure_ascii=False)+'\n')
def wrap(a):return math.atan2(math.sin(a),math.cos(a))
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
class QuietServer(ThreadingHTTPServer):
 daemon_threads=True
 def handle_error(self,*a):pass
flags=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--in-process-gpu']
if args.dist:
 base=args.dist.resolve();r['sha256']={x.name:hashlib.sha256(x.read_bytes()).hexdigest() for x in (base/'assets').iterdir() if x.suffix in ('.js','.css')}
srv=QuietServer(('127.0.0.1',0),functools.partial(Quiet,directory=str(base))) if not args.public else None
if srv:threading.Thread(target=srv.serve_forever,daemon=True).start()
url=args.public or ('http://127.0.0.1:%s/'%srv.server_port)
getter="""()=>{let s=window.__s4?.state();if(!s)return null;
return {ready:s.ready,started:s.started,spectator:s.spectator,active:s.activeId,fleet:s.fleet.map(v=>({id:v.id,x:v.x,y:v.y,z:v.z,speed:v.speedKmh,crush:v.frontCrushCm,color:v.config.color,broken:v.brokenBeams,park:v.sleeping})),
x:s.x,y:s.y,z:s.z,kmh:s.kmh,sim:s.physicsClock,fr:s.frames,yaw:s.yaw,pitch:s.pitch,flight:s.flight,spawn:s.spawnPose,allowed:s.spawnValid,forward:s.carForward,cam:s.camera,
quality:s.quality,dpr:s.dpr,adapt:s.pixelBudget.adaptive,gear:s.gear,guards:s.guards,throttle:s.rawInputs?.throttle,carImp:s.fleetPhysics.impulses,crush:s.frontCrushCm,broken:s.broken,plast:s.plastified,impact:s.impact?.serial??0,dt:s.timing.frameMs,fps:s.localFrameMeter,view:s.cameraForward,wall:performance.now()}}"""
try:
 with sync_playwright() as pw:
  br=pw.chromium.launch(executable_path=os.getenv('CHROMIUM') or '/usr/bin/chromium',headless=True,args=flags)
  ctx=br.new_context(viewport={'width':W,'height':H},device_scale_factor=1,has_touch=touch,is_mobile=touch)
  page=ctx.new_page();page.set_default_timeout(45000);cdp=ctx.new_cdp_session(page)
  page.on('pageerror',lambda e:r['errors'].append(str(e)))
  page.on('console',lambda m:r['errors'].append(m.text) if m.type=='error' and 'favicon' not in m.text.lower() else None)
  def s():return page.evaluate(getter)
  def wait(js,to=100):page.wait_for_function('()=>{const s=('+getter+')();return !!s&&('+js+')}',polling=75,timeout=to*1000)
  def frames(n=2):wait('s.fr>='+str(s()['fr']+n))
  def time_to(t):wait('s.sim>='+str(t),max(100,30*args.hold))
  def stamp(tag,shot=False):
   v=s(); v['tag']=tag;r['events'].append(v);print(tag, round(v['sim'],2),round(v['kmh'],1),'imp',v['carImp'],'dist', round(math.dist((v['fleet'][0]['x'],v['fleet'][0]['z']),(v['fleet'][1]['x'],v['fleet'][1]['z'])),3) if len(v['fleet'])==2 else None,flush=True)
   if shot:snapshot(page,out/(tag+'.jpg'),quality=88)
   save();return v
  def click(sel):getattr(page.locator(sel),'tap' if touch else 'click')()
  def tcmd(k,ps):
   cdp.send('Input.dispatchTouchEvent',{'type':k,'touchPoints':[{'x':x,'y':y,'id':i} for i,x,y in ps]})
  def normpt(sel):
   b=page.locator(sel).bounding_box();assert b,sel
   return b['x']+b['width']/2,b['y']+b['height']/2,b['width'],b['height']
  def drag(dx,dy=0):
   # Always begin in the empty centre of the game's canvas.
   sx,sy=W*.45,H*.5
   if touch:
    tcmd('touchStart',[(13,sx,sy)]);tcmd('touchMove',[(13,sx+dx,sy+dy)]);tcmd('touchEnd',[])
   else:
    page.mouse.move(sx,sy);page.mouse.down();page.mouse.move(sx+dx,sy+dy,steps=2);page.mouse.up()
   frames()
  def orbit(angle,grp='chase'):
   for _ in range(12):
    v=s();current=v['flight']['yaw'] if grp=='flight' else v['yaw'];delta=wrap(angle-current)
    if abs(delta)<.012:return
    sensitivity=(.0059 if touch else .00375) if grp=='flight' else (.0061 if touch else .00425)
    drag(max(-W*.31,min(W*.31,-delta/sensitivity)))
   assert abs(wrap(angle-(s()['flight']['yaw'] if grp=='flight' else s()['yaw'])))<.02,(angle,s()['yaw'])
  def move(k,flight=False,on=True):
   if not touch:
    (page.keyboard.down if on else page.keyboard.up)(k);return
   if not on:tcmd('touchEnd',[]);return
   if flight:
    x,y,w,h=normpt('#s4-flight-stick');tcmd('touchStart',[(21,x,y)]);d=-1 if k=='w' else 1
    tcmd('touchMove',[(21,x,y+d*h*.16)])
   else:
    x,y,w,h=normpt('#throttle' if k=='w' else '#brake');tcmd('touchStart',[(22,x,y)])
  def choose(c,start):
   click('#welcome-garage' if start else '#spawn-setup');click('#garage-sheet input[name=garage-color][value='+c+']');click('#garage-spawn')
  def swap(ident):
   click('#fleet-btn');click('#fleet-manage-tab');click('#fleet-roster [data-car-id="'+str(ident)+'"] [data-fleet-action=drive]');wait('s.active==='+str(ident))
  page.goto(url.rstrip('/')+'/?fps=1&inspect=1',wait_until='load',timeout=90000);wait('s.ready&&!s.started');r['browser']=br.version
  r['renderer']=page.evaluate("""()=>{let g=document.querySelector('#game').getContext('webgl2'),i=g.getExtension('WEBGL_debug_renderer_info');return i?g.getParameter(i.UNMASKED_RENDERER_WEBGL):g.getParameter(g.RENDERER)}""")
  choose('vermilion',True);wait('s.started&&s.fleet.length===1');frames(4);v=stamp('first-car');id1=v['active'];x,z=v['x'],v['z']
  # Preserve an off-axis placement rather than moving the target after contact.
  dir_=math.radians(args.yaw);orbit(dir_);frames(7)
  click('#spectate-btn');wait('s.spectator')
  # Aim the flight eye EXACTLY at the target, but use only user drags.
  def yaw_aim():
   a=s()['flight'];return math.atan2(a['x']-x,a['z']-z)
  orbit(yaw_aim(),'flight')
  dist_expr=f'Math.hypot(s.flight.x-({x}),s.flight.z-({z}))'
  initial=s()['flight'];d=math.hypot(initial['x']-x,initial['z']-z)
  if abs(d-args.distance)>.12:
   key='s' if d<args.distance else 'w';cmp='>=' if key=='s' else '<='
   move(key,True)
   try:wait(dist_expr+cmp+str(args.distance))
   finally:move(key,True,False)
  frames(2);orbit(yaw_aim(),'flight')
  # A slow software rasterizer can admit a long spectator step before key-up
  # arrives. Never spawn through a blocked marker. Retreat through the same
  # public controls; in a live device these are ordinary corrective movements.
  if not s()['allowed']:
   print('Spawn marker blocked; backing away', s()['flight'],flush=True)
   move('s',True)
   try:wait('s.allowed&&'+dist_expr+'>=5.5',45)
   finally:move('s',True,False)
   frames(2);orbit(yaw_aim(),'flight')
  wait('s.allowed',30)
  flight=stamp('flight-position');choose('moss',False);wait('!s.spectator&&s.fleet.length===2');frames(6);initial=stamp('before')
  id2=initial['active'];assert {e['color'] for e in initial['fleet']}=={'moss','vermilion'}
  wait('s.fleet[0].park||s.sim>1.5')
  if args.side_during:click('#inspect-btn');frames(3)
  # Passive read-only sample in the next rAF after game's normal frame. Only
  # activated for the drive interval to avoid perturbing initial UI timings.
  page.evaluate("""(readSrc)=>{let get=(0,eval)('('+readSrc+')');window.__qaR8={active:true,rows:[]};let old;
    function frame(){if(!__qaR8.active)return;let s=get();if(s&&s.fr!==old){old=s.fr;let v=s.fleet;
      __qaR8.rows.push([s.fr,s.sim,s.wall,s.kmh,s.carImp,s.crush,s.broken,s.guards,s.quality,s.dpr,s.dt,s.throttle,v[0]?.x,v[0]?.z,v[1]?.x,v[1]?.z,v[0]?.crush,v[1]?.crush]);}requestAnimationFrame(frame);}requestAnimationFrame(frame)}""",getter)
  move('w');wait('s.carImp>0',150);onset=stamp('onset')
  for tag,offset in [('early',.45),('mid',1.8),('held',args.hold)]:
   time_to(onset['sim']+offset);stamp(tag,True)
  move('w',False,False);frames(2)
  if not args.side_during:click('#inspect-btn')
  frames(5);stamp('side',True)
  # Release; obtain the view from other car. Both cabins/hoods remain visible
  # in opposite directions, independent of chase-camera lag.
  swap(id1);click('#inspect-btn');frames(7);stamp('other-side',True)
  # Read-only observer stops; take sample summary in scope of original driver.
  rows=page.evaluate('()=>{__qaR8.active=false;return __qaR8.rows}')
  ff='frame sim wallMs activeKmh impulses activeCrushCm broken guard scale dpr frameMs throttle targetX targetZ strikerX strikerZ targetCrushCm strikerCrushCm'.split()
  (out/'trace.json').write_text(json.dumps(dict(columns=ff,rows=rows),separators=(',',':')))
  t_on=onset['sim'];valid=[a for a in rows if a[4]>0 and a[1]>=t_on and a[11]>.5 and a[12] is not None and a[14] is not None]
  assert valid,('no postcontact drive frames',len(rows));dists=[math.hypot(a[12]-a[14],a[13]-a[15]) for a in valid];last=valid[-1]
  min_i=dists.index(min(dists));dur=valid[-1][1]-valid[0][1]
  r['measure']={'visibleContactFramesWithThrottle':len(valid),'heldSimS':dur,'firstKmh':round(onset['kmh'],2),'lastKmh':round(last[3],2),'minCabinCentreDistanceM':round(min(dists),3),'lastCabinCentreDistanceM':round(dists[-1],3),'minAtSim':valid[min_i][1],'maxStrikerFrontCrushCm':max(a[5] for a in valid),'fpsDuringHoldSoftware':round(1000*(len(valid)-1)/(valid[-1][2]-valid[0][2]),2),'noGuard':all(a[7]==0 for a in rows),'scale100pct':all(a[8]==1 and a[9]==1 for a in rows),'singleNavigation':page.evaluate("performance.getEntriesByType('navigation').length")==1}
  # Fleet UI telemetry caches the inactive vehicle for up to 0.31 sim s.
  # An asynchronous minimum is NOT a valid separation estimate at speed.
  # Detect rows where both X/Z pairs refresh together; these originate in
  # one reportFleet call. Even this proxy is no material penetration metric.
  pair=[]
  for prev,a in zip(rows,rows[1:]):
   if a[4]>0 and a[1]>=t_on and a[11]>.5 and a[12:14]!=prev[12:14] and a[14:16]!=prev[14:16] and all(x is not None for x in a[12:16]):
    pair.append((a[1],math.hypot(a[12]-a[14],a[13]-a[15]),a[3],a[5],a[16]))
  horizon=[q for q in pair if q[0]<=t_on+args.hold+.1]
  assert horizon, 'No jointly refreshed fleet telemetry during hold'
  r['measure']['asyncMinCentreDistanceM']=r['measure'].pop('minCabinCentreDistanceM')
  r['measure']['asyncLastCentreDistanceM']=r['measure'].pop('lastCabinCentreDistanceM')
  r['measure']['jointTelemetry']={'scope':'Both UI X/Z pairs changed in the same frame; fixed hold horizon. Coarse centre witness only; the true geometry gate is independent.','count':len(horizon),'minCentreM':round(min(q[1] for q in horizon),3),'lastCentreM':round(horizon[-1][1],3),'rows':horizon}
  # Conservative gross-clipping alarm for the low-speed straight test only.
  # Parallel sedans are 4.65 m long, not 4.0 m; allow 0.5 m for gauge
  # offset, real crushing/turning and sampling. Other QA measures surfaces.
  low=abs(wrap(dir_))<.08 and args.distance<8
  if low:r['measure']['lowSpeedGrossOverlapGate']=min(q[1] for q in horizon)>4.10
  r['completed']=not r['errors'] and r['measure']['singleNavigation'] and r['measure']['noGuard'] and r['measure']['scale100pct'] and dur>=args.hold-.3
  print(r['measure'],flush=True)
  assert r['completed'],r['errors']
  if args.expect=='pass' and low:assert r['measure']['lowSpeedGrossOverlapGate'],'gross overlap of two low-speed cars'
  br.close()
except Exception as e:
 r['failure']=str(e);raise
finally:
 if srv:srv.shutdown();srv.server_close()
 save()
