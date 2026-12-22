"""Recreate fictional samples. Python standard library, Node 18+ to read src/demo.js."""
from datetime import date
from pathlib import Path
import json
import subprocess
import zipfile
from xml.sax.saxutils import escape

ROOT = Path(__file__).resolve().parents[1]
F = ROOT / 'fixtures'
F.mkdir(exist_ok=True)
cmd = ("const fs=require('node:fs'),vm=require('node:vm');"
       "process.stdout.write(vm.runInNewContext(fs.readFileSync('src/demo.js','utf8')+';JSON.stringify(LedgerDemo)'));")
demo = json.loads(subprocess.check_output(['node', '-e', cmd], cwd=ROOT, encoding='utf-8'))

def write_text(name, value, encoding='utf-8-sig'):
    (F/name).write_bytes((value.rstrip().replace('\r\n','\n').replace('\n','\r\n')+'\r\n').encode(encoding))

write_text('period_closure_income_paid.csv', demo['market'])
write_text('registry.csv', demo['prepared'])
write_text('bank-filtered.csv', demo['bankCSV'])
write_text('bank-1c-1.03.txt', demo['bank'], 'cp1251')
write_text('error-amount.csv','Номер поручения;Дата поручения;Сумма\n1;01.12.2026;12,345')
write_text('bank-empty.csv','Номер документа;Дата документа;Зачислено')
M='http://schemas.openxmlformats.org/spreadsheetml/2006/main'
R='http://schemas.openxmlformats.org/officeDocument/2006/relationships'
P='http://schemas.openxmlformats.org/package/2006/relationships'
def mktxlsx(path, mac=False):
    """Minimal OOXML package with a wrong sheet + paid sheet; Excel can also open it."""
    fields=['ИНН','ID транзакции','Номер платёжного поручения','Дата платёжного поручения',
            'Сумма платёжного поручения или удерживаемая за услуги сумма','Сумма транзакции']
    def inline(cell, value):
        return f'<c r="{cell}" t="inlineStr"><is><t>{escape(value)}</t></is></c>'
    def num(cell, value, style=0):
        return f'<c r="{cell}" s="{style}"><v>{value}</v></c>'
    def row(n, cells):
        return f'<row r="{n}">'+''.join(cells)+'</row>'
    raw=demo['market'].splitlines()[1:]
    rows = [row(1,[inline('A1','Учебная книга. Все реквизиты, поручения и суммы вымышлены.')]),
            row(2,[inline('A2','Информация о бизнесе'),inline('B2','Информация о платежах')]),
            row(3,[f'<c r="{chr(65+i)}3" t="s"><v>{i}</v></c>' for i in range(len(fields))])]
    for i, record in enumerate(raw, 4):
        inn,tx,doc,dd,amt,transaction=record.split(';')
        d,m,y=map(int,dd.split('.')); ds=(date(y,m,d)-(date(1904,1,1) if mac else date(1899,12,30))).days
        rows.append(row(i, [inline('A'+str(i),inn),inline('B'+str(i),tx),num('C'+str(i),doc),num('D'+str(i),ds,1),
                            num('E'+str(i),amt.replace(',','.')),num('F'+str(i),transaction.replace(',','.'))]))
    def xml(x):return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+x
    def sheets(rows):return f'<worksheet xmlns="{M}"><sheetData>{"".join(rows)}</sheetData></worksheet>'
    def rel(id,typ,target):return f'<Relationship Id="{id}" Type="{R}/{typ}" Target="{target}"/>'
    def ct(part,tt):return f'<Override PartName="/{part}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.{tt}+xml"/>'
    package = {
        '[Content_Types].xml':('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
            '<Default Extension="xml" ContentType="application/xml"/>'+ct('xl/workbook.xml','sheet.main')+
            ct('xl/worksheets/sheet1.xml','worksheet')+ct('xl/worksheets/sheet2.xml','worksheet')+
            ct('xl/sharedStrings.xml','sharedStrings')+ct('xl/styles.xml','styles')+'</Types>'),
        '_rels/.rels':f'<Relationships xmlns="{P}">'+rel('rId1','officeDocument','xl/workbook.xml')+'</Relationships>',
        'xl/workbook.xml':f'<workbook xmlns="{M}" xmlns:r="{R}"><workbookPr date1904="{int(mac)}"/><sheets>'
            '<sheet name="Подлежит перечислению вам" sheetId="1" r:id="w1"/>'
            '<sheet name="Перечислено на ваш счёт" sheetId="2" r:id="w2"/></sheets></workbook>',
        'xl/_rels/workbook.xml.rels':f'<Relationships xmlns="{P}">'+rel('w1','worksheet','worksheets/sheet1.xml')+
            rel('w2','worksheet','/xl/worksheets/sheet2.xml')+rel('strings','sharedStrings','sharedStrings.xml')+
            rel('style','styles','styles.xml')+'</Relationships>',
        'xl/worksheets/sheet1.xml':sheets([row(1,[inline('A1','Ненужный лист; эти значения нельзя брать для сверки.')]),row(2,[num('A2','9999999')])]),
        'xl/worksheets/sheet2.xml':sheets(rows),
        'xl/sharedStrings.xml':f'<sst xmlns="{M}" count="{len(fields)}" uniqueCount="{len(fields)}">'+''.join('<si><t>'+escape(x)+'</t></si>' for x in fields)+'</sst>',
        'xl/styles.xml': f'<styleSheet xmlns="{M}"><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts>'
            '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'
            '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
            '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
            '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>'
            '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'
    }
    with zipfile.ZipFile(path, 'w') as z:
        for name, body in package.items():
            zi=zipfile.ZipInfo(name,(2026,1,1,0,0,0))
            zi.compress_type=zipfile.ZIP_DEFLATED;zi.external_attr=0o644<<16
            z.writestr(zi,xml(body).encode())
mktxlsx(F/'demo-paid.xlsx')
mktxlsx(F/'demo-paid-1904.xlsx',mac=True)
print('Созданы 8 вымышленных учебных файлов.')

