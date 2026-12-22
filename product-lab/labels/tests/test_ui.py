"""Black-box, offline browser tests: use ONLY the shipped HTML, file pickers/buttons
and downloads; no calling application modules or fetching any outside resources.
Run: python tests/test_ui.py [--browser PATH] [--shots DIR].
"""
from __future__ import annotations
from pathlib import Path
import argparse, csv, hashlib, io, json, os, shutil, tempfile, time
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
A,B,C,Z='9520000000011','9520000000028','9520000000035','0123450000052'
HDR=['файл','страница','артикул','ean13','вариант']
def csvbytes(rows,sep=';',header=HDR,bom=True):
 b=io.StringIO();w=csv.writer(b,delimiter=sep,lineterminator='\r\n');w.writerows([header,*rows]);return (('\ufeff' if bom else '')+b.getvalue()).encode()
def run():
 ap=argparse.ArgumentParser();ap.add_argument('--browser',default=os.getenv('BROWSER_BIN'));ap.add_argument('--shots',type=Path);args=ap.parse_args()
 if args.shots:args.shots.mkdir(exist_ok=True,parents=True)
 checks=[];network=[];pageerrors=[];violations=[]
 def passed(n):checks.append(n);print('PASS',n,flush=True)
 with tempfile.TemporaryDirectory() as td,sync_playwright() as pw:
  # Clean directory: literally only the standalone artifact, for all tests.
  target=Path(td)/'Тираж сверка.html';shutil.copyfile(ROOT/'index.html',target)
  kw=dict(headless=True)
  if args.browser:kw['executable_path']=args.browser
  b=pw.chromium.launch(**kw);ctx=b.new_context(viewport={'width':1200,'height':1000},locale='ru-RU',accept_downloads=True,offline=True)
  ctx.on('request',lambda r:network.append(r.url) if r.url.startswith(('http://','https://','wss://','ws://')) else None)
  page=ctx.new_page();page.on('pageerror',lambda e:pageerrors.append(str(e)))
  page.on('console',lambda msg:violations.append(msg.text) if 'violates the following Content Security Policy' in msg.text else None)
  page.goto(target.as_uri()); get=page.locator
  if args.shots:page.screenshot(path=str(args.shots/'01-input.png'),full_page=True)
  expect(get('#report')).not_to_be_visible();passed('чистая автономная копия: до сверки нет результата')
  def done():expect(get('#runBtn')).to_be_enabled(timeout=45000)
  def states():return [r.get_attribute('data-status') for r in get('#results tr').all()]
  def summary():return [get('#'+x).inner_text() for x in ('nOk','nWrong','nReview')]
  def detail(i=0):
   get('#results button').nth(i).click();txt=get('#dData').inner_text();get('#closeDialog').click();return txt
  def choose(data,files):
   get('#clearBtn').click();get('#manifestInput').set_input_files({'name':'test.csv','mimeType':'text/csv','buffer':data})
   if files:get('#proofInput').set_input_files(files)
   get('#runBtn').click();done()
  def file(name,alias=None):
   path=ROOT/'tests'/'fixtures'/name
   return {'name':alias or name,'mimeType':('application/pdf' if name.endswith('.pdf') else 'image/jpeg' if name.endswith('.jpg') else 'image/png'),'buffer':path.read_bytes()}
  def download():
   with page.expect_download() as e:get('#exportBtn').click()
   dest=Path(td)/'out.csv';e.value.save_as(dest);raw=dest.read_bytes();assert raw.startswith(b'\xef\xbb\xbf');return list(csv.DictReader(io.StringIO(raw.decode('utf-8-sig')),delimiter=';'))
  get('#demoBtn').click();done();assert states()==['mismatch','mismatch','match'],states();assert summary()==['1','2','0'];assert 'Взаимная подмена' in detail(0)
  passed('демо действительно декодирует 2 страницы PDF и PNG; встречная подмена 2↔1')
  get('#issuesOnly').check();expect(get('#results tr:visible')).to_have_count(2);out=download();assert len(out)==3 and out[0]['прочитан']==B
  assert out[0]['sha256_макета']==hashlib.sha256((ROOT/'demo/lineika.pdf').read_bytes()).hexdigest();assert out[0]['режим']=='демо'
  passed('фильтр не урезает CSV; UTF-8 BOM, реальный SHA-256 исходника, деморежим')
  page.emulate_media(media='print');expect(get('#results tr:visible')).to_have_count(3);page.emulate_media(media='screen');get('#issuesOnly').uncheck()
  passed('при печати включаются строки, скрытые экранным фильтром')
  if args.shots:get('#report').screenshot(path=str(args.shots/'02-protocol.png'))
  # Explicitly upload the public demo files rather than using the demo callback.
  data=(ROOT/'demo'/'manifest.csv').read_bytes();choose(data,[str(ROOT/'demo/lineika.pdf'),str(ROOT/'demo/len.png')]);assert states()==['mismatch','mismatch','match']
  out=download();assert out[-1]['режим']=='рабочая сверка';passed('пользовательский путь: импорт внешнего CSV, многостраничного PDF и PNG')
  choose(csvbytes([['blind-text.pdf',1,'SV-MINT',A,'Мята']]),[file('blind-text.pdf')]);assert states()==['mismatch'] and download()[0]['прочитан']==B
  passed('верная печатная подпись при чужих полосах не даёт ложного совпадения')
  choose(csvbytes([['zero.pdf',1,'ZERO',Z,'Тест']]),[file('zero.pdf')]);assert states()==['match'],detail();out=download();assert out[0]['прочитан']==out[0]['ожидался_ean13']==Z
  passed('ведущий ноль EAN-13/эквивалентного UPC-A сохраняется в исходном CSV и отчёте')
  for fn in ('rotated.jpg','rotated180.png','rotated270.png'):
   choose(csvbytes([[fn,1,'ROT',C,'Вариант']]),[file(fn)]);assert states()==['match'],(fn,states(),detail())
  passed('повороты на 90°, 180°, 270° в JPEG/PNG')
  choose(csvbytes([['blank.pdf',1,'BLANK',C,'Чистая этикетка']]),[file('blank.pdf')]);assert states()==['unreadable'],(states(),detail())
  passed('этикетка без штрихкода выдаёт «Не прочитан», а не совпадение')
  for fn in ('two.pdf','same-two.pdf'):
   choose(csvbytes([[fn,1,'TWO',A,'Два']]),[file(fn)]);assert states()==['multiple'],(fn,states(),detail())
  passed('два разных и два одинаковых символа на тестовых страницах требуют ручного разбора')
  choose(csvbytes([['lineika.pdf',3,'P3',C,'Третья'],['absent.png',1,'LOST',B,'Нет']]),[str(ROOT/'demo/lineika.pdf'),str(ROOT/'demo/len.png')]);assert states()==['missingpage','missing','unmapped','unmapped','unmapped'],states()
  passed('нет файла, нет страницы и все три страницы без задания остаются в отчёте')
  choose(csvbytes([['corrupt.pdf',1,'BAD',A,'Повреждён'],['locked.pdf',1,'LOCK',B,'Закрыт'],['flax.pdf',1,'OK',C,'Контроль']]),[file('corrupt.pdf'),file('locked.pdf'),file('flax.pdf')]);assert states()==['docerror','docerror','match'],(states(),get('#message').text_content());assert 'паролем' in detail(1)
  passed('повреждённый и защищённый PDF не прерывают контроль остальных; пароль не запрашивается')
  tricky='@артикул; «тест»';choose(csvbytes([['=образец.png',1,tricky,C,'=SUM(1;1)']]),[{'name':'=образец.png','mimeType':'image/png','buffer':(ROOT/'demo/len.png').read_bytes()}]);assert states()==['match']
  out=download()[0];assert out['артикул']=="'"+tricky and out['вариант'].startswith("'=") and out['файл'].startswith("'=")
  passed('кавычки и разделитель в полях; формулы в пользовательских данных нейтрализованы при экспорте')
  # XLS copy/paste path. Headers in English and nonstandard order, no page/name.
  get('#clearBtn').click();get('#pasteBox summary').click();get('#manifestText').fill('ean13\tsku\tfilename\r\n'+C+'\tFLAX\tLEN.PNG');get('#proofInput').set_input_files(str(ROOT/'demo/len.png'));get('#runBtn').click();done();assert states()==['match']
  passed('вставка TSV из Excel, английские алиасы, регистр имени файла, необязательная страница')
  get('#manifestText').fill('файл;артикул;ean13\nlen.png;FLAX;'+C[:-1]+'6');expect(get('#report')).not_to_be_visible()
  get('#runBtn').click();done();assert 'контрольная цифра' in get('#message').inner_text()
  passed('изменение входа сбрасывает предыдущий протокол; неверная контрольная цифра блокирует запуск')
  bads=[(csvbytes([['flax.pdf',1,'S',C,''],['FLAX.pdf',1,'S',C,'']]),'уже назначены'),
        (csvbytes([['flax.pdf',1,'S',C,''],['other.pdf',1,'DIFF',C,'']]),'разным артикулам'),
        (csvbytes([['flax.pdf',1,'S',C,''],['other.pdf',1,'S',B,'']]),'разными EAN'),
        (csvbytes([['bad.png',2,'S',C,'']]),'только страница 1'),
        (csvbytes([['flax.pdf',0,'S',C,'']]),'целым числом'),
        (csvbytes([['flax.pdf',1,'S','1.23E+12','']]),'13 цифр'),
        ('файл;артикул;ean13\n"без закрытия'.encode(),'кавычках'),
        (b'file,sku\na.pdf,x','обязательных столбцов')]
  for data,part in bads:
   choose(data,[file('flax.pdf')]);assert part in get('#message').inner_text(),(part,get('#message').inner_text());expect(get('#report')).not_to_be_visible()
  passed('8 ошибочных входов: повтор адреса/код↔SKU, неверная страница, научная нотация, кавычки, заголовок')
  get('#manifestInput').set_input_files({'name':'1251.csv','mimeType':'text/csv','buffer':'файл;артикул;ean13'.encode('cp1251')});expect(get('#message')).to_contain_text('не в UTF‑8');expect(get('#report')).not_to_be_visible()
  passed('неправильная кодировка не читается молча')
  choose(csvbytes([['flax.pdf',1,'S',C,'']]),[file('flax.pdf'),file('flax.pdf','FLAX.pdf')]);assert 'Совпали имена' in get('#message').inner_text()
  passed('неоднозначные имена выбранных файлов останавливают сверку')
  choose(csvbytes([['wrong.png',1,'S',C,'']]),[{'name':'wrong.png','mimeType':'image/png','buffer':b'not png'}]);assert states()==['docerror']
  passed('повреждённый PNG не проходит сверку')
  # Oversized PNG dimensions should be rejected before decompressing pixels.
  x=bytearray((ROOT/'demo'/'len.png').read_bytes());x[16:20]=(100000).to_bytes(4,'big')
  choose(csvbytes([['huge.png',1,'S',C,'']]),[{'name':'huge.png','mimeType':'image/png','buffer':bytes(x)}]);assert states()==['docerror'] and '40 Мп' in detail()
  passed('защита от чрезмерного размера растра до его декодирования')
  choose(csvbytes([['ean8.pdf',1,'SHORT',A,'не EAN13'],['qr-only.pdf',1,'QR',B,'не EAN13']]),[file('ean8.pdf'),file('qr-only.pdf')]);assert states()==['unsupported','unreadable'],(states(),detail(0))
  passed('EAN-8 опознан как другая символика, QR без EAN не проходит')
  start=time.monotonic();choose((ROOT/'tests/fixtures/series32.csv').read_bytes(),[file('series32.pdf')]);elapsed=time.monotonic()-start
  assert summary()==['28','4','0'],(summary(),states());out=download();assert [int(r['страница']) for r in out if r['статус']=='Чужой код']==[4,8,16,20]
  passed(f'серия 32 векторных страниц, 4 заранее известных подмены, 28 верных, 0 ложных совпадений; {elapsed:.2f} с с импортом и UI')
  get('#runBtn').click();get('#clearBtn').click();expect(get('#report')).not_to_be_visible();expect(get('#runBtn')).to_be_enabled()
  get('#demoBtn').click();done();assert summary()==['1','2','0'];passed('остановленная сверка не перезаписывает протокол нового запуска')
  page.set_viewport_size({'width':390,'height':844});get('#demoBtn').click();done()
  dims=page.evaluate('({view:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth})');assert dims['scroll']<=dims['view'],dims
  get('#results button').first.click();expect(get('#dImage')).to_be_visible();assert get('#dImage').get_attribute('src').startswith('data:image/jpeg');page.keyboard.press('Escape');expect(get('#detail')).not_to_be_visible()
  if args.shots:get('#report').screenshot(path=str(args.shots/'03-mobile-report.png'))
  passed('узкий экран 390 px без горизонтального скролла; разбор, миниатюра и Escape работают')
  assert not network,network;assert not pageerrors,pageerrors;assert not violations,violations
  passed('0 HTTP(S)/WS запросов, необработанных ошибок страницы и нарушений CSP')
  print(f'OK: {len(checks)} grouped checks | {b.version} | file://, network disabled.')
  b.close()
if __name__=='__main__':run()
