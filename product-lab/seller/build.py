"""Build the portable HTML. Python 3 standard library only; not needed by users."""
from pathlib import Path
import sys
ROOT = Path(__file__).resolve().parent
result = (ROOT / 'src/layout.html').read_text(encoding='utf-8')
for slot, name in [('CORE','core'), ('XLSX','xlsx'), ('DEMO','demo'), ('UI','ui')]:
    key = '/*__'+slot+'__*/'
    if result.count(key) != 1:
        raise ValueError('Missing or repeated source slot: '+slot)
    text = (ROOT / ('src/'+name+'.js')).read_text(encoding='utf-8')
    if '</script' in text.lower():
        raise ValueError('Unexpected script element boundary in '+name)
    result = result.replace(key, text)
path = ROOT / 'index.html'
if '--check' in sys.argv:
    if path.read_bytes() != result.encode('utf-8'):
        raise SystemExit('index.html отличается от исходников; выполните python build.py')
    print('OK: index.html совпадает с исходниками')
else:
    path.write_bytes(result.encode('utf-8'))
    print('Готово: index.html ('+str(path.stat().st_size)+' байт)')

