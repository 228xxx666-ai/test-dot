"""Reproducible, buildable S4 source archive. Allows only project inputs and
documentation/tests; never follows symlinks or includes environment credentials,
node_modules, nested Git metadata, browser profiles, or previously built ZIPs."""
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
root=Path(__file__).resolve().parents[1]
wanted={'.gitignore','README.md','package.json','package-lock.json','index.html','favicon.svg','wrangler.toml'}
folders={'src','docs','scripts','tests'}
allowed={'.js','.mjs','.py','.json','.md','.html','.svg','.png','.jpg','.jpeg','.webp','.css','.csv','.toml','.txt'}
paths=[]
for p in root.iterdir():
 if p.is_file() and p.name in wanted and not p.is_symlink(): paths.append(p)
 if p.name in folders:
  for f in p.rglob('*'):
   if f.is_file() and not f.is_symlink() and f.suffix.lower() in allowed and not any(x.startswith('.') or x=='__pycache__' for x in f.relative_to(root).parts):paths.append(f)
out=root/'release';out.mkdir(exist_ok=True)
target=out/'s4-source.zip';base='s4-proving-ground/'
with ZipFile(target,'w',compression=ZIP_DEFLATED,compresslevel=9) as z:
 for p in sorted(paths,key=lambda f:f.relative_to(root).as_posix()):
  name=base+p.relative_to(root).as_posix()
  entry=ZipInfo(name,(2020,1,1,0,0,0));entry.external_attr=(0o100755 if p.stat().st_mode & 0o111 else 0o100644)<<16
  z.writestr(entry,p.read_bytes(),compress_type=ZIP_DEFLATED,compresslevel=9)
digest=sha256(target.read_bytes()).hexdigest();(out/'s4-source.zip.sha256').write_text(f'{digest}  {target.name}\n')
with ZipFile(target) as z:
 assert z.testzip() is None
 assert all(not x.startswith('/') and '..' not in x.split('/') and 'node_modules' not in x.split('/') for x in z.namelist())
 assert {base+x for x in wanted}.issubset(z.namelist())
 print(target.name,digest,len(z.namelist()),'files',target.stat().st_size,'bytes')
