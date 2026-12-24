"""Recompute the release-contact report from untouched per-frame observations.
python3 tests/r7-browser-report.py ../evidence/browser docs
Input dirs contain frames.json and report.json (actual runtime script: r7-browser-contact.py).
"""
import argparse,csv,json,math,shutil
from pathlib import Path
from collections import Counter
p=argparse.ArgumentParser();p.add_argument('base',type=Path);p.add_argument('docs',type=Path);p.add_argument('--runs',nargs='*',default=['R6-desktop','R7-desktop','R6-portrait','R7-portrait','R7-desktop-quiet','R6-desktop-quiet']);a=p.parse_args()
def quant(v,p):
 if not v:return None
 l=sorted(v);n=(len(l)-1)*p;i=math.floor(n);return round(l[i]+(l[min(i+1,len(l)-1)]-l[i])*(n-i),3)
def stats(rs):
 if not rs:return {'n':0}
 out={'n':len(rs),'impulseFrames':sum(r['di']>0 for r in rs),'intercarImpulses':sum(r['di'] for r in rs)}
 for key in ('frameAfterMs','mainCpu','phys','physPerTick','model','draw','step','calls','tris','geo','tex','prog','buf','glTex','vao','glProg','observerMs','kmh','sleeping','heap'):
  v=[r[key] for r in rs if isinstance(r.get(key),(int,float))]
  if v:out[key]={'min':min(v),'p50':quant(v,.5),'p95':quant(v,.95),'max':max(v)}
 matched=[r for r in rs if r.get('frameAfterMs',0)>0]
 if matched:
  v=[r['frameAfterMs'] for r in matched];f=[1000/x for x in v];wall=sum(v)/1000
  out['meanTicksPerRenderedFrame']=round(sum(r['step'] for r in matched)/len(matched),3);out['physicsMsPerActualTick']=round(sum(r['phys'] for r in matched)/max(1,sum(r['step'] for r in matched)),3);out['wallSeconds']=round(wall,4);out['fps']={'mean':round(len(v)/wall,2),'p05':quant(f,.05),'p50':quant(f,.5),'p95':quant(f,.95)}
  out['simSecondsPerWallSecond']=round(sum(r['step']/120 for r in matched)/wall,4)
  out['framesAtLeast200ms']=sum(x>=199.9 for x in v)
  c=[r for r in matched if r.get('limited') is not None]
  if c:out['clockLimitedFrames']=sum(bool(r['limited']) for r in c);out['clockCountersAtBoundaries']=[[r.get('queued'),r.get('droppedTicks'),r.get('admissionLostS')] for r in (c[0],c[-1])]
 return out
def load(d):
 r=json.loads((d/'report.json').read_text());data=json.loads((d/'frames.json').read_text());rows=[dict(zip(data['fields'],a)) for a in data['rows']]
 for i,x in enumerate(rows):
  x['di']=x['imp']-rows[i-1]['imp'] if i else 0
  x['mainCpu']=x['phys']+x['model']+x['draw']
  if i+1<len(rows) and rows[i+1]['frame']==x['frame']+1:x['frameAfterMs']=rows[i+1]['wall']
  if x['step']:x['physPerTick']=x['phys']/x['step']
 indexed=[(i,x) for i,x in enumerate(rows) if x['phase'] in ['approach','held'] and x['di']>0]
 ids=[x for _,x in indexed];phases={k:[x for x in rows if x['phase']==k] for k in ['before','approach','held','release','reverse','post']}
 phases['impulse']=ids
 if ids:
  i,x=indexed[0];phases['first12']=rows[i:i+12];phases['heldAfter1s']=[u for u in phases['held'] if u['now']>x['now']+1000]
 else:phases['first12']=phases['heldAfter1s']=[]
 if len(phases['held'])>=20:
  phases['heldFirst20']=phases['held'][:20];phases['heldLast20']=phases['held'][-20:]
 events=[{k:v for k,v in x.items() if k in ('name','frame','now','sim','imp','fleet','geo','tex','prog','gl','guards','damage','rawThrottle','kmh','detail','clock')} for x in r.get('events',[])]
 return {'quickPair':r.get('quickPair',False),'holdTarget':r['args']['holdSimS'],'hostLoadStart':r.get('hostLoadStart'),'hostLoadEnd':r.get('hostLoadEnd'),'passed':r.get('passed'),'failure':r.get('failure'),'errors':r.get('errors'),'entry':r.get('entryPath'),'sha256':r.get('assetSha256'),'renderer':r.get('renderer'),'browser':r.get('browser'),'viewport':r['viewport'],'passChecks':r.get('passChecks',{}),'naturalSeparation':r.get('naturalSeparation'),'navigationCount':r.get('navigationCount'),'phases':{k:stats(rs) for k,rs in phases.items()},'events':events,'retainedSampleFrames':len(rows)}
