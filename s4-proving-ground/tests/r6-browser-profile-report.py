"""Write per-render CSV and comparable summary from the raw browser captures. No cadence outliers are discarded."""
import sys,json,csv,math,hashlib
from pathlib import Path
src,out=map(Path,sys.argv[1:3])
out.mkdir(exist_ok=True,parents=True)
tests=[('R5','render-before'),('R6','render-after-frozen')]
summary={};allframes=[]
for tag,stem in tests:
 data=json.loads((src/(stem+'.json')).read_text());cols=data['columns'];rows=data['rows']
 rendered=[];prev=None;skip=0
 for r in rows:
  d=dict(zip(cols,r))
  # Early observer revisions saw the widgets' occasional separate rAF. They issued neither a
  # draw nor a tick. Reconstruct the genuine game's interval from consecutive draw timestamps.
  if d['renderSubmitMs']<=0 and d['fixedTicks']==0:skip+=1;continue
  t=d['wallMs'];d['rawCallbackIntervalMs']=d['intervalMs'];d['intervalMs']=round(t-prev,3) if prev is not None else None;prev=t
  rendered.append(d);allframes.append(dict(revision=tag,**d))
 def qt(nums,k):return sorted(nums)[math.floor((len(nums)-1)*k)]
 def calc(rr):
  rr=[x for x in rr if x['intervalMs'] is not None]
  if not rr:return None
  vals=lambda col:[x[col] for x in rr];ds=vals('intervalMs');T=sum(ds);return {
   'framesWithPriorTimestamp':len(rr),'sampledWallS':round(T/1000,3),'actualFPS':round(1000*len(rr)/T,3),
   'intervalP50ms':qt(ds,.5),'intervalP95ms':qt(ds,.95),'worstIntervalMs':max(ds),
   'callbackP50ms':qt(vals('callbackMs'),.5),'callbackP95ms':qt(vals('callbackMs'),.95),'physicsP50ms':qt(vals('physicsMs'),.5),
   'physicsMsPerActualTick':round(sum(vals('physicsMs'))/sum(vals('fixedTicks')),3),
   'modelUpdateP50ms':qt(vals('modelUpdateMs'),.5),'drawSubmitP50ms':qt(vals('renderSubmitMs'),.5),
   'dprMin':min(vals('dpr')),'dprMax':max(vals('dpr')),'callRange':[min(vals('calls')),max(vals('calls'))],
   'triangleRange':[min(vals('triangles')),max(vals('triangles'))],'geometryRange':[min(vals('geometries')),max(vals('geometries'))],
   'textureRange':[min(vals('textures')),max(vals('textures'))],'JSHeapSampleRangeBytes':[min(vals('usedJSHeapBytes')),max(vals('usedJSHeapBytes'))]}
 bundle=(src/stem/'test.js').read_bytes()
 item={'chromium':data['browser'],'graphicsBackend':data['renderer'],'viewport':'800 × 500 CSS px, DPR1 requested, identical R5 dynamic quality/camera/driver shell',
 'testBundleSHA256':hashlib.sha256(bundle).hexdigest(),'actualRenderedFrames':len(rendered),'nonGameRafExcluded':skip,'navigationCount':data['navigationCount'],'wallDurationSec':round(rendered[-1]['wallMs']/1000,3),
 'all':calc(rendered),'clean':calc([x for x in rendered if x['phase']=='clean']),'last15s':calc([x for x in rendered if x['wallMs']>=rendered[-1]['wallMs']-15000]),
 'perPhase':{p:calc([x for x in rendered if x['phase']==p]) for p in dict.fromkeys(d['phase'] for d in rendered)},'milestones':data['captures']}
 # A physically disabled car cannot be made to perform another pass without repairing/teleporting it.
 item['driveCompletedContacts']=sum(1 for x in data['captures'] if x['label'].startswith('contact '))
 item['nextReverseAttempt']=data.get('driveStopped') or next((e for e in data['errors'] if e.startswith('reverse ')),None)
 item['pageErrors']=[e for e in data['errors'] if not e.startswith('reverse ')]
 summary[tag]=item
with (out/'R6-BROWSER-FRAMES.csv').open('w',newline='') as f:
 w=csv.DictWriter(f,fieldnames=allframes[0].keys());w.writeheader();w.writerows(allframes)
(out/'R6-BROWSER-SUMMARY.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2)+'\n')
def fmt(x,n=1):return ('%.*f'%(n,x)).replace('.',',')
rows=[]
for phase,title in [('clean','До газа (первые 5 с)'),('last15s','Последние 15 с после ударов'),('all','Весь заезд')]:
 for tag,_ in tests:
  s=summary[tag][phase]
  rows.append('| '+ ' | '.join([title,tag,fmt(s['actualFPS'],2),fmt(s['intervalP50ms'])+' / '+fmt(s['intervalP95ms']),fmt(s['callbackP50ms']),fmt(s['physicsP50ms']),fmt(s['physicsMsPerActualTick'],2),fmt(s['modelUpdateP50ms']),fmt(s['drawSubmitP50ms']),fmt(s['dprMin'],3)+'–'+fmt(s['dprMax'],3)])+' |')
print('\n'.join(rows))
