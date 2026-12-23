"""Unmodified R6 gameplay, actual confirmation buttons: respawn/toggle X/lights, delete. Compare true empty-world WebGL and JS memory across cycles."""
from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
import functools,threading,os,sys,json,time,math,hashlib
from playwright.sync_api import sync_playwright
base,out=Path(sys.argv[1]),Path(sys.argv[2])
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
srv=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=str(base)));threading.Thread(target=srv.serve_forever,daemon=True).start()
q={'protocol':'Unmodified R6 build; original web entry and real UI. Observe the same spectator mark after every deletion: restore gaze with a real mouse drag and return within 2.4 m with WASD. Warm every static scene geometry once while empty and with working lamps (extra read-only projection; flags restored immediately). Observe Three resource dispose events by true vehicle hierarchy, with no strong references after observation. One full headlamp/inspector/remove warmup, then three measured empty states. All six raw GL handle categories must be identical across those three. Counters hold integers only, never GL objects. Collect GC after removal to measure retention, outside FPS timings.','assetSHA256':{f.name:hashlib.sha256(f.read_bytes()).hexdigest() for f in (base/'assets').glob('*')},'checks':[],'captures':[],'errors':[]}
def check(ok,desc):
 assert ok,desc
 q['checks'].append(desc);print('PASS',desc,flush=True)
