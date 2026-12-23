"""Use the actual entry point. Desktop mouse/keys and Android-sized portrait/landscape touch.
S4_DIST=dist CHROMIUM=/usr/bin/chromium python3 tests/garage-browser.py [desktop|portrait|landscape]
S4_URL=https://... and S4_QA_OUT=/tmp/proof are also supported.
"""
import functools, json, os, sys, tempfile, threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright
from capture_frame import snapshot

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*a): pass

def run(pw,url,mode,out):
    dims={'desktop':(1040,680),'portrait':(390,844),'landscape':(844,390)}
    width,height=dims[mode]; touch=mode!='desktop'
    br=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM') or pw.chromium.executable_path,
        args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--in-process-gpu'])
    ctx=br.new_context(viewport={'width':width,'height':height},device_scale_factor=1,has_touch=touch,is_mobile=touch)
    # Typical existing R3 installation, with saved sizes in a profile the player
    # isn't using right now. Migration must not erase the other saved widgets.
    ctx.add_init_script("""if(!localStorage.getItem('garage-test-seeded')){
      localStorage.setItem('s4.widgets.layout.v1',JSON.stringify({version:1,profiles:{
        desktop:{digital:{width:147,enabled:true,x:.19,y:1},test:{enabled:true,x:.1}},
        portrait:{test:{enabled:true,width:135},damage:{enabled:true,width:83}},
        landscape:{test:{enabled:true},dial:{enabled:true,width:91}}}}));localStorage.setItem('garage-test-seeded','1');
    }""")
    p=ctx.new_page();err=[];p.set_default_timeout(40000);p.on('pageerror',lambda e:err.append(str(e)))
    p.on('console',lambda e:err.append(e.text) if e.type=='error' and 'favicon' not in e.text.lower() else None)
    def hit(sel):
        el=p.locator(sel);el.tap() if touch else el.click()
    def state():return p.evaluate('window.__s4.state()')
    def wait(expr):p.wait_for_function('()=>{const s=window.__s4?.state();return !!s&&('+expr+');}',timeout=95000)
    def choose(key,opt):hit(f'#garage-sheet input[name="garage-{key}"][value="{opt}"]')
    def visible_bounds(sel):
        box=p.locator(sel).bounding_box()
        assert box and 0<=box['x'] and 0<=box['y'] and box['x']+box['width']<=width+1 and box['y']+box['height']<=height+1,(mode,sel,box)
    def shot(name):
        if out:snapshot(p,out/f'garage-{mode}-{name}.jpg')
    def opened(trigger):hit(trigger);p.locator('#garage-sheet[open]').wait_for()
    def check_drive_torque(layout):
        if touch:
            r=p.locator('#throttle').bounding_box();cd=ctx.new_cdp_session(p)
            cd.send('Input.dispatchTouchEvent',dict(type='touchStart',touchPoints=[dict(x=r['x']+r['width']/2,y=r['y']+r['height']/2,id=1)]))
        else:p.keyboard.down('w')
        try:
            wait('s.wheelTorques.reduce((t,v)=>t+Math.abs(v),0)>120')
            wheels=state()['wheelTorques'];driven=[i for i,n in enumerate(wheels) if abs(n)>5]
            assert driven=={'fwd':[0,1],'rwd':[2,3],'awd':[0,1,2,3]}[layout],(layout,wheels)
        finally:
            if touch:cd.send('Input.dispatchTouchEvent',dict(type='touchEnd',touchPoints=[]));cd.detach()
            else:p.keyboard.up('w')
        return [round(x,1) for x in wheels]
    default={'drive':'fwd','engine':'touring','tyres':'road','color':'lagoon'}
    chosen={'drive':'awd','engine':'turbo','tyres':'drift','color':'saffron'}
    rear={'drive':'rwd','engine':'sport','tyres':'road','color':'vermilion'}
    try:
        p.goto(url+'/?inspect=1',wait_until='load',timeout=90000);wait('s.ready && s.frames>1 && !s.started');print('READY',mode,flush=True)
        assert state()['garage']==default
        migrated=p.evaluate("JSON.parse(localStorage.getItem('s4.widgets.layout.v1')).profiles")
        assert all('test' not in v for v in migrated.values()) and migrated['desktop']['digital']['width']==147 and migrated['portrait']['damage']['width']==83 and migrated['landscape']['dial']['width']==91
        assert p.locator('#widget-test,#surface-label,[data-widget-config=test]').count()==0
        assert p.locator('#widget-damage,#widget-status').count()==2
        opened('#welcome-garage')
        for s in ['#garage-sheet','#garage-spawn','#garage-cancel']:visible_bounds(s)
        assert p.locator('#garage-sheet input[type=radio]').count()==14
        assert p.locator('#garage-sheet input:checked').count()==4
        if not touch:
            assert p.evaluate("document.activeElement.name==='garage-drive'")
            p.keyboard.press('ArrowRight');assert p.locator('input[name=garage-drive][value=rwd]').is_checked()
            p.keyboard.press('Enter');assert not state()['started']
            p.keyboard.press('Escape');assert p.locator('#garage-sheet').is_hidden() and p.evaluate("document.activeElement.id")== 'welcome-garage'
            opened('#welcome-garage');assert p.locator('input[name=garage-drive][value=fwd]').is_checked()
        for key,val in chosen.items():choose(key,val)
        assert p.locator('#garage-sheet').get_attribute('data-drive')=='awd'
        assert p.locator('#garage-sheet').evaluate("e=>e.style.getPropertyValue('--garage-paint')")=='#d9a737'
        assert state()['garage']==default and not state()['started']
        assert p.evaluate("localStorage.getItem('s4.garage.v1')")==None
        shot('configured');hit('#garage-spawn');wait("s.started&&!s.paused && s.garage.drive==='awd'")
        assert state()['garage']==chosen and state()['paintHex']=='#d9a737'
        qt1=check_drive_torque('awd')
        hit('#pause-btn');wait('s.paused');previous=state()
        opened('#menu-garage')
        for key,val in rear.items():choose(key,val)
        assert state()['garage']==chosen and abs(state()['physicsClock']-previous['physicsClock'])<1e-8
        hit('#garage-cancel');assert state()['paused'] and p.locator('#pause-sheet').is_visible()
        assert state()['garage']==chosen and p.evaluate("JSON.parse(localStorage.getItem('s4.garage.v1'))")==chosen
        opened('#menu-garage');assert p.locator('input[name=garage-drive][value=awd]').is_checked()
        for key,val in rear.items():choose(key,val)
        hit('#garage-spawn');wait("s.started&&!s.paused && s.garage.drive==='rwd'")
        assert state()['garage']==rear and state()['paintHex']=='#b44738'
        qt2=check_drive_torque('rwd')
        hit('#reset-btn');wait("s.kmh<2&&s.detached===0");assert state()['garage']==rear
        hit('#inspect-btn');wait("s.camera==='inspect'");hit('#inspect-btn');wait("s.camera==='chase'")
        hit('#widgets-btn');wait('s.paused');assert p.locator('#widget-list [data-widget-toggle]').count()==4
        assert p.locator('#widget-list [data-widget-toggle=damage],#widget-list [data-widget-toggle=status]').count()==2
        hit('#catalog-done');wait('!s.paused');shot('running')
        p.reload(wait_until='load',timeout=90000);wait('s.ready && !s.started && s.frames>1')
        assert state()['garage']==rear
        assert 'RWD' in p.locator('#welcome-garage').inner_text();hit('#start');wait("s.started&&!s.paused");assert state()['garage']==rear
        hit('#pause-btn');wait('s.paused');opened('#menu-garage')
        for key,val in default.items():choose(key,val)
        hit('#garage-spawn');wait("s.garage.drive==='fwd'&&!s.paused")
        qt3=check_drive_torque('fwd');assert state()['paintHex']=='#356d98'
        assert not err,err
        print('PASS',mode,'14 choices; persisted garage; pause/draft cancel; repaired car keeps its build; R3 layout migration; inspect and four HUD apps; wheel torques at throttle:',json.dumps({'awd':qt1,'rwd':qt2,'fwd':qt3}),flush=True)
    except Exception:
        print('FAILED',mode,err,flush=True)
        if not p.is_closed():
            print('PAGE',p.locator('body').inner_text(timeout=12000)[:900],flush=True)
        raise
    finally:br.close()

def main():
    source=Path(os.environ.get('S4_DIST',Path(__file__).resolve().parents[1]/'dist'));out=Path(os.environ['S4_QA_OUT']) if os.environ.get('S4_QA_OUT') else None
    if out:out.mkdir(parents=True,exist_ok=True)
    server=None;url=os.environ.get('S4_URL','').rstrip('/')
    if not url:
        server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=str(source)))
        threading.Thread(target=server.serve_forever,daemon=True).start();url='http://127.0.0.1:'+str(server.server_port)
    try:
        with sync_playwright() as pw:
            for m in sys.argv[1:] or ['desktop','portrait','landscape']:run(pw,url,m,out)
    finally:
        if server:server.shutdown()

if __name__=='__main__':main()
