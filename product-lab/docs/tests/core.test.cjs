'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const A=require('../src/core.js');
const rules=A.settings({product:'СеверПроект',old:'2021',next:'11'});
const scan=(name,text,cfg=rules)=>A.scanFile(name,text,cfg).rows;
const report=(rows,paths=['a.txt'])=>({rules,rows,inventory:paths.map(path=>({path,status:'Прочитан'})),previous:[]});
test('Input validation: literal release code, no empty target or same release',()=>{
  assert.equal(A.settings({old:'0.1.0-dev',next:'1.0.0',product:''}).old,'0.1.0-dev');
  for(const s of [{old:'',next:'11'},{old:'V3',next:'v3'},{old:'[1.*',next:'9'}])assert.throws(()=>A.settings(s));
});
test('Bounds: no partial longer number, semver component, product word or release suffix',()=>{
  const text='2021 v2021 /2021/ x-2021.exe 12021 20210 2021.1 1.2021 x2021 2021a 2021-rc.3';
  assert.equal(scan('a.txt',text).length,4);
  const c=A.settings({old:'3.2',next:'4.0'});assert.equal(scan('a.txt','3.2 v3.2 3.20 3.2.1 13.2',c).length,2);
});
test('Marks inline code & fenced code, including exact prerelease versions',()=>{
  const c=A.settings({old:'0.1.0-dev',next:'1.0.0'});
  const src='# Cycle\nCurrent version is \x600.1.0-dev\x60.\n~~~sh\na --version 0.1.0-dev\n~~~\nStable 1.0.0.';
  const rs=scan('release.md',src,c);assert.deepEqual(rs.map(r=>[r.line,r.type]),[[2,'Код / пример'],[4,'Код / пример']]);
});
test('Markdown: archive headers inherit into subsections, not later peers',()=>{
  const a=scan('guide.md','# Инструкция\n## История версий\n### Выпуск 1\nСеверПроект 2021\n## Установка\nСеверПроект 2021');
  assert.deepEqual(a.map(r=>r.type),['История','Версия продукта']);
});
test('Markdown: front matter & comments vs current text and link target',()=>{
  const a=scan('a.md','---\ntag: 2021\n---\n<!-- x 2021\nx --> [СеверПроект 2021](docs/2021/page)\n## Установка\nТекущая версия: 2021.');
  assert.deepEqual(a.map(r=>r.type),['Версия продукта','Адрес','Без признака']);
});
test('Two old literals in a sentence yield different hypotheses',()=>{
  const a=scan('a.txt','СеверПроект 2021 выпущен в 2021 году.');
  assert.deepEqual(a.map(r=>r.type),['Версия продукта','Дата']);
});
test('Russian dates & compatibility are still visible, no automatic decision',()=>{
  const a=scan('a.txt','Обновлено: 14.06.2021\n© 2019–2021 Север.\nОт 2021-06-15\nДля перехода с СеверПроект 2021 сделайте копию.');
  assert.deepEqual(a.map(r=>r.type),['Дата','Дата','Дата','Совместимость']);assert(a.every(r=>r.decision==='Не решено'));
});
test('Unknown token and external product do not receive product recommendation',()=>{
  assert.equal(scan('a.md','СеверПроект поддерживает Редактор 2021 на Windows.')[0].priority,'Сверить');
  assert.equal(scan('a.txt','Версия 2021')[0].type,'Без признака');
});
test('HTML: visible inline chunks and numeric entities preserve real source line and column',()=>{
  const a=scan('a.html','<h1>СеверПроект</h1>\n<p>СеверПроект <b>20</b>&#50;1</p>\n<p><a\n href="docs/2021/p" title="Материалы 2021">Скачать</a></p>');
  assert.equal(a.length,3);assert.deepEqual(a.map(r=>r.type),['Версия продукта','Адрес','Подпись']);assert.equal(a[0].line,2);assert.equal(a[0].col,19);assert.equal(a[1].line,4);
});
test('HTML: script, style, comment, template and nested hidden content do not pollute visible text',()=>{
  const a=scan('a.html','<script>var x=2021;</script><style>/*2021*/</style><!--2021--><template><p>2021</p></template><div hidden><div>2021</div><p>2021</p></div><p>СеверПроект 2021</p>');
  assert.equal(a.length,1);assert.equal(a[0].type,'Версия продукта');
});
test('Read-only inventory recognises supported file extensions only',()=>{for(const x of ['a.md','a.HTML','a.htm','a.markdown','a.TXT'])assert(A.EXT.test(x));for(const x of ['a.docx','a.md.pdf','a.js'])assert(!A.EXT.test(x));});
test('UTF-8 strict, UTF-16 BOM, explicit CP1251, binary exclusion',()=>{
  assert.equal(A.decode(new Uint8Array([0xff,0xfe,0x21,0x04]),'utf8').text,'С');
  assert.equal(A.decode(new Uint8Array([0xfe,0xff,4,0x21]),'utf8').text,'С');
  assert.equal(A.decode(new Uint8Array([0xd1,0xe5,0xe2]),'1251').text,'Сев');
  assert.throws(()=>A.decode(new Uint8Array([0xff,0x61]),'utf8'));
  assert.throws(()=>A.decode(new Uint8Array([65,0,66]),'utf8'));
});
test('No partial report when row limit exceeded',()=>assert.throws(()=>A.scanFile('a.txt','2021 2021',rules,1),/совпадений/u));
test('Line insertion: decisions and notes survive, changed context reviewed anew',()=>{
  const b=report(scan('a.txt','СеверПроект 2021\nЭтот номер 2021 важен.'));b.rows[0].decision='Оставить';b.rows[0].note='Утверждено';b.rows[1].decision='На правку';
  const after=report(scan('a.txt','Команда\nСеверПроект 2021\nДругой номер 2021 виден.'));
  A.compare(after,A.parseSnapshot(JSON.stringify(A.snapshot(b))));
  assert.deepEqual(after.rows.map(r=>[r.line,r.decision,r.delta]),[[2,'Оставить','Повторное'],[3,'Не решено','Новое']]);
  assert.equal(after.rows[0].note,'Утверждено');assert.equal(after.previous[0].delta,'В файле не найдено');assert.equal(after.previous[0].decision,'На правку');
});
test('Identical repeated block is never silently considered reviewed',()=>{
  const b=report(scan('a.txt','СеверПроект 2021\nСеверПроект 2021'));b.rows[0].decision='Оставить';
  const a=report(scan('a.txt','СеверПроект 2021'));A.compare(a,A.snapshot(b));assert.equal(a.rows[0].delta,'Сверить повтор');assert.equal(a.rows[0].decision,'Не решено');assert.equal(a.previous.length,2);
});
test('Absent or unreadable file is not declared fixed',()=>{
  const b=report(scan('a.txt','Год 2021'));const a=report([],[]);a.inventory.push({path:'a.txt',status:'Пропущен'});
  A.compare(a,A.snapshot(b));assert.equal(a.previous[0].delta,'Файл не проверен');
});
test('Malformed or unrelated decision sheet rejected; locally changed row not overwritten on import',()=>{
  assert.throws(()=>A.parseSnapshot({format:'other',rows:[]}));const b=report(scan('a.txt','СеверПроект 2021'));
  const snap=A.snapshot(b);snap.rows[0].note=8;assert.throws(()=>A.parseSnapshot(snap));
  assert.throws(()=>A.compare(b,{rules:{...rules,next:'12'},rows:[]}));
  b.rows[0].decision='Уточнить';A.compare(b,A.snapshot(report(scan('a.txt','СеверПроект 2021'))),true);assert.equal(b.rows[0].decision,'Уточнить');
});
test('CSV Unicode BOM, semicolon, quote doubling and text rather than formulas',()=>{
  const b=report(scan('a.txt','СеверПроект 2021'));b.rows[0].note='=A1;"тест"';const out=A.reportCsv(b);assert(out.startsWith('\uFEFF'));assert(out.includes('"\x27=A1;""тест"""'));assert(out.endsWith('\r\n'));assert.equal(A.safeCsvCell('  +12'),'"'+"'  +12"+'"');
});
test('Synthetic demo before/after has an editorial oracle, including restored and disappeared notes',()=>{
  function load(dir){const data=[];function walk(base,rel=''){for(const ent of fs.readdirSync(base,{withFileTypes:true})){const sub=rel?rel+'/'+ent.name:ent.name,p=path.join(base,ent.name);if(ent.isDirectory())walk(p,sub);else data.push([sub,fs.readFileSync(p,'utf8')]);}}walk(path.join(__dirname,'..','demo',dir));return report(data.flatMap(([p,t])=>scan(p,t)),data.map(([p])=>p));}
  const before=load('help');assert.equal(before.rows.length,8);assert.equal(before.inventory.length,6);assert.equal(before.rows.filter(r=>r.priority==='Сначала').length,2);
  const after=load('after');before.rows.find(r=>r.path==='license.txt').decision='Оставить';A.compare(after,A.snapshot(before));
  assert.equal(after.rows.length,8);assert.equal(after.rows.filter(r=>r.delta==='Повторное').length,7);assert.equal(after.rows.filter(r=>r.delta==='Новое').length,1);assert.equal(after.previous.length,1);assert.equal(after.rows.find(r=>r.path==='license.txt').decision,'Оставить');
});
