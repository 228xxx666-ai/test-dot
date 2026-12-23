"""Archive only public deployable output, reproducibly. Rebuild first with npm run build."""
import hashlib, re, zipfile
from pathlib import Path
from html.parser import HTMLParser
base=Path(__file__).resolve().parents[1]
dist=base/'dist'
files={p.relative_to(dist).as_posix():p for p in dist.rglob('*') if p.is_file()}
assets={p for p in files if re.fullmatch(r'assets/s4-(?:[0-9A-Z]{8}|[a-f0-9]{20})\.(css|js)',p)}
assert len(assets)==2 and {p.split('.')[-1] for p in assets}=={'js','css'},assets
assert set(files)==assets|{'index.html','favicon.svg','_headers','THREE-LICENSE.txt'},set(files)
assert all('/'+f in files['index.html'].read_text() for f in assets)
assert 'Permission is hereby granted' in files['THREE-LICENSE.txt'].read_text()
folder=base/'release'
folder.mkdir(exist_ok=True)
target=folder/'s4-static.zip'
with zipfile.ZipFile(target,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=9) as z:
 for name in sorted(files):
  item=zipfile.ZipInfo(name,date_time=(2020,1,1,0,0,0));item.external_attr=0o100644<<16
  z.writestr(item,files[name].read_bytes(),compress_type=zipfile.ZIP_DEFLATED,compresslevel=9)
sha=lambda b:hashlib.sha256(b).hexdigest()
manifest='\n'.join(sha(files[k].read_bytes())+'  '+k for k in sorted(files))+'\n'
(folder/'assets.sha256').write_text(manifest)
(folder/'s4-static.zip.sha256').write_text(sha(target.read_bytes())+'  '+target.name+'\n')
with zipfile.ZipFile(target) as z:
 assert z.namelist()==sorted(files)
 for name in z.namelist():assert z.read(name)==files[name].read_bytes()
print(target.name,sha(target.read_bytes()),str(target.stat().st_size)+' bytes')
