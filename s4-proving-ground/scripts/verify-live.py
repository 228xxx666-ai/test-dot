"""Verify the five publicly served files against this release ZIP, read-only.
Usage: python3 scripts/verify-live.py [--url https://the-worker.example/]
The sixth archive entry, _headers, is configuration rather than a served file.
"""
import argparse, concurrent.futures, hashlib, subprocess, zipfile
from pathlib import Path
p=argparse.ArgumentParser(description=__doc__);p.add_argument('--url',default='https://s4-proving-ground.leonid-farm.workers.dev/');args=p.parse_args()
u=args.url.rstrip('/')+'/'
if not u.startswith('https://'):p.error('An HTTPS deployment URL is required')
zpath=Path(__file__).resolve().parents[1]/'release'/'s4-static.zip'
with zipfile.ZipFile(zpath) as z:
 files={name:z.read(name) for name in z.namelist() if name!='_headers'}
def check(item):
 name,want=item;src=u+('' if name=='index.html' else name)
 got=subprocess.check_output(['curl','--fail','--silent','--show-error','--location','--compressed','--retry','2','--max-time','35',src])
 if got!=want:raise SystemExit('Mismatch: '+src+' expected '+hashlib.sha256(want).hexdigest()+', got '+hashlib.sha256(got).hexdigest())
 return name+' '+hashlib.sha256(got).hexdigest()
with concurrent.futures.ThreadPoolExecutor(max_workers=4) as exec:
 for result in exec.map(check,files.items()):print(result,flush=True)
print('Exact match:',len(files),'files served from',u)
