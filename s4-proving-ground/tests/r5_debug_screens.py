"""Visual proof of actual collision geometry on two successive rendered frames."""
import base64,io,json
from PIL import Image,ImageStat

def intact(page,client,act,mobile,W,H,out,hashes):
 kind='touch' if mobile else 'desktop';checks=[]
 if mobile:
  act('#s4d-expand')
  # A genuine two-finger pinch backs the portrait camera away from the car.
  def pinch(kind,half):
   pts=[] if kind=='touchEnd' else [{'x':W*.52-half,'y':H*.41,'id':12},{'x':W*.52+half,'y':H*.41,'id':13}];client.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':pts})
  pinch('touchStart',125)
  for half in [105,83,60,37,22]:pinch('touchMove',half)
  pinch('touchEnd',0)
 else:page.mouse.move(W*.60,H*.61);page.mouse.wheel(0,550);page.mouse.wheel(0,550)
 page.wait_for_function('()=>window.__s4.debug().view.roadSamples>0');stable=0;snap=None
 for attempt in range(10):
  frame=page.evaluate('window.__s4.state().frames');page.wait_for_function(f'()=>window.__s4.state().frames>{frame}+2');capt=base64.b64decode(client.send('Page.captureScreenshot',{'format':'jpeg','quality':86,'fromSurface':True,'captureBeyondViewport':False})['data']);im=Image.open(io.BytesIO(capt));roi=im.crop((int(W*(.05 if mobile else .36)),int(H*.30),int(W*.95),int(H*.69)));sd=ImageStat.Stat(roi).stddev
  # Turquoise contact faces or blue wire spheres must occur in the free
  # middle of the scene, not just letter shapes in HUD.
  color=sum(1 for r,g,bv in (roi.get_flattened_data() if hasattr(roi,'get_flattened_data') else roi.getdata()) if (g>r+22 and bv>r+17) or (bv>r+30 and bv>g+8));good=min(sd)>7 and color>140
  checks.append({'frame':frame,'rgbSigma':[round(x,2) for x in sd],'contactColorPixels':color,'valid':good});stable=stable+1 if good else 0
  if stable>=2:snap=capt;break
 assert snap is not None,checks;live=page.evaluate('({stats:window.__s4.debug().view,bodyHidden:window.__s4.debug().solidHidden,car:((s)=>({speed:s.signedSpeed,breaks:s.broken,impact:s.impact.serial}))(window.__s4.state())})');assert live['bodyHidden'] and live['car']['breaks']==0
 name=kind+'-colliders-intact.jpg';(out/name).write_bytes(snap);(out/(kind+'-intact-colliders.json')).write_text(json.dumps({'buildSha256':hashes,'kind':kind,'file':name,'captureTrials':checks,'live':live,'errors':[]},indent=2));print(kind,checks[-1],live['stats']['contactFaces'],flush=True)
 return checks
