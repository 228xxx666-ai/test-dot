"""Package original QA frames/read-only traces from two completed, immutable builds.

Usage: python3 tests/r9-entry-artifacts.py /tmp/r9/entry docs/r9-entry
Requires R8- and R9-{camera-PC,camera-touch,wheel-PC,wheel-touch} produced by
r9-entry.py (case wall, wall, fishhook and turn respectively). Nothing uploads.
"""
from pathlib import Path
import argparse,hashlib,importlib.util,json,shutil
report=Path(__file__).with_name('r9-entry-report.py')
s=importlib.util.spec_from_file_location('r9entryreport',report)
metrics=importlib.util.module_from_spec(s);s.loader.exec_module(metrics)
ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('root',type=Path);ap.add_argument('out',type=Path)
ap.add_argument('--supplemental-cockpit-touch',type=Path,help='Separately attributed r9-driver-entry.py JSON; if supplied, do not claim independent dial/wall telemetry for touch R9.')
ap.add_argument('--label-only-dist',type=Path,help='Optional release tree whose sole post-physics difference is the welcome/pause revision label.')
args=ap.parse_args();root,out=args.root,args.out;out.mkdir(parents=True,exist_ok=True)
data={};raw={};photos={};signatures={}
for rev in ('R8','R9'):
 for name in ('camera-PC','camera-touch','wheel-PC','wheel-touch'):
  label=f'{rev}-{name}';p=root/label
  if label=='R9-camera-touch' and args.supplemental_cockpit_touch:continue
  run=json.loads((p/'run.json').read_text())
  assert run.get('completed'),f'{label} not completed'
  expected=('desktop' if name.endswith('PC') else 'touch','wall' if name.startswith('camera') else 'fishhook' if name.endswith('PC') else 'turn')
  assert (run['mode'],run['case'])==expected
  assert run['spec']=={'drive':'fwd','engine':'touring','tyres':'road','color':'lagoon'}
  sig=tuple(sorted(run['assets'].items()))
  if rev in signatures:assert sig==signatures[rev],f'mixed {rev} bytes'
  signatures[rev]=sig
  if name=='camera-PC':
   for which in ('park','impact'):
    filename=f'{rev.lower()}-{which}.jpg';shutil.copyfile(p/f'{which}-frame.jpg',out/filename)
    photos[filename]=dict(sha256=hashlib.sha256((out/filename).read_bytes()).hexdigest(),**run['framePhotos'][which])
  raw[label]=dict(run=run,rows=json.loads((p/'trace.json').read_text()))
  summary=metrics.summarize(p)
  data[label]={k:v for k,v in summary.items() if k not in ('pointerLog','assets','renderer','physicalPhone')}
assert signatures['R8']!=signatures['R9'],'same build on both sides'
summaryFile={'schema':1,'physicalPhone':False,'measurement':'Sampled real rendered frames; no synthetic vehicle state. Frame interval varies.','assets':{k:dict(v) for k,v in signatures.items()},'photos':photos,'runs':data}
if args.supplemental_cockpit_touch:
 extra=json.loads(args.supplemental_cockpit_touch.read_text())
 js=next(v for k,v in signatures['R9'] if k.endswith('.js'));css=next(v for k,v in signatures['R9'] if k.endswith('.css'))
 assert js in extra['sha256'].values() and css in extra['sha256'].values()
 assert extra['touchEmulation'] and not extra['errors'] and extra['numericalGuards']==0 and extra['lastCamera']=='cockpit'
 assert extra['swipeUpPitchRad']>.06 and extra['peakKmh']>35 and extra['peakCrushCm']>3 and extra['peakTravelCm']>1
 assert extra['lastTravelCm']<extra['peakTravelCm']*.2
 summaryFile['supplementalCockpitTouch']={'source':'r9-driver-entry.py; separate cockpit QA; not a measurement of the independent rendered dial angle.', **extra}
if args.label_only_dist:
 tested=dict(signatures['R9']);d=args.label_only_dist
 release={str(p.relative_to(d)):hashlib.sha256(p.read_bytes()).hexdigest() for p in d.rglob('*') if p.is_file()}
 assert set(release)==set(tested)
 assert all(release[k]==v for k,v in tested.items() if k!='index.html')
 html=(d/'index.html').read_bytes()
 if release['index.html']!=tested['index.html']:
  marker=b'SANDBOX / R9'
  assert html.count(marker)==2 and hashlib.sha256(html.replace(marker,b'SANDBOX / R6')).hexdigest()==tested['index.html']
 summaryFile['releaseLabelCheck']={'releaseHtmlSHA256':release['index.html'],'theDrivenHtmlSHA256':tested['index.html'],'unchangedNonHtmlFiles':len(release)-1,'exactDiff':'Only two visible revision numerals R6 -> R9 in welcome and pause; no JS/CSS or other changes.' if release['index.html']!=tested['index.html'] else 'byte-identical'}
(out/'measurements.json').write_text(json.dumps(summaryFile,ensure_ascii=False,indent=2)+'\n')
for rev in ('R8','R9'):
 blob=json.dumps({k:v for k,v in raw.items() if k.startswith(rev+'-')},ensure_ascii=False,separators=(',',':'),allow_nan=False).encode()
 (out/f'{rev.lower()}-traces.json').write_bytes(blob+b'\n')
for k,v in data.items():print(k,', '.join(k for k,ok in v['gate'].items() if not ok) or 'all gates passed',flush=True)
failed={label:[k for k,v in run['gate'].items() if not v] for label,run in data.items() if label.startswith('R9-')}
for label,errors in failed.items():
 if not errors:continue
 if label=='R9-wheel-PC' and errors==['unobstructedEvidence']:
  window=data[label]['predeclaredWindowFromTurnIn']
  if window['coverageThroughEnd'] and window['allSampledFootprintsInKnownObstacleFreeFlatPatch'] and window['noRecordedImpact'] and window['minRoofUpY']>0 and window['firstRecordedImpactDtSec']>window['seconds']:
   print('MIXED: later keyboard frames reached the far wall; original full-run gate remains FAIL. Only the complete predeclared flat 2.8 s from turn-in is accepted for the turn comparison; see full trace.');continue
 raise SystemExit('Final player-entry acceptance has failing gates: '+str(failed))
