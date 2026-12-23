"""Real multitouch input in two mobile viewports. Build first (npm run build).
Run CHROMIUM=/path/to/chrome python tests/mobile-smoke.py [portrait|landscape].
Screenshots are stored in QA_OUT or playwright-report/.
"""
from pathlib import Path
import os,sys,threading,functools
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from playwright.sync_api import sync_playwright
base=Path(__file__).resolve().parents[1]/'dist'
out=Path(os.getenv('QA_OUT','playwright-report'));out.mkdir(parents=True,exist_ok=True)
class H(SimpleHTTPRequestHandler):
    def log_message(self,*a):pass
server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(H,directory=str(base)))
threading.Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_port}/?inspect=1'
def run(w,h,mode):
    with sync_playwright() as pw:
        b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--in-process-gpu'])
        c=b.new_context(viewport={'width':w,'height':h},device_scale_factor=1,has_touch=True,is_mobile=True,ignore_https_errors=False)
        p=c.new_page();err=[];p.set_default_timeout(30000);p.on('pageerror',lambda e:err.append(str(e)))
        p.on('console',lambda msg:print('CONSOLE',msg.type,msg.text[:250],flush=True) if msg.type in ('error','warning') and 'ReadPixels' not in msg.text else None)
        p.goto(url,wait_until='load',timeout=90000);p.wait_for_function('window.__pelican?.state().frames > 1',timeout=90000)
        def s():return p.evaluate('window.__pelican.state()')
        def snap(suffix):p.screenshot(path=str(out/(mode+'-'+suffix+'.png')),timeout=50000)
        print('loaded',mode,s(),flush=True)
        r=p.locator('#welcome').bounding_box();assert r['x']>=0 and r['y']>=-1 and r['x']+r['width']<=w+1 and r['y']+r['height']<=h+1,r
        snap('welcome');p.locator('#start').tap(timeout=30000)
        p.wait_for_function('window.__pelican.state().started && document.documentElement.dataset.view==="play"')
        for id in ['#stick','#mount','#bell','#brake','#boost','#pause','#mute']:
            r=p.locator(id).bounding_box();assert r and r['x']>=0 and r['y']>=0 and r['x']+r['width']<=w+1 and r['y']+r['height']<=h+1,(id,r)
        assert not p.locator('.key-strip').is_visible()
        cd=c.new_cdp_session(p)
        te=lambda t,pts:cd.send('Input.dispatchTouchEvent',dict(type=t,touchPoints=pts))
        def pt(x,y,i):return dict(x=x,y=y,id=i,radiusX=3,radiusY=3)
        def center(id):
            r=p.locator(id).bounding_box()
            return r['x']+r['width']/2,r['y']+r['height']/2
        def frame(n):p.wait_for_function('n=>window.__pelican.state().frames>=n',arg=s()['frames']+n,timeout=60000)
        x,y=center('#stick');qx,qy=center('#boost')
        cx=w*.62;cy=h*.40
        pre=s()
        te('touchStart',[pt(x,y,1)])
        te('touchMove',[pt(x,y-38,1)])
        te('touchStart',[pt(x,y-38,1),pt(qx,qy,2)])
        te('touchStart',[pt(x,y-38,1),pt(qx,qy,2),pt(cx,cy,3)])
        te('touchMove',[pt(x,y-38,1),pt(qx,qy,2),pt(cx+45,cy+18,3)])
        frame(4)
        after=s()
        assert p.locator('#stick.engaged').count()==1 and p.locator('#boost.is-down').count()==1,'lost multitouch'
        assert after['speed']>0 and after['rideMetres']>pre['rideMetres'] and abs(after['cameraYaw']-pre['cameraYaw'])>.02,(pre,after)
        snap('play')
        te('touchEnd',[])
        assert p.locator('#stick.engaged,#boost.is-down').count()==0,'stuck'
        bx,by=center('#brake');te('touchStart',[pt(bx,by,4)]);frame(3);te('touchEnd',[])
        p.locator('#mount').tap()
        p.wait_for_function('!window.__pelican.state().riding')
        assert p.locator('#mount-label').inner_text()=='Сесть'
        p.locator('#bell').tap()
        assert 'порт' in p.locator('#toast').inner_text()
        pre=s();te('touchStart',[pt(x,y,1)]);te('touchMove',[pt(x+40,y,1)]);frame(4);te('touchEnd',[])
        assert s()['walkMetres']>pre['walkMetres']
        p.locator('#mute').tap();assert 'Включить' in p.locator('#mute').get_attribute('aria-label')
        p.locator('#pause').tap();assert p.locator('#pause-sheet').is_visible()
        p.locator('#reset').tap();p.locator('#resume').tap();assert p.locator('#hud').is_visible() and s()['riding']
        p.locator('#mount').tap();p.wait_for_function('!window.__pelican.state().riding');p.locator('#mount').tap();p.wait_for_function('window.__pelican.state().riding')
        assert not err,err
        print('PASSED',mode,'controls, collisions-free movement, orbit, multimodal, menu, sound',s(),flush=True)
        b.close()
if __name__=='__main__':
    args=sys.argv[1:] or ['portrait','landscape']
    for mode in args:run(390 if mode=='portrait' else 844,844 if mode=='portrait' else 390,mode)
    server.shutdown()
