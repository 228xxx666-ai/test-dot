"""Build the single, self-contained product from vendored bytes (stdlib only, offline)."""
from pathlib import Path
import base64,gzip,json,zipfile,io
P=Path(__file__).resolve().parents[1]
def safe_json(x):
    return json.dumps(x,ensure_ascii=False,separators=(',',':')).replace('<','\\u003c').replace('>','\\u003e').replace('&','\\u0026')
def b64(x):return base64.b64encode(x).decode()
def gz(data):
    out=io.BytesIO()
    with gzip.GzipFile(filename='',mode='wb',fileobj=out,compresslevel=9,mtime=0) as g:g.write(data)
    return out.getvalue()
with zipfile.ZipFile(P/'vendor'/'runtime.zip') as z:
    assets={k:b64(gz(z.read(k))) for k in sorted(z.namelist())}
demo={k:b64((P/'demo'/k).read_bytes()) for k in ('manifest.csv','lineika.pdf','len.png')}
notices=(P/'vendor'/'NOTICE.txt').read_text(encoding='utf-8')+'\n'+'\n'.join('=== '+f.name+' ===\n'+f.read_text(encoding='utf-8')+'\n' for f in sorted((P/'vendor'/'licenses').glob('*.txt')))
s=(P/'src'/'shell.html').read_text(encoding='utf-8')
for key,val in {'CSS':(P/'src'/'style.css').read_text(encoding='utf-8'),'CORE':(P/'src'/'core.js').read_text(encoding='utf-8'),'APP':(P/'src'/'app.js').read_text(encoding='utf-8'),'ASSETS':safe_json(assets),'DEMO':safe_json(demo),'LICENSE':safe_json(notices)}.items():
    assert s.count('/*__'+key+'__*/')==1
    s=s.replace('/*__'+key+'__*/',val)
(P/'index.html').write_bytes(s.encode('utf-8'))
print('index.html:',len(s.encode('utf-8')),'bytes (offline; no runtime installation).')
