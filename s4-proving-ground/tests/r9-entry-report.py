"""Summarize actual frame samples, without using the driver's camera to estimate the car's roll.
The browser QA exports only synthetic-model geometry and standard telemetry."""
import sys,json,math,statistics
from pathlib import Path
def summarize(folder):
 run=json.loads((folder/'run.json').read_text());rows=json.loads((folder/'trace.json').read_text());out={k:v for k,v in run.items() if k not in ('milestones','landmarks')}
 out['events']=[{k:v for k,v in e.items() if k in ('tag','t','kmh','x','z','upY','roll','crush','impact','guard','yaw','steer','gas','surf')} for e in run['milestones']]
 if not rows:return out
 out['samples']=len(rows)
 norm=lambda a,b:math.dist(a,b)
 med=lambda a,k:[statistics.median(v[k][i] for v in a) for i in range(len(a[0][k]))]
 parked=[e for e in rows if e['phase']=='park' and e['cam']=='cockpit'][-8:]
 if not parked:return out
 md=med(parked,'dial');me=med(parked,'eyeBody');mc=med(parked,'dashBody');mcol=med(parked,'dashCowl');ms=med(parked,'diags')
 # Actual apparent movement in degrees (angle of the ray eye→rendered material point), independent of FOV.
 def angle(a,b):
  a,b=[a[0],a[1],1],[b[0],b[1],1];return math.degrees(math.acos(max(-1,min(1,sum(i*j for i,j in zip(a,b))/math.sqrt(sum(i*i for i in a)*sum(i*i for i in b))))))
 out['atRestDialWanderDeg']=max(angle(e['dial'],md) for e in parked)
 good=[e for e in rows if e['cam']=='cockpit' and e['eyeErr']<.002 and abs(e['pitchLook'])<.0001 and abs(e['yawLook'])<.0001]
 out['confirmedViewSamples']=len(good);out['maxCameraOriginCheckM']=max(e['eyeErr'] for e in rows if e['cam']=='cockpit')
 motion=[e for e in good if e['phase'] not in ('boot','park')];out['fixedScale']=all(e['scale']==1 and e['dpr']==1 for e in motion);out['oneCar']=all(e['cars']==1 for e in motion)
 out['maxGuardCount']=max(e['guard'] for e in motion);out['maxSpeedKmh']=max(e['kmh'] for e in motion);out['maxTwistInCleanApproachDeg']=max((abs(e['twist']) for e in motion if e['phase'] in ('approach','accelerate') and e['impact']==0),default=0)
 out['preimpactCleanMaxDiagDeltaMm']=1000*max((max(abs(x-y) for x,y in zip(e['diags'],ms)) for e in motion if e['phase'] in ('approach','accelerate') and e['impact']==0),default=0)
 if run['case']=='wall':
  hit=next(e for e in motion if e['impact']>0);pre=[e for e in motion if e['t']<hit['t']][-5:];event=[e for e in motion if hit['t']<=e['t']<=hit['t']+.5]
  base=pre[-1];out.update(firstHitT=hit['t'],preImpactKmh=base['kmh'],atImpactKmh=hit['kmh'],impactSamples500ms=len(event),peakCrushCm=max(e['crush'] for e in event),post500msKmh=event[-1]['kmh'],
    peakDialFromPreDeg=max(angle(e['dial'],base['dial']) for e in event),peakDialFromRestDeg=max(angle(e['dial'],md) for e in event),
    peakPillarFromPreDeg=max(angle(e['pillar'],base['pillar']) for e in event),peakEyeFromPreMm=1000*max(norm(e['eyeBody'],base['eyeBody']) for e in event),
    peakDashFromPreMm=1000*max(norm(e['dashBody'],base['dashBody']) for e in event),
    minDialOpticalDepthM=min(e['dial'][2] for e in event),peakDashToCowlChangeMm=1000*max(max(abs(x-y) for x,y in zip(e['dashCowl'],base['dashCowl'])) for e in event),
    maxUpDragRad=max(e['pitchLook'] for e in rows),sameScaleAndNoErrors=out['fixedScale'] and not run['errors'])
  out['gate']={'actualCollision':out['preImpactKmh']>35 and out['peakCrushCm']>3,'realClusterNotScreenLocked':out['peakDialFromPreDeg']>.25,'dialInFront':out['minDialOpticalDepthM']>.23,'upwardDrag':out['maxUpDragRad']>.06}
 else:
  turn=[e for e in motion if e['phase']=='turn'];use=turn+[e for e in motion if e['phase']=='recover'];out['turnSpeedKmh']=turn[0]['kmh'];out['actualSteerRange']=[min(e['steer'] for e in turn),max(e['steer'] for e in turn)]
  out['gasRangeDuringCorner']=[min(e['gas'] for e in turn),max(e['gas'] for e in turn)];out['yawExcursionDeg']=max(e['yaw'] for e in turn)-min(e['yaw'] for e in turn)
  peak=max(use,key=lambda e:abs(e['roll']));out['peakAbsRollDeg']=abs(peak['roll']);out['minUpY']=min(e['upY'] for e in use);out['peakTwistDeg']=max(abs(e['twist']) for e in use)
  out['peakCabinGaugeDeltaMm']=1000*max(max(abs(x-y) for x,y in zip(e['diags'],ms)) for e in use);out['minWheelsOver30N']=min(sum(x>30 for x in e['loads']) for e in use)
  out['surfaces']=sorted(set(x for e in use for x in e['surf']));out['firstWorldImpactDelta']=max(e['impact'] for e in use)-turn[0]['impact']
  out['boundsXZ']=[[min(e[k] for e in use),max(e[k] for e in use)] for k in ('x','z')];out['brokenChange']=max(e['broken'] for e in use)-turn[0]['broken']
  out['peakSample']={k:peak[k] for k in ('t','x','z','kmh','steer','gas','roll','twist','upY','loads','ground','guard','surf','impact','broken')}
  out['gate']={'actualSteer':max(abs(e['steer']) for e in turn)>.60,'turnEntered':out['yawExcursionDeg']>15,'noRoofInversion':out['minUpY']>0,'noIrrelevantExternalImpact':out['firstWorldImpactDelta']==0,'dry':out['surfaces']==['dry']}
 out['gate'].update(singleNavigation=run.get('navigationCount')==1,oneCar=out['oneCar'],zeroJS=not run['errors'],noGuard=out['maxGuardCount']==0,originalScale=out['fixedScale'])
 return out
if __name__=='__main__':
 root=Path(sys.argv[1]);res={d.name:summarize(d) for d in sorted(root.iterdir()) if (d/'run.json').exists()}
 if len(sys.argv)>2:Path(sys.argv[2]).write_text(json.dumps(res,ensure_ascii=False,indent=2)+'\n')
 else:print(json.dumps({k:{kk:vv for kk,vv in v.items() if kk not in ('assets','events')} for k,v in res.items()},indent=2))
