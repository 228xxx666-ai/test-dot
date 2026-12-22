"""Rebuild the portable HTML. Python standard library only."""
import json
from pathlib import Path
src=Path(__file__).resolve().parent
base=src.parent
demo={k:{p.relative_to(base/'demo'/k).as_posix():p.read_text(encoding='utf-8') for p in sorted((base/'demo'/k).rglob('*')) if p.is_file()} for k in ('help','after')}
def inject(form, marker, text):
    hole='/* INSERT_'+marker+' */'
    assert form.count(hole)==1, marker
    return form.replace(hole,text)
page=(src/'template.html').read_text(encoding='utf-8')
for slot,name in [('CSS','style.css'),('CORE','core.js'),('UI','ui.js')]:
    page=inject(page,slot,(src/name).read_text(encoding='utf-8').replace('</script','<\\/script'))
page=inject(page,'DEMO','const RELEASE_DEMO = '+json.dumps(demo,ensure_ascii=False,separators=(',',':')).replace('<','\\u003c')+';')
(base/'index.html').write_bytes(page.encode('utf-8'))
