"""Black-box E2E: launches an offline Chromium context and opens a lone local HTML.
Requires the Playwright Python package and Chromium. Set CHROMIUM to a known
executable, or use the browser downloaded by Playwright. No live accounts.
"""
import csv
import io
import os
from pathlib import Path
import shutil
import tempfile
import time
from zipfile import ZipFile, ZIP_DEFLATED
from playwright.sync_api import sync_playwright, expect

ROOT=Path(__file__).resolve().parents[1]
F=ROOT/'fixtures'
def read_csv(data):
    return list(csv.DictReader(io.StringIO(data.decode('utf-8-sig')),delimiter=';'))
def main():
    count=0
    def good(title):
        nonlocal count
        count+=1
        print('  ✓ '+title)
    with tempfile.TemporaryDirectory() as scratch, sync_playwright() as pw:
        tmp=Path(scratch)
        lone=tmp/'standalone'/'start.html';lone.parent.mkdir();shutil.copyfile(ROOT/'index.html',lone)
        args={}
        if os.environ.get('CHROMIUM'):
            args['executable_path']=str(Path(os.environ['CHROMIUM']).resolve())
        br=pw.chromium.launch(headless=True,**args)
        ctx=br.new_context(offline=True,accept_downloads=True,viewport={'width':1170,'height':860},locale='ru-RU')
        requests=[];errors=[]
        pg=ctx.new_page()
        pg.on('request',lambda r:requests.append(r.url) if r.url.startswith(('http://','https://')) else None)
        pg.on('pageerror',lambda e: errors.append(str(e)))
        pg.on('dialog',lambda dialog:dialog.accept())
        q=lambda s:pg.locator(s)
        def fresh():
            pg.goto(lone.as_uri())
            q('#own').click()
        def upload(market,bank='bank-filtered.csv'):
            q('#fileL').set_input_files(F/market)
            expect(q('#infoL')).to_contain_text('строк данных:')
            q('#fileB').set_input_files(F/bank)
            expect(q('#infoB')).to_contain_text('документов:' if bank.endswith('.txt') else 'строк данных:')
        def compare():
            q('#scope').check();q('#run').click()
        def expected_demo():
            expect(q('#nCheck')).to_have_text('4')
            expect(q('#nMatched')).to_have_text('1')
            expect(q('#sumMatched')).to_have_text('1\u202f250,10 ₽')
        def paste(side,value):
            box=q('#pasteBox'+side)
            if not box.evaluate('(e)=>e.open'):box.locator('summary').click()
            q('#paste'+side).fill(value)
        def reopen():
            if not q('#editor').evaluate('(e)=>e.open'):q('#editor > summary').click()
        pg.goto(lone.as_uri());t=time.perf_counter();q('#demo').click();expected_demo();demo_ms=round((time.perf_counter()-t)*1000)
        expect(q('#bodyRows tr')).to_have_count(4);expect(q('#editor')).to_be_hidden()
        good('Двойной щелчок (file://) и демо одним действием; дерево содержит только один HTML')
        tr=q('tr[data-status=reportOnly]');tr.locator('summary').click()
        expect(tr).to_contain_text('№ 903');expect(tr).to_contain_text('не совпадение');expect(tr).to_contain_text('не означает недоплату')
        q('#showAll').click();expect(q('#bodyRows tr')).to_have_count(5)
        with pg.expect_download() as dl:q('#download').click()
        dest=tmp/'audit.csv';dl.value.save_as(dest);arr=read_csv(dest.read_bytes())
        assert len(arr)==5;assert next(row for row in arr if row['Номер поручения']=='702')['Банк минус реестр, руб.']=='-0,01'
        dup=next(row for row in arr if row['Номер поручения']=='704');assert not dup['Банк, руб.'] and '/' in dup['Строки банка / секции 1С']
        good('Подсказка не смешивает одинаковые суммы; CSV действительно скачан и прочитан с точными значениями')
        q('#onlyIssues').click();q('#status').select_option('different');expect(q('#bodyRows tr')).to_have_count(1)
        with pg.expect_download() as dl:q('#download').click()
        dl.value.save_as(dest);assert len(read_csv(dest.read_bytes()))==1
        good('Фильтр и состав физически скачанного CSV согласованы')
        q('#reset').click();expect(q('#results')).to_be_hidden();expect(q('#scope')).not_to_be_checked()
        expect(q('#infoL')).to_contain_text('не выбран')
        good('Демонстрационные данные не смешиваются со своими')
        for f in ['demo-paid.xlsx','demo-paid-1904.xlsx']:
            fresh();t=time.perf_counter();upload(f,'bank-1c-1.03.txt')
            expect(q('#marketMode')).to_have_value('paid')
            q('#acct').select_option('00000810000000000001');q('#payer').select_option('0000000001');compare();expected_demo()
            expect(q('#auditInfo')).to_contain_text('другой счёт 1');expect(q('#auditInfo')).to_contain_text('другой плательщик 1')
            if f=='demo-paid.xlsx': pair_ms=round((time.perf_counter()-t)*1000)
            q('#showAll').click();m=q('tr[data-status=match]');m.locator('summary').click()
            expect(m).to_contain_text('стр. 4');expect(m).to_contain_text('стр. 5');expect(m).to_contain_text('01.12.2026')
            good('Реальный выбор файлов: '+f+' + CP1251 1С; реестр исключил соседний лист, банк исключил другой счёт, ИНН и исходящий документ')
        fresh();upload('period_closure_income_paid.csv');compare();expected_demo()
        good('Документированный CSV-режим определяется по имени листа')
        fresh();upload('registry.csv');compare();expected_demo()
        good('Подготовленные реестры с разными заголовками и порядком колонок')
        fresh()
        paste('L','Код;День;Рубли\n789;2026-12-01;9007199254740991,99')
        paste('B','Зачислено\tДата поручения\tНомер поручения\n9007199254740991,98\t01.12.2026\t789')
        compare();expect(q('#formError')).to_contain_text('Выберите столбец')
        for k,idx in [('id','0'),('date','1'),('amt','2')]:q('#L-'+k).select_option(idx)
        compare();expect(q('#bodyRows')).to_contain_text('−0,01 ₽')
        good('Вставка TSV, явное сопоставление неизвестных заголовков, разница в копейку выше безопасной точности double')
        reopen();paste('L','Номер;Дата;Сумма\n1;01.12.2026;1,001')
        expect(q('#results')).to_be_hidden();expect(q('#download')).to_be_disabled();compare()
        expect(q('#formError')).to_contain_text('Строка 2');expect(q('#formError')).to_contain_text('округления нет')
        good('После изменения нельзя скачать старую сверку; плохая сумма не округляется')
        fresh();upload('registry.csv','bank-empty.csv');compare()
        expect(q('#nCheck')).to_have_text('4');expect(q('#nMatched')).to_have_text('0');expect(q('#auditInfo')).to_contain_text('ноль строк')
        good('Осознанно пустая выписка помечена неполной, а не убытком')
        fresh();upload('period_closure_income_paid.csv','bank-1c-1.03.txt')
        altered=tmp/'but-not-the-same-merchant.txt'
        altered.write_bytes((F/'bank-1c-1.03.txt').read_bytes().replace('ПолучательИНН=0000000000'.encode('cp1251'),'ПолучательИНН=0000000009'.encode('cp1251')))
        q('#fileB').set_input_files(altered);q('#acct').select_option('00000810000000000001');q('#payer').select_option('0000000001')
        compare();expect(q('#formError')).to_contain_text('ИНН получателя');expect(q('#results')).to_be_hidden()
        good('Два разных ИНН получателя блокируют ложное сопоставление')
        fresh()
        wrong=tmp/'wrong.xlsx'
        with ZipFile(F/'demo-paid.xlsx') as zin, ZipFile(wrong,'w',ZIP_DEFLATED) as zout:
            for n in zin.namelist():
                val=zin.read(n)
                if n=='xl/workbook.xml':val=val.replace('Перечислено на ваш счёт'.encode(),'Другой лист'.encode())
                zout.writestr(n,val)
        q('#fileL').set_input_files(wrong)
        expect(q('#infoL')).to_contain_text('нужен один лист')
        q('#run').click();expect(q('#results')).to_be_hidden();expect(q('#formError')).to_contain_text('нужен один лист')
        good('Другой XLSX не принят как будто это «Перечислено на ваш счёт»')
        fresh()
        l='Номер;Дата;Сумма\n'+'\n'.join(f'{i};01.12.2026;1,10' for i in range(1,93))
        paste('L',l);paste('B','Номер;Дата;Сумма');compare()
        expect(q('#bodyRows tr')).to_have_count(40);q('#next').click();expect(q('#range')).to_contain_text('41–80 из 92')
        with pg.expect_download() as dl:q('#download').click()
        dl.value.save_as(dest);assert len(read_csv(dest.read_bytes()))==92
        good('Постраничный показ не обрезает выгрузку')
        pg.set_viewport_size({'width':390,'height':844});pg.goto(lone.as_uri());q('#demo').click()
        assert pg.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
        assert len(requests)==0 and len(errors)==0,(requests,errors)
        pg.reload();expect(q('#home')).to_be_visible();expect(q('#results')).to_be_hidden()
        good('Узкий экран без горизонтального прокручивания всей страницы; офлайн, 0 HTTP-запросов, 0 ошибок страницы; перезагрузка без истории')
        print('OK:', count,'сквозных сценариев; Chromium',br.version)
        print('Технический прогон (не время пользователя): клик демо → результат',str(demo_ms)+' мс; выбор двух учебных файлов и настройка отбора → результат',str(pair_ms)+' мс.')
        ctx.close();br.close()
if __name__=='__main__':main()

