"""90 m real-input gameplay on the built entry point. Identify free vs retained
parts from a saved live diagnostic JSON, independently of the detachment flags.
No presets of velocity, damage or solver state; the local road is unmodified.
"""
from collections import defaultdict,deque
from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from playwright.sync_api import sync_playwright
from capture_frame import snapshot
import functools,hashlib,json,math,os,shutil,sys,threading
kind=sys.argv[1];assert kind in ['desktop','touch'];mobile=kind=='touch';W,H=(390,780) if mobile else (1056,685);out=Path(sys.argv[2]);out.mkdir(parents=True,exist_ok=True);build=Path(os.environ.get('S4_DIST',Path(__file__).resolve().parents[1]/'dist'))
class Silent(SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
srv=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Silent,directory=build));threading.Thread(target=srv.serve_forever,daemon=True).start();result={'mode':kind,'startMarkM':90,'buildSha256':{str(f.relative_to(build)):hashlib.sha256(f.read_bytes()).hexdigest() for f in [build/'index.html',*sorted((build/'assets').glob('*'))]},'checks':[],'errors':[]}
def ok(cond,label):
 assert cond,label;result['checks'].append(label);print('PASS',kind,label,flush=True)
try:
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM') or shutil.which('chromium'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--in-process-gpu']);ctx=browser.new_context(viewport={'width':W,'height':H},device_scale_factor=1,has_touch=mobile,is_mobile=mobile);page=ctx.new_page();client=ctx.new_cdp_session(page);page.set_default_timeout(160000);page.on('pageerror',lambda e:result['errors'].append(str(e)));page.on('console',lambda msg:result['errors'].append(msg.text) if msg.type=='error' else None);page.goto(f'http://127.0.0.1:{srv.server_port}/?inspect=1',wait_until='load',timeout=200000)
  def wait(f,t=260000):page.wait_for_function('()=>{const S=window.__s4;if(!S)return false;const s=S.state();return !!('+f+');}',timeout=t,polling=450)
  act=lambda sel:page.locator(sel).tap() if mobile else page.locator(sel).click();wait('s.ready && s.frames>1');act('#welcome [data-run="2"]');act('#start');wait('s.started && s.runup===2 && !s.wire');s=page.evaluate('window.__s4.state()');ok(abs(s['signedSpeed'])<1 and s['detached']==0,'90 m mark starts from rest; no pre-detached parts');
  if mobile:
   r=page.locator('#throttle').bounding_box();client.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':r['x']+r['width']/2,'y':r['y']+r['height']/2,'id':4}]})
  else:page.keyboard.down('w')
  wait('s.inputs.throttle>.85 && s.signedSpeed>15');result['observedApproachKmh']=page.evaluate('window.__s4.state().kmh');
  wait('s.impact.serial>0 && s.broken>0 && s.detached>0 && s.massProperties.disconnectedKg>1');
  if mobile:client.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
  else:page.keyboard.up('w')
  s=page.evaluate('window.__s4.state()');time0=s['physicsClock'];wait(f's.physicsClock>{time0}+.38');act('#wire-btn');page.wait_for_function('()=>window.__s4.debug().active');
  if not page.evaluate('window.__s4.debug().expanded'):act('#s4d-expand')
  page.locator('#s4d-mode').select_option('broken');page.locator('#s4d-tab').select_option('mass');page.wait_for_function('()=>window.__s4.debug().view.breaks>0 && window.__s4.debug().sample.mass.disconnectedKg>1');ok('Отделилось' in page.locator('#s4d-data').inner_text(),'in-game mass panel reports a nonzero mass physically disconnected from the floor');s=page.evaluate('window.__s4.state()');result['reportedParts']=s['detachedNames'];result['stillMountedPartCount']=s['attached'];
  with page.expect_download(timeout=120000) as download:act('#s4d-export')
  raw=json.loads(Path(download.value.path()).read_bytes());nodes=raw['nodes'];edges=[set() for _ in nodes];
  def edge(a,b):edges[a].add(b);edges[b].add(a)
  for l in raw['beams']:
   if not l['broken'] and not l['oneWay'] and l['kind'] not in ['seat','stop']:edge(l['a'],l['b'])
  for t in raw['tyreShoulders']:edge(t['hub'],t['node'])
  for m in raw['suspension']:
   if not m['broken'] and next(w for w in raw['wheels'] if w['id']==m['wheel'])['attached']:edge(m['hub'],m['anchor'])
  seed=min((n for n in nodes if n['part']=='chassis'),key=lambda n:(n['rest'][0]**2+(n['rest'][1]-.35)**2+n['rest'][2]**2))['id'];reachable={seed};q=deque([seed]);
  while q:
   for peer in edges[q.popleft()]:
    if peer not in reachable:reachable.add(peer);q.append(peer)
  parts=defaultdict(list)
  for n in nodes:parts[n['part']].append(n)
  free=[n for n in nodes if n['id'] not in reachable];mass=sum(n['massKg'] for n in free);reported=raw['mass'];ok(abs(mass-reported['disconnectedKg'])<1e-6 and len(reachable)==reported['connectedNodes'],'independent connectivity of every exported node reproduces the mass panel');
  detached={k for k,ns in parts.items() if all(n['id'] not in reachable for n in ns)};attached={k for k,ns in parts.items() if all(n['id'] in reachable for n in ns)};ok(bool(detached & set(result['reportedParts'])) and len(attached)>4,'named loose and retained parts distinguished by complete mass connectivity');
  def jpart(name):
   ns=parts[name];m=sum(n['massKg'] for n in ns);center=[sum(n['massKg']*n['xyz'][k] for n in ns)/m for k in range(3)];return {'name':name,'nodeCount':len(ns),'massKg':round(m,6),'centerWorldM':[round(a,5) for a in center]}
  result.update(step=raw['step'],totalNodes=len(nodes),connectedNodes=len(reachable),freeMassKg=round(mass,6),connectedMassKg=round(reported['connectedKg'],6),fullyDisconnected=[jpart(k) for k in sorted(detached)],fullyRetained=[jpart(k) for k in sorted(attached)],partlyConnected=[jpart(k) for k in sorted(set(parts)-detached-attached)],axialBreaks=sum(l['broken'] for l in raw['beams']));
  avail=page.locator('#s4d-scope option').evaluate_all('(xs)=>xs.map(x=>x.value)');lost=next(k for k in sorted(detached) if k in avail);kept=next(k for k in ['bumperRear','doorRR','doorRL','chassis',*sorted(attached)] if k in attached and k in avail)
  for name in (lost,kept):
   page.locator('#s4d-mode').select_option('topology');page.locator('#s4d-scope').select_option(name);page.wait_for_function('v=>window.__s4.debug().view.scope===v',arg=name);d=page.evaluate('window.__s4.debug().view');ok(d['nodes']==len(parts[name]),f'real UI filter isolates all {len(parts[name])} masses of {name}');
  result['inspectedLost']=lost;result['inspectedKept']=kept;act('#wire-btn');wait('!s.wire');act('#reset-btn');wait('s.detached===0 && s.massProperties.disconnectedKg<1e-6');ok(not result['errors'],'reset restores all mass; no JS or WebGL errors');browser.close()
finally:
 (out/(kind+'-90m-parts.json')).write_text(json.dumps(result,indent=2,ensure_ascii=False));srv.shutdown()