runs={}
for n in a.runs:
 if not (a.base/n/'report.json').is_file():continue
 runs[n]=load(a.base/n)
if not runs:raise SystemExit('No completed input run found')
# The source package keeps an auditable copy; private host paths never enter the export.
a.docs.mkdir(exist_ok=True,parents=True)
bundles={n:json.loads((a.base/n/'frames.json').read_text()) for n in runs};cols=list(dict.fromkeys(k for b in bundles.values() for k in b['fields']))
with (a.docs/'R7-BROWSER-FRAMES.csv').open('w',newline='') as fp:
 wr=csv.DictWriter(fp,fieldnames=['run']+cols+['intercarDelta','frameFollowingMs']);wr.writeheader()
 for n,b in bundles.items():
  values=[dict(zip(b['fields'],r)) for r in b['rows']]
  for i,r in enumerate(values):
   d={k:(round(v,5) if isinstance(v,float) else v) for k,v in r.items()};d.update(run=n,intercarDelta=r['imp']-values[i-1]['imp'] if i else 0)
   if i+1<len(values) and values[i+1]['frame']==r['frame']+1:d['frameFollowingMs']=round(values[i+1]['wall'],5)
   wr.writerow(d)
for mode in ('desktop','portrait'):
 src=a.base/('R7-'+mode)/('contact-'+mode+'.jpg')
 if src.is_file():shutil.copyfile(src,a.docs/('R7-BROWSER-contact-'+mode+'.jpg'))

landscape=None;lp=a.base/'R7-landscape'/'ui.log'
if lp.is_file():
 for line in lp.read_text().splitlines():
  try:j=json.loads(line)
  except (ValueError,TypeError):continue
  if isinstance(j,dict) and j.get('profile')=='landscape':landscape=j