try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--in-process-gpu','--enable-precise-memory-info'])
  p=b.new_page(viewport={'width':800,'height':500});p.set_default_timeout(100000);cdp=p.context.new_cdp_session(p)
  p.add_init_script("""(()=>{const s=window.__r6gl={};const gl=WebGL2RenderingContext.prototype;for(const k of ['Buffer','Texture','Program','VertexArray','Renderbuffer','Framebuffer']){s[k]={made:0,freed:0};for(const [a,count] of [['create','made'],['delete','freed']]){const n=a+k,f=gl[n];gl[n]=function(...args){const result=f.apply(this,args);if(a==='create'?result:args[0])s[k][count]++;return result;};}}})()""")
  # Public Three devtools observation, without reading or mutating solver state. Hold WeakRefs only.
  # WebGL uploads static road signs lazily, even a small change of camera can allocate one.
  # Warm all authored scenery once with and without working lamps; restore frustum flags immediately.
  p.add_init_script("""(()=>{
   const tap=window.__THREE_DEVTOOLS__=new EventTarget(),r=window.__ownedAudit={};
   tap.addEventListener('observe',({detail:x})=>{if(!x.isWebGLRenderer)return;const f=x.render;
    x.render=function(scene,cam){if(cam.isPerspectiveCamera&&scene.environment&&scene.children.some(o=>o.isDirectionalLight)){
     r.scene=new WeakRef(scene);r.eye=new WeakRef(cam);r.gfx=new WeakRef(this);}return f.apply(this,arguments);};});
   r.warm=()=>{const scene=r.scene.deref(),eye=r.eye.deref(),gfx=r.gfx.deref(),changed=[];
    scene.traverse(o=>{if(o.geometry&&o.frustumCulled){changed.push(o);o.frustumCulled=false;}});
    try{gfx.render(scene,eye);}finally{for(const o of changed)o.frustumCulled=true;}return changed.length;};
   r.tag=()=>{const s=r.scene.deref(),assets=new Set(),add=a=>{if(a)assets.add(a);};
    for(const root of s.children){if(!(root.name.startsWith('PALISADE S4')||root.name.startsWith('Original front structure')||
     root.name.startsWith('R5 / physical instrumentation')||(!root.name&&(root.isInstancedMesh||root.isPoints))))continue;
     root.traverse(o=>{add(o.geometry);if(o.isInstancedMesh)add(o);if(o.isSpotLight)add(o.map);
      if(o.material){const ms=Array.isArray(o.material)?o.material:[o.material];for(const m of ms){add(m);for(const v of Object.values(m))if(v?.isTexture)add(v);}}});}
    r.counts={};const counts=r.counts;
    for(const a of assets){const tag=a.isTexture?'texture':a.isMaterial?'material':a.isInstancedMesh?'instanced buffer owner':'geometry';
     const q=counts[tag]??={owned:0,disposed:0,repeated:0};q.owned++;let fired=false;
     a.addEventListener('dispose',()=>{if(fired)q.repeated++;else{fired=true;q.disposed++;}});}
    return counts;
   };
  })()""")
  p.on('pageerror',lambda e:q['errors'].append(str(e)))
  p.on('console',lambda m:q['errors'].append(m.text) if m.type=='error' else None)
  p.goto('http://127.0.0.1:%s/?inspect=1'%srv.server_port,wait_until='load')
  def wait(js,t=30):p.wait_for_function('()=>{const c=window.__s4;if(!c)return false;const s=c.state();return '+js+'}',polling=250,timeout=int(t*1000))
  def shot(label,collect=False):
   if collect:cdp.send('HeapProfiler.collectGarbage');cdp.send('HeapProfiler.collectGarbage')
   d=p.evaluate("""()=>{const s=__s4.state();return {frames:s.frames,liveCars:s.fleet.length,active:s.activeId,spectator:s.spectator,dpr:s.dpr,resources:s.resources,calls:s.calls,tris:s.tris,heap:performance.memory.usedJSHeapSize,debugDom:document.querySelectorAll('#s4-debug').length,flight:s.flight,gl:Object.fromEntries(Object.entries(__r6gl).map(([k,v])=>[k,v.made-v.freed]))}}""");d['label']=label;q['captures'].append(d);print(label,d['resources'],d['gl'],d['heap'],flush=True);return d
  def settle(n=4):
   f=p.evaluate('__s4.state().frames');wait('s.frames>='+str(f+n))
  def return_home(home):
   # Same final view avoids allocating previously unseen static signs from a new camera each cycle.
   # Read-only game telemetry; all movement uses the standard controls.
   def flight():return p.evaluate('__s4.state().flight')
   for k in range(3):
    now=flight();dx=-math.atan2(math.sin(home['yaw']-now['yaw']),math.cos(home['yaw']-now['yaw']))/.00375;dy=-(home['pitch']-now['pitch'])/.0035
    if max(abs(dx),abs(dy))<1.6:break
    dx=max(-215,min(215,dx));dy=max(-92,min(92,dy))
    p.mouse.move(430,250);p.mouse.down();p.mouse.move(430+dx,250+dy);p.mouse.up();settle(2)
   now=flight();assert abs(math.atan2(math.sin(now['yaw']-home['yaw']),math.cos(now['yaw']-home['yaw'])))<.02,(home,now)
   c=math.cos(now['yaw']);s=math.sin(now['yaw'])
   for k in range(2):
    for axis,a,b,keypos,keyneg in [('side',c,-s,'d','a'),('forward',-s,-c,'w','s')]:
     now=flight();err=a*(now['x']-home['x'])+b*(now['z']-home['z'])
     if abs(err)<1.1:continue
     key=keyneg if err>0 else keypos
     p.keyboard.down(key)
     try:wait(str(1 if err>0 else -1)+'*(('+str(a)+')*(s.flight.x-('+str(home['x'])+'))+('+str(b)+')*(s.flight.z-('+str(home['z'])+')))<.8',12)
     finally:p.keyboard.up(key)
   now=flight();assert math.hypot(now['x']-home['x'],now['z']-home['z'])<2.4,(home,now)
  def remove(ident=None):
   p.locator('#fleet-btn').click();row=p.locator('#fleet-roster [data-car-id="'+str(ident)+'"]') if ident is not None else p.locator('#fleet-roster .fleet-car').first
   row.locator('[data-fleet-action="remove"]').click();row.locator('[data-fleet-action="confirm-remove"]').click();
   if p.locator('#sandbox-fleet').evaluate('(d)=>d.open'):p.locator('#fleet-close').click()
  wait('s.ready && s.frames>=2',60);p.locator('#start').click();wait('s.started')
  # Remove the starter, so first true empty-mask capture exists. Then warm the actual shader/inspector path.
  remove();wait('s.spectator && !s.fleet.length');settle();home=p.evaluate('__s4.state().flight');q['prewarmedStaticRenderables']=p.evaluate('__ownedAudit.warm()');settle(2);shot('empty before warming',True)
  for i in range(4):
   wait('s.spawnValid');p.locator('#spawn-here').click();wait('s.fleet.length===1 && !s.spectator')
   p.keyboard.press('l');p.keyboard.press('l');settle(3)
   if i==0:q['prewarmedWithLamps']=p.evaluate('__ownedAudit.warm()');settle(2)
   p.locator('#wire-btn').click();wait('window.__s4.debug().active');settle();s=shot('car '+str(i+1)+' in physical inspector')
   check(s['liveCars']==1 and s['debugDom']==1,'one owned vehicle and one live inspector '+str(i+1));tagged=p.evaluate('__ownedAudit.tag()');assert tagged['geometry']['owned']>70
   remove();wait('s.spectator && !s.fleet.length');settle(4);return_home(home);settle(4);z=shot('empty '+str(i+1),True)
   check(z['debugDom']==0,'no inspector in empty sandbox '+str(i+1));owned=p.evaluate('__ownedAudit.counts');z['observedCarResources']=owned
   check(all(v['owned']==v['disposed'] and v['repeated']==0 for v in owned.values()),'every physical car/inspector resource was disposed once '+str(i+1))
  empt=[z for z in q['captures'] if z['label'].startswith('empty ') and 'warming' not in z['label']]
  check(len(empt)==4,'four complete UI spawn/remove cycles')
  # World scenery can be uploaded lazily from new cameras. Assert stable retained resources
  # after the first cycle, not equality with a camera that never rendered the area.
  held=empt[1:]
  for fld in ['geometries','textures','programs']:
   vals=[e['resources'][fld] for e in held];check(max(vals)==min(vals),'no growing retained '+fld+': '+str(vals))
  for fld in ['Buffer','Texture','Program','VertexArray','Renderbuffer','Framebuffer']:
   vals=[e['gl'][fld] for e in held];check(max(vals)==min(vals),'no accumulating WebGL '+fld+' handles: '+str(vals))
  check(abs(empt[-1]['heap']-empt[0]['heap'])<4e6,'no remaining per-car JS heap after collection (allow JIT/test noise)')
  check(not q['errors'],'no page or WebGL console errors')
  b.close()
except Exception as e:
 q['errors'].append(str(e));raise
finally:
 out.write_text(json.dumps(q,ensure_ascii=False,indent=2));srv.shutdown()
