"""Public UI regression test. Run with python tests/smoke_browser.py [--chromium executable].
The end user's portable HTML itself has no Python, Chromium install or Playwright dependency.
"""
from argparse import ArgumentParser
import csv
import json
from pathlib import Path
import shutil
import tempfile
from playwright.sync_api import sync_playwright, expect

def check(label):
    print('PASS:', label, flush=True)

def download(page, label, dest):
    with page.expect_download() as e:
        page.get_by_role('button',name=label,exact=True).click()
    assert e.value.failure() is None
    e.value.save_as(dest)
    return dest

def choose(page, label, files):
    with page.expect_file_chooser() as e:
        page.get_by_role('button',name=label,exact=True).click()
    e.value.set_files(files)

def set_rule(p,old='2021',new='11',product='СеверПроект'):
    p.locator('#product').fill(product)
    p.locator('#old').fill(old)
    p.locator('#next').fill(new)

def main():
    parser=ArgumentParser()
    parser.add_argument('--chromium',help='Path to a local Chromium executable. Default: Playwright Chromium.')
    parser.add_argument('--screenshot',type=Path,help='Optional file for a screenshot of the synthetic report.')
    opt=parser.parse_args()
    base=Path(__file__).resolve().parents[1]
    nets=[];errors=[]
    with tempfile.TemporaryDirectory(prefix='Проверка релизного листа ') as tmp, sync_playwright() as pw:
        td=Path(tmp)
        # Copy only the entrypoint. This proves it does not depend on files next to it.
        app=td/'Портативная копия.html';shutil.copyfile(base/'index.html',app)
        browser=pw.chromium.launch(executable_path=opt.chromium,headless=True)
        ctx=browser.new_context(offline=True,accept_downloads=True,locale='ru-RU',service_workers='block',viewport={'width':1360,'height':920})
        page=ctx.new_page();page.set_default_timeout(6000)
        page.on('request',lambda r:nets.append(r.url) if r.url.startswith(('http://','https://','wss://','ws://')) else None)
        page.on('pageerror',lambda e: errors.append(str(e)))
        page.goto(app.as_uri())
        page.get_by_role('button',name='Выбрать папку').click()
        expect(page.get_by_role('status')).to_contain_text('Укажите старый и новый')
        check('Пустой переход не запускает выбор папки.')
        page.get_by_role('button',name='Открыть демо').click()
        expect(page.locator('#results tr')).to_have_count(8)
        expect(page.locator('#counts .stat strong')).to_have_text(['6 / 6','8','2','0'])
        check('Самостоятельный HTML открыл встроенное демо: 6 файлов / 8 отметок / 2 первых.')
        page.locator('#priority').select_option('Справочно');expect(page.locator('#results tr')).to_have_count(3)
        page.get_by_role('button',name='Сбросить').click()
        r=page.locator('#results tr').filter(has_text='license.txt')
        r.get_by_role('combobox').select_option('Оставить')
        r.get_by_role('textbox').fill('=Проверено; это год')
        r.get_by_role('button',name='license.txt:1').click()
        expect(page.get_by_role('dialog')).to_be_visible()
        expect(page.locator('#snippet')).to_contain_text('© 2021 Лаборатория Севера')
        page.get_by_role('button',name='Закрыть').click()
        check('Фильтр, редакторское решение, заметка и просмотр выбранной исходной строки.')
        snapshot=download(page,'Сохранить лист JSON',td/'Лист.json')
        saved=json.loads(snapshot.read_text(encoding='utf-8'));assert len(saved['rows'])==8
        assert sum(r['decision']=='Оставить' for r in saved['rows'])==1
        table=download(page,'Скачать CSV',td/'Ведомость.csv')
        assert table.read_bytes().startswith(b'\xef\xbb\xbf')
        with table.open(encoding='utf-8-sig',newline='') as f: rows=list(csv.DictReader(f,delimiter=';'))
        assert len(rows)==8 and next(x['Комментарий'] for x in rows if x['Файл']=='license.txt')=="'=Проверено; это год"
        check('Скачаны действительные JSON и CSV; кириллица, кавычки и формульный префикс корректны.')
        page.get_by_role('button',name='Демо после правки').click()
        expect(page.locator('#subtitle')).to_contain_text('после правки')
        expect(page.locator('#results .delta').filter(has_text='Повторное')).to_have_count(7)
        r=page.locator('#results tr').filter(has_text='license.txt')
        expect(r.get_by_role('button')).to_have_text('license.txt:2');expect(r.get_by_role('combobox')).to_have_value('Оставить')
        expect(page.locator('#prevTitle')).to_contain_text('1')
        page.locator('#prevTitle').click();expect(page.locator('#previous')).to_contain_text('В файле не найдено')
        check('Второй прогон: 7 повторов, 1 новое, 1 исчезнувшее. Прежняя пометка на сдвинутой строке сохранена.')
        if opt.screenshot:page.screenshot(path=str(opt.screenshot),full_page=True,animations='disabled')
        # Fresh tab, real directory picker, no previous memory or network.
        page.reload();set_rule(page)
        own=td/'Моя сборка';shutil.copytree(base/'demo'/'after',own)
        initial={p.relative_to(own).as_posix():p.read_bytes() for p in own.rglob('*') if p.is_file()}
        choose(page,'Выбрать папку',str(own))
        expect(page.locator('#subtitle')).to_contain_text('Моя сборка')
        expect(page.locator('#results tr')).to_have_count(8)
        choose(page,'Сравнить с JSON',str(snapshot))
        expect(page.get_by_role('status')).to_contain_text('Повторных совпадений: 7')
        expect(page.locator('#results tr').filter(has_text='license.txt').get_by_role('combobox')).to_have_value('Оставить')
        damaged=td/'Повреждён.json';damaged.write_text('{',encoding='utf-8');choose(page,'Сравнить с JSON',str(damaged))
        expect(page.get_by_role('status')).to_contain_text('Не удалось прочитать JSON')
        expect(page.locator('#results tr')).to_have_count(8)
        assert initial=={p.relative_to(own).as_posix():p.read_bytes() for p in own.rglob('*') if p.is_file()}
        check('После полного перезапуска: настоящая папка, импорт JSON, повреждённый JSON без потери данных, исходники побайтно не изменены.')
        mixed=td/'Смешанная папка';mixed.mkdir()
        (mixed/'инструкция.md').write_text('Текущая версия \x600.1.0-dev\x60.\nИспользуйте \x600.1.0-dev\x60.\nНе искать 10.1.0-dev.',encoding='utf-8')
        (mixed/'схема.pdf').write_bytes(b'%PDF demo only')
        (mixed/'сломано.txt').write_bytes(b'\xff\x80\x00\x02')
        (mixed/'огромный.md').write_bytes(b' '*((2<<20)+1))
        set_rule(page,'0.1.0-dev','1.0.0','Учебная справка')
        choose(page,'Выбрать папку',str(mixed))
        expect(page.locator('#subtitle')).to_contain_text('Смешанная папка')
        expect(page.locator('#results tr')).to_have_count(2)
        expect(page.locator('#counts .stat strong')).to_have_text(['1 / 4','2','0','0'])
        page.locator('#coverageTitle').click()
        cv=download(page,'Скачать состав CSV',td/'Покрытие.csv')
        with cv.open(encoding='utf-8-sig',newline='') as f: inv=list(csv.DictReader(f,delimiter=';'))
        assert sum(r['Статус']=='Прочитан' for r in inv)==1 and len(inv)==4
        assert any('2 МиБ' in r['Причина'] for r in inv)
        check('Точный prerelease в inline-коде, отчёт покрытия, неподдерживаемый, двоичный и слишком большой файлы.')
        oldFile=td/'ANSI-ссылка.txt';oldFile.write_bytes('СеверПроект 2021'.encode('cp1251'))
        set_rule(page)
        choose(page,'Отдельные файлы',[str(oldFile)])
        expect(page.get_by_role('status')).to_contain_text('Ни одного документа не прочитано')
        page.locator('#enc').select_option('1251');choose(page,'Отдельные файлы',[str(oldFile)])
        expect(page.locator('#counts .stat strong')).to_have_text(['1 / 1','1','1','0'])
        check('Старое Windows-1251 отдельно от UTF-8: явная ошибка, повтор с выбором кодировки успешен.')
        # Keyboard-friendly phone width; avoid pretending it proves Windows rendering.
        page.set_viewport_size({'width':390,'height':844});expect(page.locator('#results tr')).to_have_count(1)
        assert page.locator('body').bounding_box()['width']<=391
        assert not errors,errors;assert not nets,nets
        check('Узкий экран, нет необработанных ошибок JavaScript и HTTP(S)/WS-запросов.')
        print('Browser:',browser.version)
        ctx.close();browser.close()
if __name__=='__main__':main()
