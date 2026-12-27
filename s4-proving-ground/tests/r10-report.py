"""Condense real benchmark records produced by R10.md's A/B runs (no generated or extrapolated phone FPS).
Usage: python tests/r10-report.py DIRECTORY_WITH_RAW_RUNS > docs/R10-READINGS.json
R9 phase records and final candidate phase records originate in separate unchanged releases.
"""
from pathlib import Path
import json,sys,math
D=Path(sys.argv[1]);ROOT=Path(__file__).resolve().parents[1]
load=lambda p:json.loads(p.read_text())
get=lambda s:load(D/s)
def camera(s):
 d=get(s);r=d['rows'];park=[x for x in r if x['phase']=='park'][-1];ph=lambda x: math.degrees(math.asin(x['dir'][1]));moving=[q for q in r if q['phase']!='park']
 return dict(view=d['view'],touch=d['touch'],entry='real controls; read-only observer',frames=len(r),maxKmh=max(x['k'] for x in moving),framingDriftM=max(abs(x['dist']-park['dist']) for x in moving),gazePitchFromRestDeg=max(abs(ph(x)-ph(park)) for x in moving),restrainedHeadMaxZmm=1000*max(abs(x['head'][2]) for x in moving),maxGuards=max(x['guard'] for x in r),errors=d['errors'])
def level(s):
 return {ph:{'kmh':v['speedKmh'],'floorBowMm':v['bowMm'][5],'permanentBeamMm':v['plastMm'],'broken':v['broken'],'guards':v['guards']} for ph,v in get(s).items()}
def lane(s):
 return [dict(gas=v['throttle'],speedsKmh=[v['entryKmh'],v['exitKmh']],travelMm=v['travelMm'],springSpeedMps=v['springSpeedMps'],lightWheelMaxSeconds=v['lightTimeS'],lightFraction=v['lightFraction'],peakCamberDeg=v['camberDeg']['max'],guards=v['guard'],broken=v['broken'],lostTyres=v['tyresLost']) for v in (json.loads(x) for x in (D/s).read_text().splitlines())]
def simple(s):
 d=get('browser/'+s);return {'mode':d['mode'],'audio':d['audio'],'nightHour':d['nightHour'],'surface':d['surface'],'headlights':d['emitterCandela'],'errors':d['errors']}
def fleet(s):
 d=get('browser/'+s);return {k:d[k] for k in ('viewport','touch','errors')}|{'milestones':[m['event'] for m in d['milestones']]}
def crash():
 run=get('crashpc/run.json');rows=get('crashpc/trace.json');good=[x for x in rows if x['cam']=='cockpit' and x['eyeErr']<.002];first=next(r for r in good if r['impact']);pre=[v for v in good if v['t']<first['t']][-1];w=[v for v in good if first['t']<=v['t']<=first['t']+.5]
 def angle(a,b):
  a,b=[*a[:2],1],[*b[:2],1]
  return math.degrees(math.acos(max(-1,min(1,sum(i*j for i,j in zip(a,b))/(math.hypot(*a)*math.hypot(*b))))))
 assert run['completed'] and not run['errors']
 return dict(preImpactKmh=pre['kmh'],apparentDialMotionDeg500ms=max(angle(x['dial'],pre['dial']) for x in w),peakFrontCrushCm500ms=max(v['crush'] for v in w),frames500ms=len(w),guards=max(v['guard'] for v in rows),errors=run['errors'],cameraMode='cockpit')
before='r9-lane.jsonl';st=get('final-structure.json');perf=get('cpu-cost.json')
out=dict(source='R9 a8b24299a04f092a6ea0355179f9480dc656f70d versus R10 local packaged game. Cloud Chromium with software renderer. No physical phone. No BeamNG parity claim.',ratesNm={'before':[31500,27000],'after':[47250,40500]},structureBefore=load(ROOT/'docs/R9-STRUCTURE-READINGS.json')['r9']['elastic']['rollCouples'],structureAfter=st['rollCouples'],massKg=st['rippleLane']['inventoryKg'],levelBefore=level('r9-level.json'),levelAfter=level('final-level.json'),laneBefore=lane(before),laneAfter=lane('final-suspension.jsonl'),crashBench=get('final-impact.json'),mirrorBench=get('final-mount.json')['rough'],cameraBefore=[camera(s) for s in ['r9-external.json','r9-cockpit.json']],cameraAfter=[camera(s) for s in ['final-touch-chase.json','final-desktop-chase.json','final-desktop-cockpit.json','final-touch-cockpit.json']],crashFromDriversSeat=crash(),browserSmokes=[simple(s) for s in ['desktop-verified.json','touch-verified.json']],fleetSmokes=[fleet(s) for s in ['desktop.json','portrait.json']],cpuNote='Two repetitions per version, 1 warmup, alternating. Physics thread CPU per 1/120 s tick; not frame rate. Host is shared. Results are descriptive, not guaranteed improvements.',cpuFixedMs={k:{variant:d[variant]['phases']['fixed']['cpuMeanMs'] for variant in ['baseline','candidate']} for k,d in perf['cases'].items()})
print(json.dumps(out,indent=2,ensure_ascii=False))
