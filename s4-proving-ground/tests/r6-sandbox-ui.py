"""Real, read-only-inspector smoke test through the shipped HTML.
CHROMIUM=/path/to/chrome S4_QA_OUT=... python3 tests/r6-sandbox-ui.py [desktop|portrait|landscape]
S4_DIST or S4_URL may override the local build. Not a real-phone or GPU benchmark.
"""
from functools import partial
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
import json,os,sys,threading,math
from pathlib import Path
from playwright.sync_api import sync_playwright
from capture_frame import snapshot
ROOT=Path(__file__).resolve().parents[1]
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
sizes={'desktop':(1040,663,False),'portrait':(360,740,True),'landscape':(760,360,True)}
def run(browser,uri,which,out):
 w,h,touch=sizes[which];ctx=browser.new_context(viewport={'width':w,'height':h},device_scale_factor=1,has_touch=touch,is_mobile=touch)
 p=ctx.new_page();p.set_default_timeout(45000);errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 def click(sel):getattr(p.locator(sel),'tap' if touch else 'click')()
 def state():
  return p.evaluate("""()=>{const s=window.__s4.state();return {frames:s.frames,spectator:s.spectator,activeId:s.activeId,fleet:s.fleet,spawn:s.spawnPose,camera:s.camera,flight:s.flight,inputs:s.rawInputs,paused:s.paused,valid:s.spawnValid,eye:s.cameraEye}}""")
 def bound(sel):
  b=p.locator(sel).bounding_box();assert b and b['x']>=-1 and b['y']>=-1 and b['x']+b['width']<=w+1 and b['y']+b['height']<=h+1,(which,sel,b);return b
 def apart(a,b):
  l,r=bound(a),bound(b)
  assert (min(l['x']+l['width'],r['x']+r['width'])<=max(l['x'],r['x']) or min(l['y']+l['height'],r['y']+r['height'])<=max(l['y'],r['y'])),(which,'overlap',a,b,l,r)
 def snap(name):
  if out:snapshot(p,out/(which+'-'+name+'.jpg'),quality=78)
 def clearPatch():
  if p.locator('#spawn-here').is_enabled():return
  # The initial eye can be near the sedan or a wall. Move deliberately, using
  # normal user input and the actual enabled state, rather than injecting a pose.
  for key in ['d','s','a','w']:
   p.keyboard.down('Shift');p.keyboard.down(key)
   try:p.wait_for_function("!document.querySelector('#spawn-here').disabled",timeout=5500);return
   except Exception:pass
   finally:p.keyboard.up(key);p.keyboard.up('Shift')
  raise AssertionError((which,'no clear area reachable',state()))
 ids=[]
 try:
  p.goto(uri+'/?inspect=1',wait_until='load',timeout=90000);p.locator('#start:enabled').wait_for(timeout=90000)
  assert p.locator('button[data-sc],button[data-run],button[data-pad],button[data-glass-test]').count()==0
  click('#start');p.locator('#fleet-btn').wait_for();first=state()['activeId'];ids.append(first)
  # No driving controls hidden under the new mode/fleet bar.
  apart('#sandbox-bar','.tool-rail')
  if touch:bound('#throttle');bound('#steer')
  click('#spectate-btn');p.locator('#spawn-here').wait_for();assert not p.locator('#throttle').is_visible();apart('#spawn-dock','.tool-rail')
  if touch:
   for c in ['#s4-flight-stick','#s4-flight-up','#s4-flight-down']:apart('#spawn-dock',c);apart('#sandbox-bar',c)
   # A physical touch on the new stick moves the observer. No pedal is pressed.
   js=ctx.new_cdp_session(p);a=bound('#s4-flight-stick');x=a['x']+.5*a['width'];y=a['y']+.5*a['height']
   before=state()['eye'];js.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':x,'y':y,'id':7}]})
   js.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':x+.31*a['width'],'y':y,'id':7}]})
   try:p.wait_for_function("(a)=>{const s=window.__s4.state();return Math.hypot(s.cameraEye.x-a.x,s.cameraEye.z-a.z)>.5}",arg=before,timeout=20000)
   finally:js.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]});js.detach()
   assert (state().get('inputs') or {}).get('throttle',0)==0
  clearPatch();snap('flight');at=state()['spawn'].copy()
  click('#spawn-setup');click('input[name=garage-drive][value=awd]');click('input[name=garage-engine][value=turbo]');click('input[name=garage-color][value=moss]')
  st=state();p.keyboard.press('v');p.keyboard.press('g');assert p.locator('#garage-sheet[open]').is_visible() and len(state()['fleet'])==1 and st['spectator']
  click('#garage-spawn');p.locator('#spawn-dock').wait_for(state='hidden');s=state();second=s['activeId'];ids.append(second);assert first!=second and len(s['fleet'])==2 and not s['spectator']
  new=next(c for c in s['fleet'] if c['id']==second);assert new['config']['drive']=='awd' and new['config']['engine']=='turbo' and new['config']['color']=='moss'
  assert math.hypot(new['x']-at['x'],new['z']-at['z'])<.30,('not below observer',at,new)
  click('#fleet-btn');click('#fleet-compare-tab')
  t=p.locator('#compare-table');assert t.locator('thead th').count()==3 and '2.0 Turbo' in t.inner_text() and 'Broken beams' in t.inner_text()
  snap('compare');click('#fleet-manage-tab');row=lambda ident:('[data-car-id="'+str(ident)+'"] ')
  click(row(first)+'[data-fleet-action=drive]');assert state()['activeId']==first
  click('#pause-btn');click('#menu-garage');click('input[name=garage-color][value=vermilion]');click('#garage-spawn');assert state()['paused'] and len(state()['fleet'])==2
  click('#environment-btn');assert p.locator('#env-fog').is_visible();click('#env-back');click('#resume-btn')
  click('#fleet-btn');click(row(second)+'[data-fleet-action=remove]');click(row(second)+'[data-fleet-action=keep]');assert len(state()['fleet'])==2
  click(row(second)+'[data-fleet-action=remove]');click(row(second)+'[data-fleet-action=confirm-remove]');assert len(state()['fleet'])==1
  click(row(first)+'[data-fleet-action=remove]');click(row(first)+'[data-fleet-action=confirm-remove]');p.locator('#spawn-here').wait_for();s=state()
  assert s['spectator'] and not s['fleet'] and not p.locator('#throttle').is_visible() and not p.locator('#spectate-btn').is_visible(),s
  clearPatch();click('#spawn-here');p.locator('#spawn-dock').wait_for(state='hidden');fresh=state()['fleet'];assert len(fresh)==1 and fresh[0]['config']['color']=='vermilion',fresh
  click('#widgets-btn');assert p.locator('#widget-panel').is_visible();click('#catalog-done')
  assert not errors,errors;print(json.dumps({'profile':which,'passed':True,'firstCars':ids,'recreated':fresh[0]['id'],'actualSpawnOffsetMetres':round(math.hypot(new['x']-at['x'],new['z']-at['z']),4),'errors':errors}),flush=True)
 finally:ctx.close()
def main():
 server=None;uri=os.getenv('S4_URL','').rstrip('/')
 if not uri:
  server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=os.getenv('S4_DIST',str(ROOT/'dist'))));threading.Thread(target=server.serve_forever,daemon=True).start();uri='http://127.0.0.1:'+str(server.server_port)
 out=Path(os.environ['S4_QA_OUT']) if 'S4_QA_OUT' in os.environ else None
 if out:out.mkdir(parents=True,exist_ok=True)
 try:
  with sync_playwright() as pw:
   br=pw.chromium.launch(executable_path=os.getenv('CHROMIUM'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--in-process-gpu'])
   try:
    for which in sys.argv[1:] or list(sizes):run(br,uri,which,out)
   finally:br.close()
 finally:
  if server:server.shutdown()
if __name__=='__main__':main()
