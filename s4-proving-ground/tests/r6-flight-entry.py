"""Free flight through the actual R6 entry point. No simulation setters or injected DOM events.

Run after npm run build:
  python tests/r6-flight-entry.py [desktop|portrait|landscape|all]
Options: S4_DIST or S4_URL; CHROMIUM; S4_QA_OUT (screens and machine-readable evidence).
Requires Playwright Chromium with WebGL 2. A touch emulator is not a GPU/phone FPS benchmark.
"""
from functools import partial
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
import json,math,os,shutil,sys,tempfile,threading
from pathlib import Path
from playwright.sync_api import sync_playwright
from capture_frame import snapshot

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*a):pass

def near_xyz(a,b,epsilon=1e-5):
    return math.dist([a[k] for k in ('x','y','z')],[b[k] for k in ('x','y','z')])<epsilon

def wrapped(x):return math.atan2(math.sin(x),math.cos(x))

def run(browser,mode,url,out):
    w,h={'desktop':(900,600),'portrait':(390,780),'landscape':(760,390)}[mode]
    mobile=mode!='desktop'
    ctx=browser.new_context(viewport={'width':w,'height':h},device_scale_factor=1,has_touch=mobile,is_mobile=mobile)
    p=ctx.new_page();p.set_default_timeout(65000);checks=[];samples={};errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.on('console',lambda msg:errors.append(msg.text) if msg.type=='error' else None)
    if os.getenv('S4_QA_LOG'): p.on('console',lambda msg:print(msg.type,msg.text[:300],flush=True))
    cdp=ctx.new_cdp_session(p)
    def mark(label,v=True,details=None):
        assert v,(label,details);checks.append(label);print('PASS',mode,label,flush=True)
    def st():return p.evaluate('window.__s4.state()')
    def wait(expr,t=70000):p.wait_for_function('()=>{const s=window.__s4?.state();return !!s&&('+expr+');}',timeout=t,polling=100)
    def frames(n=3):wait('s.frames>='+str(st()['frames']+n))
    def hit(sel):
        node=p.locator(sel);node.tap() if mobile else node.click()
    def center(sel):
        box=p.locator(sel).bounding_box();assert box is not None,sel
        return (box['x']+box['width']/2,box['y']+box['height']/2)
    def on_canvas(x,y):return p.evaluate('([x,y])=>document.elementFromPoint(x,y)?.id==="game"',[x,y])
    def look_area():
        for xp,yp in [(.53,.53),(.48,.56),(.47,.67),(.56,.64),(.65,.65),(.70,.58)]:
            x,y=w*xp,h*yp
            if on_canvas(x,y):return x,y
        raise AssertionError('No unobstructed canvas look region')
    def touch(kind,pts):cdp.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':[{'x':x,'y':y,'id':i,'radiusX':3,'radiusY':3,'force':.8} for x,y,i in pts]})
    def drag(dx,dy):
        x,y=look_area()
        assert 1<x+dx<w-1 and 1<y+dy<h-1,(x,y,dx,dy,w,h)
        if mobile:
            touch('touchStart',[(x,y,4)]);touch('touchMove',[(x+dx,y+dy,4)]);touch('touchEnd',[])
        else:
            p.mouse.move(x,y);p.mouse.down();p.mouse.move(x+dx,y+dy,steps=3);p.mouse.up()
        frames(2)
    def turn(target):
        # Closed-loop steering, based on the observed camera direction. This
        # only operates the visible canvas, not the camera or world objects.
        for _ in range(7):
            a=wrapped(st()['flight']['yaw']-target)
            if abs(a)<.009:return
            dx=a/(.0059 if mobile else .00375);drag(max(-w*.26,min(w*.26,dx)),0)
        raise AssertionError('Could not steer to the target using drag')
    def inspect_footprint():
        # Aim down for the evidence shot. The ground target is always under
        # the observer, never forced into the middle of a horizontal view.
        for _ in range(8):
            d=st()['flight']['pitch']+1.39
            if abs(d)<.012:return
            dy=d/(.00535 if mobile else .0035);drag(0,max(-h*.24,min(h*.24,dy)))
        raise AssertionError('Could not inspect the footprint using drag')
    try:
        p.goto(url+'/?inspect=1',wait_until='load',timeout=150000)
        wait('s.ready && s.frames>=2');hit('#start');wait('s.started && !s.paused && !s.spectator');frames(3)
        driving=st()['cameraEye'];hit('#spectate-btn') if mobile else p.keyboard.press('v')
        wait('s.spectator && s.flight.active');first=st();samples['entry']={'driveEye':driving,'flight':first['flight']}
        mark('Spectator inherits the current camera eye',near_xyz(driving,first['cameraEye'],.45),samples['entry'])
        mark('Drive gauges and pedals are not flight inputs',not p.locator('#steer').is_visible() and not p.locator('#throttle').is_visible())
        if mobile:
            for sel in ['#s4-flight-stick','#s4-flight-up','#s4-flight-down','#spawn-here','#spectate-btn','#fleet-btn']:
                x,y=center(sel)
                assert 0<x<w and 0<y<h and p.evaluate('([sel,x,y])=>document.querySelector(sel).contains(document.elementFromPoint(x,y))',[sel,x,y]),('blocked control',sel,x,y)
            mark('Mobile flight controls, spawn and fleet are within unobstructed touch reach')
            sx,sy=center('#s4-flight-stick');ux,uy=center('#s4-flight-up');cx,cy=look_area();a=st()['flight']
            stick=(sx+25,sy-19,1);look=(cx,cy,2);ascend=(ux,uy,3)
            touch('touchStart',[(sx,sy,1)]);touch('touchMove',[stick]);touch('touchStart',[stick,look])
            touch('touchStart',[stick,look,ascend]);touch('touchMove',[stick,(cx+40,cy-26,2),ascend])
            wait(f"Math.hypot(s.flight.x-({a['x']}),s.flight.z-({a['z']}))>.48 && s.flight.y>({a['y']})+.37 && s.flight.yaw<({a['yaw']})-.10 && s.flight.pitch>({a['pitch']})+.060")
            three=st();samples['threeTouch']={'before':a,'after':three['flight'],'vehicleRaw':three['rawInputs'],'vehicleControl':three['inputs']}
            mark('Three independently owned contacts move, turn and climb simultaneously')
            mark('Flying does not actuate the car pedals',max(abs(three['rawInputs'].get(k,0)) for k in ('steer','brake','throttle','handbrake'))<.001)
            touch('touchCancel',[]);frames(3);a=st()['flight'];frames(3);b=st()['flight']
            mark('Touch cancellation releases every flight axis',near_xyz(a,b) and a['yaw']==b['yaw'] and a['pitch']==b['pitch'])
            dx,dy=center('#s4-flight-down');touch('touchStart',[(dx,dy,5)]);wait(f"s.flight.y<({a['y']})-.3");touch('touchEnd',[])
            frames(2);a=st()['flight'];frames(3);mark('A separate descent tap-and-hold releases normally',near_xyz(a,st()['flight']))
        else:
            a=st()['flight'];p.keyboard.down('d');wait(f"s.flight.x>({a['x']})+.75");p.keyboard.up('d')
            p.keyboard.down('e');wait(f"s.flight.y>({a['y']})+1");p.keyboard.up('e')
            drag(65,-32);b=st()['flight'];mark('Keyboard translation, lift and mouse drag work without pointer lock',b['yaw']<a['yaw']-.13 and b['pitch']>a['pitch']+.07 and p.evaluate('document.pointerLockElement===null'))
        # Open the native fleet dialog with W physically held.
        p.keyboard.down('w');wait('s.flight.active && !s.paused');frames(2);hit('#fleet-btn') if mobile else p.keyboard.press('g')
        p.wait_for_function('document.querySelector("#sandbox-fleet").open');frames(2);a=st()['flight']
        p.keyboard.down('e');p.keyboard.press('ArrowDown');frames(5);p.keyboard.up('e')
        mark('Opening Fleet clears held controls and the modal owns keyboard input',near_xyz(a,st()['flight']))
        hit('#fleet-close');frames(3)
        # Native repeat, not a fresh press: it cannot restart an old W hold.
        cdp.send('Input.dispatchKeyEvent',{'type':'keyDown','code':'KeyW','key':'w','autoRepeat':True,'windowsVirtualKeyCode':87})
        frames(3);mark('Closing the modal does not re-arm an orphaned key repeat',near_xyz(a,st()['flight']))
        p.keyboard.up('w')
        if not mobile:
            # Switch real browser tabs rather than synthesizing a blur event.
            # Some headless backends keep every page focused; record, never
            # mislabel, that limitation when it is actually observed.
            p.keyboard.down('d');frames(2)
            other=ctx.new_page();other.bring_to_front();other.goto('about:blank')
            had_blur=p.evaluate('document.hidden || !document.hasFocus()')
            blurred=st()['flight'];p.bring_to_front();other.close()
            if st()['paused']:hit('#resume-btn');wait('!s.paused && s.spectator')
            if had_blur:
                cdp.send('Input.dispatchKeyEvent',{'type':'keyDown','code':'KeyD','key':'d','autoRepeat':True,'windowsVirtualKeyCode':68})
                frames(4);mark('A real tab switch drops movement; returning cannot resume a held key',near_xyz(blurred,st()['flight']))
            else:
                samples['tabSwitch']='Headless browser did not expose a focus/visibility change; not claimed as a native blur check.'
            p.keyboard.up('d')
        hit('#fleet-btn')
        hit('[data-fleet-action="remove"]');hit('[data-fleet-action="confirm-remove"]')
        wait('s.fleet.length===0 && s.activeId===null && s.spectator && !s.paused')
        a=st()['flight'];mark('Removing the last car leaves an independent free camera',st()['flight']['active'])
        if not mobile:
            # Traverse to the physical suspension ramp, not an old spawn station.
            tx,tz=30,-25;vx,vz=tx-a['x'],tz-a['z'];dist=math.hypot(vx,vz);ux,uz=vx/dist,vz/dist
            turn(math.atan2(-vx,-vz));p.keyboard.down('Shift');p.keyboard.down('w')
            wait(f"(s.flight.x-({a['x']}))*({ux})+(s.flight.z-({a['z']}))*({uz})>{dist-1.6}",130000)
            p.keyboard.up('w');p.keyboard.up('Shift');frames(2)
            p.keyboard.down('q');wait('s.flight.y-s.spawnPose.y<.366');p.keyboard.up('q')
            a=st();samples['rampFloor']={'eye':a['flight'],'ground':a['spawnPose']}
            mark('Camera stops above the real raised ramp rather than y=0',a['spawnPose']['y']>.9 and .35<a['flight']['y']-a['spawnPose']['y']<.38,samples['rampFloor'])
            p.keyboard.down('e');wait(f"s.flight.y>({a['flight']['y']})+6");p.keyboard.up('e')
            inspect_footprint()
        else:
            # Without any car the same stick must still change x/z (no active pose to dereference).
            sx,sy=center('#s4-flight-stick');touch('touchStart',[(sx+29,sy,6)])
            wait(f"Math.hypot(s.flight.x-({a['x']}),s.flight.z-({a['z']}))>1.3");touch('touchEnd',[])
            ux,uy=center('#s4-flight-up');start=st()['flight']['y'];touch('touchStart',[(ux,uy,7)])
            wait(f's.flight.y>{start}+3.2');touch('touchEnd',[]);drag(13,20);inspect_footprint()
        wait('s.spawnValid && s.spectator');frames(2);a=st()
        snapshot(p,out/(mode+'-spectator.jpg'));wanted=a['spawnPose'];f=a['cameraForward']
        hit('#spawn-here');wait('!s.spectator && s.fleet.length===1 && !!s.carForward');b=st();nose=b['carForward']
        dot=(nose['x']*f[0]+nose['z']*f[2])/(math.hypot(nose['x'],nose['z'])*math.hypot(f[0],f[2]))
        samples['groundSpawn']={'requested':wanted,'cameraEye':a['cameraEye'],'car':{k:b[k] for k in ('x','y','z')},'headingDot':dot}
        mark('New car appears directly below the observer, not down a look ray',math.hypot(wanted['x']-b['x'],wanted['z']-b['z'])<.14 and abs(b['y']-wanted['y'])<.32 and a['cameraEye']['y']>b['y']+2,samples['groundSpawn'])
        mark('Actual nose direction matches the free camera heading',dot>.999,samples['groundSpawn'])
        mark('Driving HUD restores without flight controls',not p.locator('#s4-flight-stick').is_visible() and (not mobile or p.locator('#steer').is_visible()))
        mark('No page or console errors',not errors,errors)
    finally:
        if len(checks)==0 or errors:samples['errors']=errors
        (out/(mode+'-flight.json')).write_text(json.dumps({'mode':mode,'checks':checks,'samples':samples,'errors':errors},indent=2))
        ctx.close()

if __name__=='__main__':
    mode=sys.argv[1] if len(sys.argv)>1 else 'all'
    modes=['desktop','portrait','landscape'] if mode=='all' else [mode]
    assert all(v in ('desktop','portrait','landscape') for v in modes)
    out=Path(os.environ.get('S4_QA_OUT') or tempfile.mkdtemp(prefix='s4-flight-qa-'));out.mkdir(parents=True,exist_ok=True)
    server=None;url=os.environ.get('S4_URL','').rstrip('/')
    if not url:
        dist=os.environ.get('S4_DIST') or str(Path(__file__).resolve().parents[1]/'dist')
        server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=dist));threading.Thread(target=server.serve_forever,daemon=True).start();url='http://127.0.0.1:'+str(server.server_port)
    try:
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM') or shutil.which('chromium') or pw.chromium.executable_path,headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--in-process-gpu'])
            print('QA output:',out,flush=True)
            for m in modes:run(browser,m,url,out)
            browser.close()
    finally:
        if server:server.shutdown()
