"""Re-create vendor/runtime.zip from pinned, published upstream distributions.

Optional: --cache DIR containing pdfjs-dist.tgz, zxing-wasm.tgz. No npm install,
no build scripts from external packages, all distributable members allowlisted.
"""
from pathlib import Path
import argparse,urllib.request,tarfile,io,hashlib,base64,zipfile,sys
P=Path(__file__).resolve().parents[1]; V=P/'vendor'; V.mkdir(exist_ok=True)
args=argparse.ArgumentParser();args.add_argument('--cache',type=Path); cache=args.parse_args().cache
PINS={
'pdfjs-dist':('5.6.205','tlUj+2IDa7G1SbvBNN74UHRLJybZDWYom+k6p5KIZl7huBvsA4APi6mKL+zCxd3tLjN5hOOEE9Tv7VdzO88pfg=='),
'zxing-wasm':('3.1.9','JcAPYEebzxAg739eg3d3x9CQEFFDL/kjeFExjAT976w2ULqdOz5spxSZhi+QC/Ge8vF6Q8jGHhNsjGtoNSeu/Q==')}
data={}
def archive(name):
  ver,digest=PINS[name]; file=cache/(name+'.tgz') if cache else None
  if file and file.is_file(): blob=file.read_bytes()
  else:
    req=urllib.request.Request(f'https://registry.npmjs.org/{name}/-/{name}-{ver}.tgz',headers={'User-Agent':'Tirazh-Sverka-rebuild/0.1'})
    with urllib.request.urlopen(req,timeout=90) as r:blob=r.read()
  if base64.b64encode(hashlib.sha512(blob).digest()).decode()!=digest:raise SystemExit(f'Integrity mismatch: {name}')
  return tarfile.open(fileobj=io.BytesIO(blob),mode='r:gz')
with archive('pdfjs-dist') as t:
  for m in t:
    k=m.name.removeprefix('package/')
    if not m.isfile():continue
    dest=({'build/pdf.min.mjs':'pdf.min.mjs','build/pdf.worker.min.mjs':'pdf.worker.min.mjs'}).get(k)
    if k.startswith('cmaps/') and k.endswith('.bcmap'):dest=k
    if k.startswith('standard_fonts/') and not 'LICENSE' in k:dest=k
    if k.startswith('wasm/') and k.endswith(('.wasm','.js')):dest=k
    if dest: data[dest]=t.extractfile(m).read()
    if 'LICENSE' in k and k.split('/')[0] in ('LICENSE','wasm','cmaps','standard_fonts'):
      target=V/'licenses'/('pdfjs-'+k.replace('/','-')+'.txt');target.parent.mkdir(exist_ok=True);target.write_bytes(t.extractfile(m).read())
with archive('zxing-wasm') as t:
  for member,dest in [('dist/iife/reader/index.js','zxing-reader.js'),('dist/reader/zxing_reader.wasm','zxing-reader.wasm')]:
    data[dest]=t.extractfile('package/'+member).read()
  (V/'licenses'/'zxing-wasm-MIT.txt').write_bytes(t.extractfile('package/LICENSE').read())
with zipfile.ZipFile(V/'runtime.zip','w',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
  for name,blob in sorted(data.items()):
    info=zipfile.ZipInfo(name,(1980,1,1,0,0,0));info.create_system=3;info.compress_type=zipfile.ZIP_DEFLATED;info.external_attr=0o644<<16
    z.writestr(info,blob,compresslevel=9)
print('Upstream integrity OK;',len(data),'members;', (V/'runtime.zip').stat().st_size, 'bytes')