summary={'schema':'s4/r7/real-entry-comparison-v1','units':'ms per wall frame unless noted; real frame intervals from Chromium rAF. Physics includes whole fleet, not only contact or per 960Hz material step. CPU submit is not GPU duration. Observer writes no game state.','runs':runs,'landscapeTouchUI':landscape}
a.docs.mkdir(exist_ok=True,parents=True);(a.docs/'R7-BROWSER.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2)+'\n')
def fmt(x,d=1):return ('%.*f'%(d,x)).replace('.',',') if isinstance(x,(float,int)) else '—'
opts=[('before','До газа, 2 машины'),('first12','Первые 12 кадров от удара'),('impulse','Кадры с импульсом'),('heldAfter1s','Долгое толкание'),('post','После разъезда')]
lines=['# R7: столкновение двух машин в браузере','','**Что проверено.** Одна вкладка с неизменённым JS соответствующего релиза. Настоящие кнопки Start → Free flight → Spawn here и клавиши/сенсорные педали: создание второй машины на той же полосе, реальный удар и удержание газа восемь секунд симуляции. Момент удара отмечен *увеличением счётчика решателя межмашинных импульсов*, не вспышкой на экране и не контактом со стеной. Никаких записей в состояние игры, подмены скорости, частоты или спавна через тестовый API.','',
'**Как читать.** FPS = число интервалов / сумму неограниченных реальных интервалов rAF. В графах времени p50 — медиана, p95 — медленные 5% кадров. Физика — время вызовов всей физики парка на текущем кадре, «тик» — один водительский шаг 1/120 с (в нём несколько физических подшагов). «Модель» включает обновление сцены, камеры, UI и эффектов. «Подача» — JS/драйвер внутри render, но не полный GPU-таймер. Интервал кадра, охватывающий сделанную работу, берётся со следующего rAF; первый непрерывный отсчёт и пропуски не домысливаются. «Долгое толкание» — удержание после первой реальной секунды от удара; «с импульсом» — только кадры с положительной дельтой счётчика.','',
'**Среда.** Chromium headless, ANGLE/SwiftShader (программная графика), DPR=1, по умолчанию фиксированное качество. Портрет — эмуляция сенсорного ввода, не физический телефон. Статическая страница открыта локально через HTTP, как обычная сборка приложения. Снимки открытого инспектора используются только для чтения; его накладные расходы записаны отдельно. Общая машина делит CPU с другими процессами. Один связный заезд на каждую строку конфигурации, не статистический предел для устройств, и FPS здесь нельзя переносить на ПК/телефон пользователя. Траектории с реальными кнопками близки, но не побитно одинаковы.','']
lines+=['## Реальный экран: до газа и в кадрах с подтверждённым контактом','',
'CPU кадра — сумма физики, обновления модели/камеры/интерфейса и подачи WebGL сначала для *каждого* кадра, затем процентили. Удержано FPS = контакты / исходный FPS того же заезда. Это нормировка на собственное начало, не замена абсолютного FPS. Последние две строки, если имеются, — повтор в обратном порядке **B → A** с тем же WebGL 640×400, без других браузеров в этой серии, за 4,5 с симуляции толкания вместо 8.','',
'| Заезд | FPS до / контакт | Удержано | Main CPU при контакте p50 / p95, мс | Тиков на контактный кадр | Физика / реальный тик, мс | Сим. с / стен. с при контакте |',
'|---|---:|---:|---:|---:|---:|---:|']
for name,r in runs.items():
 p,q=r['phases']['before'],r['phases']['impulse']
 if 'fps' not in p or 'fps' not in q:continue
 lines.append('| '+' | '.join([name,fmt(p['fps']['mean'],2)+' / '+fmt(q['fps']['mean'],2),fmt(100*q['fps']['mean']/p['fps']['mean'])+'%',fmt(q['mainCpu']['p50'])+' / '+fmt(q['mainCpu']['p95']),fmt(q['meanTicksPerRenderedFrame'],2),fmt(q['physicsMsPerActualTick'],2),fmt(q['simSecondsPerWallSecond'],3)])+' |')
lines+=['']
for name,r in runs.items():
 ph=r['phases'];lines.extend(['## '+name+' · '+str(r['viewport'][0])+'×'+str(r['viewport'][1]),'','| Фаза | Кадры | FPS сред. | Кадр p50 / p95, мс | Физика p50 / p95, мс | Физика/тик p50, мс | Модель / подача p50, мс | Сим. с / стен. с | Кадры с импульсом |','|---|---:|---:|---:|---:|---:|---:|---:|---:|'])
 for k,label in opts:
  s=ph[k]
  if not s.get('n') or 'fps' not in s:continue
  ms=lambda fld:fmt(s[fld]['p50'])+' / '+fmt(s[fld]['p95'])
  lines.append('| '+' | '.join([label,str(s['n']),fmt(s['fps']['mean'],2),ms('frameAfterMs'),ms('phys'),fmt(s['physPerTick']['p50'],2),fmt(s['model']['p50'])+' / '+fmt(s['draw']['p50']),fmt(s['simSecondsPerWallSecond'],2),str(s['impulseFrames'])])+' |')
 ev={x['name']:x for x in r['events']};s1=ev.get('first positive inter-car impulse');h=ev.get('end held-forward window')
 if s1 and h:lines+=['','На первом зафиксированном ударе скорость активной машины '+fmt(s1['kmh'])+' км/ч; за последующие '+fmt(h['sim']-s1['sim'],2)+' с симуляции / '+fmt((h['now']-s1['now'])/1000,2)+' с часов браузера обменено ещё '+str(h['imp']-s1['imp'])+' импульсов. Это импульсы физических узлов, не число аварий.']
 a0=ev.get('before completed');b=ev.get('two-car post measured');rem=ev.get('damaged target removed')
 if a0 and h and b and rem:
  lines+=['','Геометрии Three / живые буферы WebGL / программы WebGL: до '+('/'.join(map(str,[a0['geo'],a0['gl'].get('Buffer'),a0['gl'].get('Program')])))+', после толкания '+('/'.join(map(str,[h['geo'],h['gl'].get('Buffer'),h['gl'].get('Program')])))+', после разъезда '+('/'.join(map(str,[b['geo'],b['gl'].get('Buffer'),b['gl'].get('Program')])))+', после удаления повреждённой мишени '+('/'.join(map(str,[rem['geo'],rem['gl'].get('Buffer'),rem['gl'].get('Program')])))+'. Геометрия карты, оказавшаяся в кадре только после движения, может догрузиться. Конечный короткий прогон не доказывает отсутствие всех утечек.']
 lines+=['','События интерфейса: '+', '.join(e['name'] for e in r['events'])+'.','']
 if name=='R6-desktop' and r['failure'] and 'last car removed / empty' in ev:
  lines+=['У исходного R6 завершены обе аварии и удаление обеих машин. Только финальный респавн первого маршрута не пройден: камера оказалась на пределе площадки, код испытания продолжал перемещать её вдоль стены (z=110,275 м, отметка оставалась недопустимой). Это тайм-аут манёвра испытателя после измерений, не сбой решателя. Маршрут повторной попытки теперь возвращается на свободную площадку.','']
 elif r['failure']:lines+=['Незавершённая часть прогона: '+str(r['failure']).replace('\n',' ')[:430].rstrip('.')+'.','']
 if name=='R6-portrait':lines+=['Важно: в начале портретного R6 на машине одновременно заканчивался предыдущий сценарий с пустым полигоном. Особенно шумны его доударные FPS. Сравнение этой строки с портретным R7 не изолирует быстродействие рендерера; абсолютный выигрыш на телефоне отсюда не выводится.','']
 mode=name.split('-')[-1]
 if name.startswith('R7-') and (a.docs/('R7-BROWSER-contact-'+mode+'.jpg')).exists():lines+=['[Кадр этого заезда в конце удержания газа](R7-BROWSER-contact-'+mode+'.jpg). Снимок делается после окна измерения, а не внутри него.','']

if landscape and landscape.get('passed'):
 lines+=['## Сенсорный экран в альбомной ориентации','','Штатный WebGL-вход **760×360**: тест средствами браузера проверил доступность и раздельное размещение контролов, движение пальцем в свободной камере, постройку второго авто, управление выбором и удалением машин, а затем создание новой после удаления последней. №'+str(landscape['firstCars'][0])+' и №'+str(landscape['firstCars'][1])+' → №'+str(landscape['recreated'])+'; отклонение от метки '+fmt(landscape['actualSpawnOffsetMetres'],2)+' м, ошибок страницы '+str(len(landscape['errors']))+'. Это проверка интерфейса, не дополнительное измерение FPS.','']
lines+=['## Повторить','','```sh','CHROMIUM=/path/to/chrome python3 tests/r7-browser-contact.py --dist /path/to/old/dist --out ../evidence/browser/R6-desktop --mode desktop','CHROMIUM=/path/to/chrome python3 tests/r7-browser-contact.py --dist dist --out ../evidence/browser/R7-desktop --mode desktop','CHROMIUM=/path/to/chrome python3 tests/r7-browser-contact.py --dist dist --out ../evidence/browser/R7-portrait --mode portrait --no-cycle','CHROMIUM=/path/to/chrome python3 tests/r7-browser-contact.py --dist dist --out ../evidence/browser/R7-desktop-quiet --mode desktop --hold 4.5 --quick-pair','CHROMIUM=/path/to/chrome python3 tests/r7-browser-contact.py --dist /path/to/old/dist --out ../evidence/browser/R6-desktop-quiet --mode desktop --hold 4.5 --quick-pair','python3 tests/r7-browser-report.py ../evidence/browser docs','```','','[CSV: все измеренные кадры](R7-BROWSER-FRAMES.csv) · [JSON: хэши сборок, каждый этап, p05/p50/p95 FPS, геометрии, GPU-объекты, куча, длительности физических шагов и кадра](R7-BROWSER.json). Каждый запуск при повторении сохраняет также несокращённые кадры (frames.json), события и итоговый report.json.']
(a.docs/'R7-BROWSER.md').write_text('\n'.join(lines)+'\n')
