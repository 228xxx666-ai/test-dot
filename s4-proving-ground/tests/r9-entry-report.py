"""Summarize actual frame samples, without using the driver's camera to estimate the car's roll.
The browser QA exports only synthetic-model geometry and standard telemetry."""
import sys,json,math,statistics
from pathlib import Path
def summarize(folder):
 run=json.loads((folder/'run.json').read_text());rows=json.loads((folder/'trace.json').read_text());out={k:v for k,v in run.items() if k not in ('milestones','landmarks')}
 out['events']=[{k:v for k,v in e.items() if k in ('tag','t','kmh','x','z','upY','roll','crush','impact','guard','yaw','steer','gas','surf')} for e in run['milestones']]
 if not rows or not run.get('completed'):return out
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
  # A coarse, independent can-the-driver-remain-in-the-cabin witness.
  # The eye must remain between the sampled roof rails, below the roof plane
  # and within the fore/aft projection of the two roof hoops. Not a complete mesh containment test.
  def in_roof_footprint(e):
   d1,d2,w1,w2=e['diags'];x,y,z=e['eyeBody'];w=.5*(w1+w2)
   halfLength=.5*math.sqrt(max(0,(.5*(d1+d2))**2-w**2))
   return abs(x)<.5*min(w1,w2) and -.75<y<.01 and abs(z)<halfLength
  out['eyeInsideCoarseCabinAtImpact']=all(in_roof_footprint(e) for e in event)
  out['eyeHeightBelowRoofRangeM']=[min(-e['eyeBody'][1] for e in event),max(-e['eyeBody'][1] for e in event)]
  if run.get('framePhotos'):
   out['impactPhotoDeltaMs']=1000*run['framePhotos']['impact']['dt']
  out['gate']={'stableParkedView':out['atRestDialWanderDeg']<.18,'insideRoofFootprint':out['eyeInsideCoarseCabinAtImpact'],'actualCollision':out['preImpactKmh']>35 and out['peakCrushCm']>3,'realClusterNotScreenLocked':out['peakDialFromPreDeg']>.25,'dialInFront':out['minDialOpticalDepthM']>.23,'upwardDrag':out['maxUpDragRad']>.06}
 else:
  turn=[e for e in motion if e['phase']=='turn'];use=turn+[e for e in motion if e['phase']=='recover'];out['turnSpeedKmh']=turn[0]['kmh'];out['actualSteerRange']=[min(e['steer'] for e in turn),max(e['steer'] for e in turn)]
  out['gasRangeDuringCorner']=[min(e['gas'] for e in turn),max(e['gas'] for e in turn)]
  applied=[e for e in turn if abs(e['steer'])>.50];actual=applied[0]
  out['observedSteeringOnsetKmh']=actual['kmh'];out['observedSteeringOnsetPositionXZ']=[actual['x'],actual['z']]
  out['observedHeldSampleSpanSec']=applied[-1]['t']-actual['t']
  out['medianSteeringMagnitude']=statistics.median(abs(e['steer']) for e in applied)
  out['medianGasWhileSteering']=statistics.median(e['gas'] for e in applied)
  if min(e['steer'] for e in applied)<-.5:
   reversal=next(e for e in applied if e['steer']<-.5);out['rightToLeftDelaySec']=reversal['t']-actual['t']
  common={str(window):[e for e in applied if e['t']-actual['t']<=window+1e-6 and e['impact']==actual['impact']] for window in (1,1.5,2)}
  out['preExternalHitWindows']={k:{'maxAbsRoofRollDeg':max(abs(e['roll']) for e in v),'maxAbsFrontRearRoofTwistDeg':max(abs(e['twist']) for e in v),'maxRoofGaugeChangeMm':1000*max(max(abs(x-y) for x,y in zip(e['diags'],ms)) for e in v),'minLoadedWheels':min(sum(y>30 for y in e['loads']) for e in v),'lastDtSec':v[-1]['t']-actual['t'],'nFrames':len(v)} for k,v in common.items() if v}
  unwrapped=[turn[0]['yaw']]
  for a,b in zip(turn,turn[1:]):unwrapped.append(unwrapped[-1]+(b['yaw']-a['yaw']+180)%360-180)
  out['yawExcursionDeg']=max(unwrapped)-min(unwrapped)
  peak=max(use,key=lambda e:abs(e['roll']));out['peakAbsRollDeg']=abs(peak['roll']);out['minUpY']=min(e['upY'] for e in use);out['peakTwistDeg']=max(abs(e['twist']) for e in use)
  out['peakCabinGaugeDeltaMm']=1000*max(max(abs(x-y) for x,y in zip(e['diags'],ms)) for e in use);out['minWheelsOver30N']=min(sum(x>30 for x in e['loads']) for e in use)
  out['surfaces']=sorted(set(x for e in use for x in e['surf']));out['externalHitCountChange']=max(e['impact'] for e in use)-turn[0]['impact']
  clean=[]
  for e in use:
   if e['impact']!=turn[0]['impact']:break
   clean.append(e)
  pre=max(clean,key=lambda e:abs(e['roll']));iv=next((e for e in clean if e['upY']<=0),None)
  out['preHitPeakRollDeg']=abs(pre['roll']);out['preHitMinUpY']=min(e['upY'] for e in clean)
  out['preHitMinLoadedWheels']=min(sum(x>30 for x in e['loads']) for e in clean)
  out['preHitPeakTwistDeg']=max(abs(e['twist']) for e in clean);out['preHitGaugeChangeMm']=1000*max(max(abs(x-y) for x,y in zip(e['diags'],ms)) for e in clean)
  f=lambda e:{'dt':round(e['t']-turn[0]['t'],3),**{k:e[k] for k in ('x','z','kmh','upY','roll','impact','broken','rack','gas','loads')}}
  out['peakBeforeFirstExternalHit']=f(pre);out['firstInversionBeforeExternalHit']=f(iv) if iv else None
  out['firstRecordedImpact']=f(use[len(clean)]) if len(clean)<len(use) else None
  # The course's world.js defines a flat bay in this rectangle. Margins
  # include the complete sedan footprint: suspension hill begins at x=20,
  # wet lane at x=-16.55, barrier front edge z=-2.7, apron edge z=94.
  # A body-side ground hit on the way onto the roof is not a barrier trip.
  inv=next((i for i,e in enumerate(use) if e['upY']<=0),None)
  audit=use[:inv+1] if inv is not None else use
  clearMap=all(-12<=e['x']<=17 and 1<=e['z']<=91 for e in audit)
  out['allSampledCentersInFlatObstacleFreeCorridorUntilInversionOrEnd']=clearMap
  out['firstInversion']=f(use[inv]) if inv is not None else None
  # The predeclared player manoeuvre is 2.8 s (right-then-left) or 2.0 s
  # (steady touch steering), not the subsequent held input / screenshot and
  # recovery while an upright car can continue driving into the far barrier.
  # Preserve ALL later impacts and global peak/inversion, not erase them.
  duration=2.8 if run['case']=='fishhook' else 2.0;start=actual['t'];end=start+duration
  covered=use[-1]['t']>=end;fixed=[e for e in use if start<=e['t']<=end+1e-5]
  rec=use[len(clean)] if len(clean)<len(use) else None
  windowClean=covered and (rec is None or rec['t']>end)
  selected=[e for e in fixed if e['impact']==turn[0]['impact']]
  headings=[selected[0]['yaw']]
  for a,b in zip(selected,selected[1:]):headings.append(headings[-1]+(b['yaw']-a['yaw']+180)%360-180)
  tag=next(e['t'] for e in run['milestones'] if e['tag']=='turn-in')
  fromTag=[e for e in use if tag<=e['t']<=tag+duration+1e-5]; ent=next(e for e in rows if e['t']>=tag-1e-5)
  full=use[-1]['t']>=tag+duration
  noScenery=all(-12<=e['x']<=17 and 1<=e['z']<=91 for e in [ent]+fromTag)
  before=[e for e in fromTag if e['impact']==ent['impact']]
  out['predeclaredWindowFromTurnIn']={'seconds':duration,'startPhysicsTimeSec':tag,'coverageThroughEnd':full,'sampledFrames':len(fromTag),'lastSampleDtSec':fromTag[-1]['t']-tag,
   'allSampledFootprintsInKnownObstacleFreeFlatPatch':noScenery,'noRecordedImpact':all(e['impact']==ent['impact'] for e in fromTag),
   'maxAbsRoofRollDeg':max(abs(e['roll']) for e in fromTag),'maxAbsRollBeforeRecordedHitDeg':max(abs(e['roll']) for e in before),
   'minRoofUpY':min(e['upY'] for e in fromTag),'firstRecordedImpactDtSec':rec['t']-tag if rec else None,
   'boundsXZ':[[min(e[k] for e in fromTag),max(e[k] for e in fromTag)] for k in ('x','z')]}
  out['wholeRunClassification']='uninterrupted_or_untripped_rollover' if clearMap or iv is not None or len(clean)==len(use) else 'mixed_with_recorded_impact_outside_verified_flat_corridor'
  out['nominalManeuver']={'secondsAfterActualSteer':duration,'coverageThroughEnd':covered,'noRecordedImpactBeforeEnd':windowClean,
   'framesBeforeFirstHit':len(selected),'maxAbsRollBeforeHitDeg':max(abs(e['roll']) for e in selected),
   'yawExcursionBeforeHitDeg':max(headings)-min(headings),'firstHitAfterActualSteerSec':rec['t']-start if rec else None,
   'laterRecordedImpact':bool(rec and rec['t']>end)}

  out['boundsXZ']=[[min(e[k] for e in use),max(e[k] for e in use)] for k in ('x','z')];out['brokenChange']=max(e['broken'] for e in use)-turn[0]['broken']
  out['peakSample']={k:peak[k] for k in ('t','x','z','kmh','steer','gas','roll','twist','upY','loads','ground','guard','surf','impact','broken')}
  out['gate']={'actualSteer':max(abs(e['steer']) for e in turn)>.60,'turnEntered':out['yawExcursionDeg']>15,'noRoofInversion':out['minUpY']>0,'unobstructedEvidence':clearMap or iv is not None or len(clean)==len(use),'dry':out['surfaces']==['dry']}
 out['gate'].update(singleNavigation=run.get('navigationCount')==1,oneCar=out['oneCar'],zeroJS=not run['errors'],noGuard=out['maxGuardCount']==0,originalScale=out['fixedScale'])
 return out
if __name__=='__main__':
 root=Path(sys.argv[1]);res={d.name:summarize(d) for d in sorted(root.iterdir()) if (d/'run.json').exists()}
 if len(sys.argv)>2:Path(sys.argv[2]).write_text(json.dumps(res,ensure_ascii=False,indent=2)+'\n')
 else:print(json.dumps({k:{kk:vv for kk,vv in v.items() if kk not in ('assets','events')} for k,v in res.items()},indent=2))
