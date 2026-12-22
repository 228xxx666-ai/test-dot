/* No dependencies. Read and test the actual code bundled in index.html. */
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import vm from 'node:vm';
const html=read(new URL('../index.html',import.meta.url),'utf8');
const parts=['ledger-core','ledger-demo'].map(id=>html.match(new RegExp('<script id="'+id+'">([\\s\\S]*?)</script>'))[1]);
const {C,D}=vm.runInNewContext(parts.join('\n')+';({C:Ledger,D:LedgerDemo})');
let tests=0;
function test(name,fn){fn();tests++;console.log('  ✓ '+name);}
function mapping(h,mode='registry'){const keys=['id','date','amt',...(mode==='paid'?['tx','inn']:mode==='bank'?['paid']:[])];return Object.fromEntries(keys.map(k=>[k,C.guess(h,k)]));}
function table(s,mode='registry'){const tab=C.csv(s);return C.parseTable(tab,mapping(tab.header,mode),mode);}
function one(s,payer=D.payer,acct=D.account){return C.oneCRows(C.parse1c(s),acct,payer);}
const reg=table(D.prepared), native=table(D.market,'paid'), b=table(D.bankCSV,'bank');
const total=(l,r,n=false)=>C.reconcile(l,r,n);
const row=(x={})=>({id:'701',date:'2026-11-30',amt:125010n,line:2,paid:'',...x});
const g=(o,id)=>o.items.find(x=>x.id===id);
test('BOM, CRLF и заголовки с группой из официального листа',()=>{
 assert.equal(C.csv('\uFEFF\nНомер;Дата;Сумма\r\n7;01.01.2026;1,20').rows[0].line,3);
 assert.equal(C.guess(['Информация о платежах/Дата платёжного поручения'],'date'),0);
 assert.equal(C.guess(['Номер п/п'],'id'),0);
});
test('Табуляция, кавычки, перевод строки в заметке, точные физические номера строк',()=>{
 const s='№\tДата\tСумма, руб.\tЗаметка, с запятой\n7\t01.01.2026\t1,20\t"тест\nс ""кавычкой"""\n8\t02.01.2026\t2,50\tкомментарий';
 const t=C.csv(s);assert.equal(t.delim,'\t');assert.equal(t.rows[0].v[3],'тест\nс "кавычкой"');assert.equal(t.rows[1].line,4);
 assert.equal(C.parseTable(t,mapping(t.header))[0].amt,120n);
 assert.equal(table('№,Дата,Сумма\n1,01.01.2026,"0,01"')[0].amt,1n);
});
test('Повреждённые записи не пропускаются молча',()=>{
 for(const bad of ['a;b;c\n1;2','a;b;c\n1;"xyz;2','a;b;c\n1;"hi"x;2','a;b;c\n1;ab"cd;2','a;b;c\n1;2;3;4','a;b;c\n1;\0;3'])
   assert.throws(()=>C.csv(bad));
 assert.throws(()=>C.csv('Нет разделителя'));
 assert.throws(()=>table('Номер;Дата;Сумма\n;;'));
 assert.throws(()=>C.csv('a;b;c\n'+'1;2;3\n'.repeat(C.ROW_LIMIT+1)));
});
test('Копейки считаются целыми, даже за пределами безопасного JS Number',()=>{
 assert.equal(C.amount('9\u202f007\u00a0199 254 740 991,99 ₽'),900719925474099199n);
 assert.equal(C.amount('0.01')+C.amount('0.10')+C.amount('0,20'),31n);
 assert.equal(C.money(-1n),'-0,01');assert.equal(C.money(900719925474099199n),'9007199254740991,99');
 assert.equal(C.money(C.amount('12 руб.')),'12,00');
 for(const bad of ['0','-1','1,234','1e3','1.000,00','12 34,10','NaN','','-0,01','99 USD','10000000000000000'])
   assert.throws(()=>C.amount(bad));
});
test('Границы дат, даты из соседнего месяца и числовой номер',()=>{
 assert.equal(C.date('29.02.2000'),'2000-02-29');assert.equal(C.date('2026-11-30T00:00:00'),'2026-11-30');
 assert.equal(C.id('№ 000701'),'701');
 for(const bad of ['29.02.2025','29.02.1900','31.04.2026','12/01/2026','2026-13-01',''])assert.throws(()=>C.date(bad));
 for(const bad of ['0','000','10.1','A7','','1e3'])assert.throws(()=>C.id(bad));
});
test('Не угадываем дату операции, сумму транзакции и дважды выбранную колонку',()=>{
 const t=C.csv('Номер;Дата зачисления;Сумма\n1;01.12.2026;2');
 assert.throws(()=>C.parseTable(t,{id:0,date:1,amt:2}),/Дата операции|дата документа/);
 assert.throws(()=>C.parseTable(t,{id:0,date:0,amt:2}),/Один столбец/);
 assert.throws(()=>table(D.market),/детализация/);assert.throws(()=>table(D.prepared,'paid'),/столбец|лист/);
 assert.equal(C.guess(['дата','Дата документа'],'date'),-1);
});
test('Три входа согласуются: реестр, документированные строки листа, TXT 1С',()=>{
 const a=total(reg,b),n=total(native,one(D.bank).rows,true);
 for(const x of [a,n]){
  assert.equal(x.matched,125010n);assert.equal(x.matchedCount,1);assert.equal(x.check,4);
  assert.equal(x.items.length,5);assert.equal(g(x,'702').delta,-1n);assert.equal(g(x,'703').status,'reportOnly');
  assert.equal(g(x,'903').status,'bankOnly');assert.equal(g(x,'704').status,'ambiguous');assert.equal(g(x,'704').b,null);
  assert.match(g(x,'703').hint,/не совпадение/);assert.equal(g(x,'701').B[0].paid,'2026-12-01');
 }
 assert.equal(n.folded,1);assert.equal(g(n,'701').l,125010n);
});
test('Повтор в обычном реестре не сворачивается, даже если банк/сумма похожи',()=>{
 const z=total([row(),row({line:3})],[row()]).items[0];assert.equal(z.status,'ambiguous');assert.equal(z.l,null);assert.equal(z.delta,null);
});
test('Уникальные транзакции с равной суммой поручения не умножают выплату',()=>{
 const z=total([row({tx:'a'}),row({tx:'b',line:3})],[row()],true);
 assert.equal(z.folded,1);assert.equal(z.matched,125010n);
});
test('Повтор ID, конфликт сумм, один ID в разных документах не подтверждаются',()=>{
 for(const rr of [[row({tx:'x'}),row({tx:'x'})],[row({tx:'x'}),row({tx:'y',amt:1n})]]){
 const z=total(rr,[row()],true);assert.equal(z.matched,0n);assert.equal(z.items[0].status,'ambiguous');assert.equal(z.items[0].l,null);}
 const z=total([row({tx:'x'}),row({tx:'x',id:'702'})],[],true);assert.ok(z.items.every(it=>it.status==='ambiguous'));
});
test('Второй ИНН или договор блокируют смешивание листа; утерянные поля не заполняются соседней строкой',()=>{
 assert.throws(()=>table(D.market.replace('0000000000;уч-02','0000000002;уч-02'),'paid'),/несколько/);
 const m=D.market.split('\n').map((x,i)=>x+';'+(i===0?'PLACEMENT_CONTRACT':i===1?'д1':'д2')).join('\n');
 assert.throws(()=>table(m,'paid'),/договор/);
 assert.throws(()=>table(D.market.replace(';701;30.11.2026;1250,10',';;30.11.2026;1250,10'),'paid'),/Строка 2/);
});
test('Совпавшая сумма не связывает чужой номер; другая дата того же номера тоже не связывает',()=>{
 const z=total([row()],[row({date:'2026-12-01'})]);assert.equal(z.matchedCount,0);assert.equal(z.check,2);
 assert.ok(z.items.every(it=>it.delta===null&&it.hint.includes('другая дата')));
 const rev=total([row()],[row({id:'903'})]);assert.equal(rev.check,2);assert.ok(rev.items.every(it=>it.hint.includes('Такая сумма')));
});
test('Пустой банковский реестр допустим, два пустых источника — нет',()=>{
 const z=total(reg,table('Номер;Дата;Сумма','bank'));assert.equal(z.check,4);assert.ok(z.items.every(i=>i.status==='reportOnly'));
 assert.throws(()=>total([],[]),/нет ни одного/i);
});
test('TXT 1С: выбираются счёт/плательщик; исходящие, другие ИНН и счета отражены',()=>{
 const p=C.parse1c(D.bank),x=one(D.bank);
 assert.equal(p.accounts.length,2);assert.equal(C.oneCView(p,D.account).payers.size,2);
 assert.equal(x.rows.length,5);assert.equal(x.stats.otherPayer,1);assert.equal(x.stats.otherAccount,1);assert.equal(x.stats.noCredit,1);
 assert.equal(x.recipient,'0000000000');assert.equal(one(D.bank,'0000000002').rows[0].amt,11111n);
 assert.equal(one(D.bank,D.payer,'00000810000000000002').rows[0].amt,8888n);
 assert.throws(()=>one(D.bank,'unselected'));assert.throws(()=>one(D.bank,D.payer,''));
 const empty=one(D.bank,'none');assert.equal(empty.rows.length,0);assert.equal(empty.stats.otherPayer,6);
});
test('Неполный TXT, другая версия, DOS, валюта и неоднозначные поля отклоняются',()=>{
 for(const s of [D.bank.replace('КонецФайла',''),D.bank.replace('1.03','1.02'),D.bank.replace('Кодировка=Windows','Кодировка=DOS'),
 D.bank.replaceAll('00000810','00000840'),D.bank.replace('Номер=0701','Номер=0701\nНомер=2'),D.bank+'\nПриписка=нет'])assert.throws(()=>C.parse1c(s));
 assert.throws(()=>one(D.bank.replace('ДатаПоступило=01.12.2026','ДатаПоступило=20.12.2026')),/интервала/);
 assert.throws(()=>one(D.bank.replace('ПлательщикИНН=0000000001','ПлательщикИНН=')),/ИНН/);
 const other=one(D.bank.replace('СекцияДокумент=Платежное поручение','СекцияДокумент=Банковский ордер'));assert.equal(other.stats.otherType,1);
});
test('CSV результатов: BOM, знаковые копейки, ссылки на исходные строки; лишние персональные поля не экспортируются',()=>{
 const out=total(native,b,true),csv=C.exportCSV(out.items);assert.equal(csv.charCodeAt(0),0xfeff);assert.ok(csv.includes('"-0,01"'));
 assert.ok(csv.includes('"2 / 3"'));assert.ok(csv.includes('01.12.2026'));assert.ok(!csv.includes('уч-01'));assert.ok(!csv.includes('0000000000'));
 assert.equal(C.csv(csv).rows.length,5);
});
test('Набор из 1000 независимых денежных пар не накапливает ошибку',()=>{
 const l=[],r=[];let expected=0n;for(let i=1;i<=1000;i++){const cents=BigInt(i)*900719925474099n+1n;expected+=cents;l.push(row({id:String(i),amt:cents}));r.push(row({id:String(i),amt:cents}));}
 const z=total(l,r);assert.equal(z.matched,expected);assert.equal(z.matchedCount,1000);assert.equal(z.check,0);
});
console.log('OK: '+tests+' проверок ядра');

