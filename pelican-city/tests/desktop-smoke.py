"""Desktop QA against the built game. No teleports or writes to game state.
Run: CHROMIUM=/path/to/chrome python tests/desktop-smoke.py --local [artifacts_dir]
Requires Python Playwright and a built dist. --local starts a loopback-only server.
"""
import json, math, os, sys
from pathlib import Path
from playwright.sync_api import sync_playwright
base=(sys.argv[1] if len(sys.argv)>1 else '--local').rstrip('/')
out=Path(sys.argv[2] if len(sys.argv)>2 else 'playwright-report');out.mkdir(parents=True,exist_ok=True)
if base=='--local':
    from functools import partial
    from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
    from threading import Thread
    handler=partial(SimpleHTTPRequestHandler,directory=str(Path(__file__).resolve().parents[1]/'dist'))
    httpd=ThreadingHTTPServer(('127.0.0.1',0),handler)
    Thread(target=httpd.serve_forever,daemon=True).start()
    base='http://127.0.0.1:'+str(httpd.server_port)
errs=[];warn=[];log=[]
def test(name,cond):
    if not cond: raise AssertionError(name)
    log.append(name);print('PASS',name,flush=True)
with sync_playwright() as pw:
    opts=dict(headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--in-process-gpu'])
    if os.getenv('CHROMIUM'):opts['executable_path']=os.environ['CHROMIUM']
    b=pw.chromium.launch(**opts);p=b.new_page(viewport={'width':1024,'height':650},device_scale_factor=1)
    p.on('pageerror',lambda e:errs.append(str(e)))
    p.on('console',lambda m: (errs if m.type=='error' else warn).append(m.text) if m.type in ('error','warning') else None)
    st=lambda:p.evaluate('window.__pelican.state()')
    p.goto(base+'/?inspect=1',wait_until='networkidle',timeout=90000)
    try:p.wait_for_function('window.__pelican?.state().frames>3',timeout=60000)
    except Exception:print('Startup errors:',errs,warn,flush=True);raise
    p.screenshot(path=str(out/'title.jpg'),type='jpeg',quality=84)
    test('WebGL scene awake with 6 real destinations',st()['ready'] and st()['total']==6)
    p.locator('#start').click();test('start enters ride mode',st()['started'] and st()['riding'])
    # Ride with real WASD, observe the first stop without writing any simulation state.
    # This modest pilot also exercises steering in the player-facing entry point.
    p.evaluate("""() => {
        let held=new Set(), ticks=0;
        function key(c,down){window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code:c,key:c.slice(3).toLowerCase(),bubbles:true}));}
        function pilot(){
          const s=window.__pelican.state();ticks++;
          if(s.delivered||ticks>500){for(const c of held)key(c,false);window.__pilotDone=true;return;}
          const a=Math.atan2(-(s.target.x-s.x),-(s.target.z-s.z))-s.yaw;
          const err=Math.atan2(Math.sin(a),Math.cos(a));const next=new Set();
          if(Math.abs(err)>.065)next.add(err<0?'KeyD':'KeyA');
          if(Math.abs(err)<.31)next.add('KeyW');
          if(Math.abs(err)>.77&&s.speed>1)next.add('Space');
          for(const c of held)if(!next.has(c))key(c,false);
          for(const c of next)if(!held.has(c))key(c,true);held=next;requestAnimationFrame(pilot);
        }requestAnimationFrame(pilot);
    }""")
    try:p.wait_for_function('window.__pilotDone',timeout=100000)
    except:print('pilot timeout:',st(),flush=True);raise
    test('bike physically rides to post office; delivery increments',st()['delivered']==1 and st()['rideMetres']>=10)
    p.keyboard.down('Space')
    p.wait_for_function('Math.abs(window.__pelican.state().speed)<.1',timeout=12000);p.keyboard.up('Space')
    test('service brake',abs(st()['speed'])<.1)
    p.screenshot(path=str(out/'desktop.jpg'),type='jpeg',quality=84)
    a=st()['cameraYaw'];p.mouse.move(601,380);p.mouse.down();p.mouse.move(799,348,steps=6);p.mouse.up()
    p.wait_for_function('a=>Math.abs(window.__pelican.state().cameraYaw-a)>.20',arg=a,timeout=5000)
    test('drag changes orbit camera',abs(st()['cameraYaw']-a)>.2)
    p.keyboard.press('e');s=st();test('dismount leaves bicycle standing',not s['riding'])
    fixed=(s['bikeX'],s['bikeZ']);p.keyboard.down('w')
    p.wait_for_function('window.__pelican.state().walkMetres>4.5',timeout=24000);p.keyboard.up('w')
    test('walk is independent: parked bicycle does not follow',fixed==(st()['bikeX'],st()['bikeZ']))
    p.keyboard.press('b');test('bell control is live',p.locator('#toast').inner_text()=='Привет, порт!')
    p.screenshot(path=str(out/'walk.jpg'),type='jpeg',quality=80)
    p.keyboard.press('r');test('recall returns to parked bicycle',st()['riding'] and st()['nearBike'])
    p.keyboard.press('e');p.keyboard.press('e');test('mount from close proximity',st()['riding'])
    p.keyboard.press('Escape');test('pause dialog',st()['paused'] and p.locator('#pause-sheet').is_visible())
    p.locator('#resume').click();test('resume',not st()['paused'])
    test('local game needs no external JS or assets',all(x.startswith(base) for x in p.evaluate("performance.getEntriesByType('resource').map(e=>e.name).filter(s=>!s.startsWith('data:'))")))
    test('no JS or shader compile errors',not errs)
    report={'passed':log,'state':st(),'errors':errs,'warnings':warn}
    (out/'desktop-report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
    print(json.dumps(report,ensure_ascii=False),flush=True);b.close()
