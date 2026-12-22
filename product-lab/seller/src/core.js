/* Pure calculations. All amounts are integer kopecks, never IEEE-754 money. */
const Ledger = (() => {
  'use strict';
  const LIMIT = 8 * 1024 * 1024, ROW_LIMIT = 20000, COL_LIMIT = 80;
  const fail = s => { throw new Error(s); };
  function sourceText(value) {
    if (typeof value !== 'string' || value.length > LIMIT) fail('Размер одного источника ограничен 8 МиБ.');
    if (value.includes('\0') || /^PK\u0003\u0004/.test(value)) fail('Это не текстовая таблица. Из Excel скопируйте ячейки с заголовками, CSV из архива сначала распакуйте.');
    return value.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  }
  function csv(input) {
    const s = sourceText(input);
    if (!s.trim()) fail('Добавьте таблицу с заголовками.');
    const first = s.split('\n').find(x => x.trim()) || '';
    const counts = {'\t':0,';':0,',':0}; let quoted = false;
    for (let i=0;i<first.length;i++) {
      if (first[i] === '"') { if (quoted && first[i+1] === '"') i++; else quoted=!quoted; }
      else if (!quoted && Object.hasOwn(counts,first[i])) counts[first[i]]++;
    }
    const delim = ['\t',';',','].find(c=>counts[c]>=2) || Object.keys(counts).sort((a,b)=>counts[b]-counts[a])[0];
    if (!counts[delim]) fail('В заголовке нет разделителей. Используйте табуляцию, «;» или «,».');
    let all=[], cells=[], field='', inside=false, closed=false, line=1, start=1;
    function put() {
      cells.push(field);
      if (cells.length > COL_LIMIT) fail('Строка '+start+': больше '+COL_LIMIT+' столбцов.');
      field='';closed=false;
    }
    function finish() {
      put();
      if (cells.length>1 || cells[0].trim()) all.push({line:start, v:cells});
      if(all.length>ROW_LIMIT+1) fail('Больше '+ROW_LIMIT+' строк данных. Разделите период.');
      cells=[];
    }
    for(let i=0;i<s.length;i++) {
      const c=s[i];
      if(inside) {
        if(c==='"') { if(s[i+1]==='"') {field+='"';i++;} else {inside=false;closed=true;} }
        else {field+=c;if(c==='\n') line++;}
      } else if(c===delim) put();
      else if(c==='\n') {finish();line++;start=line;}
      else if(c==='"') {
        if(field!=='' || closed) fail('Строка '+line+': кавычка внутри некавыченного поля.');
        inside=true;
      } else if(closed) {
        if(c!==' ' && c!=='\u00a0') fail('Строка '+line+': текст после закрывающей кавычки.');
      } else field+=c;
    }
    if(inside) fail('Строка '+start+': не закрыта кавычка.');
    finish();
    if(!all.length) fail('Не найден заголовок.');
    const header=all.shift().v.map(x=>x.trim());
    if(header.length<3 || header.every(x=>!x)) fail('Нужны заголовки как минимум трёх столбцов.');
    for(const row of all) if(row.v.length!==header.length) fail('Строка '+row.line+': '+row.v.length+' полей вместо '+header.length+'. Если десятичная запятая совпадает с разделителем, заключите сумму в кавычки.');
    return {header,rows:all,delim};
  }
  const norm = s => String(s||'').trim().toLowerCase().replace(/ё/g,'е').replace(/^информация (?:об|о) [^/]+\/\s*/,'').trim().replace(/\s+/g,' ');
  const aliases={
    id:['номер поручения','номер платежного поручения','номер п/п','№ п/п','п/п','номер документа','номер','№','bank_order_id'],
    date:['дата поручения','дата платежного поручения','дата документа','дата','bank_order_date'],
    amt:['сумма','сумма, руб.','сумма, руб','сумма, ₽','сумма поручения','сумма платежного поручения','отправлено','зачислено','приход','поступление','bank_order_sum','сумма платежного поручения или удерживаемая за услуги сумма'],
    paid:['дата зачисления','дата поступления','датапоступило','дата проводки'],
    tx:['transaction_id','id транзакции'], inn:['inn','инн'], contract:['placement_contract','номера договоров на размещение']
  };
  function indices(h,k){return h.map((x,i)=>aliases[k].includes(norm(x))?i:-1).filter(i=>i>=0);}
  function guess(h,k){const idx=indices(h,k);return idx.length===1?idx[0]:-1;}
  function amount(v) {
    let a=String(v??'').trim().replace(/\s*(?:₽|руб\.?)$/i,'').trim().replace(/[\u00A0\u202F]/g,' ');
    if(!/^(?:\d{1,16}|\d{1,3}(?: \d{3}){1,5})(?:[,.]\d{1,2})?$/.test(a)) fail('нужна положительная сумма в рублях с точностью до двух знаков (например, 1 234,50); округления нет.');
    const [int,dec='']=a.replace(/ /g,'').split(/[,.]/);
    if(int.length>16)fail('в рублёвой части допускается до 16 цифр.');
    const n=BigInt(int)*100n+BigInt(dec.padEnd(2,'0'));
    if(n===0n)fail('нулевая сумма не является перечислением.');
    return n;
  }
  function date(v){
    const t=String(v??'').trim().replace(/(?:T| )00:00:00(?:\.0{1,3})?$/,'');
    let m=t.match(/^(\d{4})-(\d{2})-(\d{2})$/),y,mo,d;
    if(m){[,y,mo,d]=m;}else if((m=t.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/))){[,d,mo,y]=m;}else fail('нужна дата документа в формате ДД.ММ.ГГГГ или ГГГГ-ММ-ДД.');
    y=+y;mo=+mo;d=+d;
    const leap=y%4===0&&(y%100!==0||y%400===0);
    if(y<1900||y>2199||mo<1||mo>12||d<1||d>[31,leap?29:28,31,30,31,30,31,31,30,31,30,31][mo-1])fail('недопустимая календарная дата.');
    return String(y)+'-'+String(mo).padStart(2,'0')+'-'+String(d).padStart(2,'0');
  }
  function id(v) {
    const n=String(v??'').trim().replace(/^№\s*/,'');
    if(!/^\d{1,30}$/.test(n)||/^0+$/.test(n))fail('номер платёжного поручения должен состоять из цифр и не равняться нулю.');
    return n.replace(/^0+(?=\d)/,'');
  }
  function money(n,pretty=false){
    if(n===null||n===undefined)return '';
    const abs=n<0n?-n:n;
    let int=String(abs/100n);
    if(pretty)int=int.replace(/\B(?=(\d{3})+(?!\d))/g,'\u202f');
    return (n<0n?(pretty?'−':'-'):'')+int+','+String(abs%100n).padStart(2,'0')+(pretty?' ₽':'');
  }
  const ruDate=s=>s?s.split('-').reverse().join('.'):'';
  const isInn=s=>/^(?:\d{10}|\d{12})$/.test(s);
  function checked(line,name,f,v){try{return f(v);}catch(e){fail('Строка '+line+', '+name+': '+e.message);}}
  const roles={id:'номер поручения',date:'дата документа',amt:'сумма поручения',paid:'дата зачисления',tx:'ID транзакции',inn:'ИНН получателя'};
  function parseTable(table, map, mode='registry') {
    const h=table.header, native=mode==='paid', bank=mode==='bank';
    const needed=['id','date','amt',...(native?['tx','inn']:[])];
    const chosen=needed.slice();if(bank && map.paid>=0)chosen.push('paid');
    for(const k of needed)if(!Number.isInteger(map[k])||map[k]<0||map[k]>=h.length)fail('Выберите столбец «'+roles[k]+'».');
    if(chosen.some(k=>!Number.isInteger(map[k])||map[k]<0||map[k]>=h.length))fail('Неверный номер столбца.');
    if(new Set(chosen.map(k=>map[k])).size!==chosen.length)fail('Один столбец выбран для разных полей. Проверьте сопоставление.');
    if(!native && h.some(x=>['transaction_sum','сумма транзакции','transaction_id','id транзакции'].includes(norm(x))))fail('Это детализация транзакций, а не готовый реестр. Для «Перечислено на ваш счёт» включите отдельный режим; иначе подготовьте по одной строке на поручение.');
    if(aliases.paid.includes(norm(h[map.date])) || /(^дата операции$|^дата списания$|transaction_date|^дата транзакции$)/.test(norm(h[map.date])))fail('Выбрана не дата документа. Дата операции или зачисления не подходит для ключа.');
    if(/(^расход$|^дебет$|^списано$|сумма комиссии|сумма транзакции|transaction_sum|сумма удержания)/.test(norm(h[map.amt])))fail('Нужна фактически отправленная / поступившая сумма поручения, не расход или сумма транзакции.');
    if(native){
      const strict = {
        id:['bank_order_id','номер платежного поручения'], date:['bank_order_date','дата платежного поручения'],
        amt:['bank_order_sum','сумма платежного поручения или удерживаемая за услуги сумма'],tx:aliases.tx,inn:aliases.inn
      };
      for(const k of needed)if(!strict[k].includes(norm(h[map[k]])))fail('Для листа Маркета нужен документированный столбец «'+roles[k]+'». Или перейдите в готовый реестр.');
    }
    const inns=new Set(),contracts=new Set(),contract=guess(h,'contract');
    const out=table.rows.map(row=>{
      const v=k=>String(row.v[map[k]]??'').trim();
      const p={id:checked(row.line,roles.id,id,v('id')),date:checked(row.line,roles.date,date,v('date')),amt:checked(row.line,roles.amt,amount,v('amt')),line:row.line,paid:''};
      if(bank && map.paid>=0 && v('paid'))p.paid=checked(row.line,roles.paid,date,v('paid'));
      if(native){
        if(!isInn(v('inn')))fail('Строка '+row.line+': нужен 10- или 12-значный ИНН получателя.');
        if(!v('tx')||v('tx').length>180)fail('Строка '+row.line+': нужен непустой ID транзакции до 180 знаков.');
        p.tx=v('tx');p.inn=v('inn');inns.add(p.inn);
        if(contract>=0&&row.v[contract].trim())contracts.add(row.v[contract].trim());
      }
      return p;
    });
    if(inns.size>1||contracts.size>1)fail('На листе несколько ИНН получателей или договоров. Оставьте одного получателя и один договор.');
    return out;
  }
  function parse1c(input) {
    const ls=sourceText(input).split('\n'), first=ls.findIndex(x=>x.trim());
    if(first<0||ls[first].trim()!=='1CClientBankExchange')fail('Нет заголовка 1CClientBankExchange.');
    const header=Object.create(null),accounts=new Set(), docs=[];let current=null,balance=false,end=false;
    const used=new Set(['Номер','Дата','Сумма','ДатаПоступило','ДатаСписано','ПолучательСчет','ПлательщикИНН','ПолучательИНН','Плательщик1','Плательщик','ПлательщикСчет']);
    for(let i=first+1;i<ls.length;i++){
      const s=ls[i].trim();if(!s)continue;
      if(end)fail('Строка '+(i+1)+': данные после КонецФайла.');
      if(s==='КонецФайла'){if(current||balance)fail('Строка '+(i+1)+': перед КонецФайла не закрыта секция.');end=true;continue;}
      if(s==='СекцияРасчСчет'){if(current||balance)fail('Строка '+(i+1)+': вложенная секция.');balance=true;continue;}
      if(s==='КонецРасчСчет'){if(!balance)fail('Строка '+(i+1)+': нет секции счёта.');balance=false;continue;}
      if(s==='КонецДокумента'){if(!current)fail('Строка '+(i+1)+': нет открытого документа.');docs.push(current);current=null;if(docs.length>ROW_LIMIT)fail('Больше '+ROW_LIMIT+' документов. Разделите период.');continue;}
      const pos=s.indexOf('=');if(pos<1)fail('Строка '+(i+1)+': не распознано поле формата 1С.');
      const k=s.slice(0,pos).trim(),v=s.slice(pos+1).trim();
      if(k==='СекцияДокумент'){if(current||balance)fail('Строка '+(i+1)+': вложенный документ.');current={type:v,line:i+1,v:Object.create(null)};continue;}
      if(current){if(used.has(k)){if(Object.hasOwn(current.v,k))fail('Строка '+(i+1)+': повтор реквизита '+k+'.');current.v[k]=v;}}
      else if(!balance){
        if(k==='РасчСчет'){if(!/^\d{20}$/.test(v))fail('Строка '+(i+1)+': неверный расчётный счёт в заголовке.');accounts.add(v);}
        else if(['ВерсияФормата','Кодировка','ДатаНачала','ДатаКонца'].includes(k)){
          if(Object.hasOwn(header,k))fail('Строка '+(i+1)+': повтор поля заголовка '+k+'.');header[k]=v;
        }
      }
    }
    if(!end||current||balance)fail('Выписка обрезана: нужен КонецФайла и закрытые секции.');
    if(header['ВерсияФормата']!=='1.03')fail('Поддерживается узкий TXT 1С версии 1.03. Для другой версии подготовьте таблицу.');
    if(!/^(windows|utf-?8)$/i.test(header['Кодировка']||''))fail('Нужна кодировка Windows-1251 или UTF-8. DOS/другие форматы преобразуйте в таблицу.');
    if(!accounts.size)fail('Нет РасчСчет в заголовке выписки.');
    const rub=[...accounts].filter(s=>['810','643'].includes(s.slice(5,8)));
    if(!rub.length)fail('В заголовке нет поддерживаемого рублёвого счёта (810/643).');
    const period=['ДатаНачала','ДатаКонца'].map(k=>checked(first+1,k,date,header[k]));
    if(period[0]>period[1])fail('Дата начала выписки позже даты конца.');
    return {docs,accounts:rub,period};
  }
  function oneCView(data, account) {
    if(!data.accounts.includes(account))fail('Выберите счёт получателя из заголовка выписки.');
    const stats={otherType:0,noCredit:0,otherAccount:0,otherPayer:0},payers=new Map(),rows=[];
    for(const d of data.docs){
      if(d.type.toLowerCase().replace(/ё/g,'е')!=='платежное поручение'){stats.otherType++;continue;}
      if(!d.v['ДатаПоступило']){stats.noCredit++;continue;}
      if(!/^\d{20}$/.test(d.v['ПолучательСчет']||''))fail('Секция со строки '+d.line+': у входящего поручения нет счёта получателя; подготовьте отфильтрованную таблицу.');
      if(d.v['ПолучательСчет']!==account){stats.otherAccount++;continue;}
      const inn=d.v['ПлательщикИНН']||'';
      if(!isInn(inn))fail('Секция со строки '+d.line+': у входящего поручения нет надёжного ИНН плательщика. Чтобы не потерять строку, сверьтесь с банком и используйте подготовленную таблицу.');
      if(!payers.has(inn))payers.set(inn,{inn,name:d.v['Плательщик1']||d.v['Плательщик']||'',count:0});
      payers.get(inn).count++;rows.push(d);
    }
    return {rows,stats,payers};
  }
  function oneCRows(data,account,payer){
    const view=oneCView(data,account);
    if(payer!=='none' && !view.payers.has(payer))fail('Выберите подтверждённый ИНН плательщика или явно укажите, что его нет.');
    const seenInn=new Set();
    const rows=view.rows.filter(d=>{const keep=d.v['ПлательщикИНН']===payer;if(!keep)view.stats.otherPayer++;return keep;}).map(d=>{
      const field=(k,f)=>checked(d.line,k,f,d.v[k]);
      const rec=d.v['ПолучательИНН']||'';
      if(rec){if(!isInn(rec))fail('Секция со строки '+d.line+': некорректный ИНН получателя.');seenInn.add(rec);}
      const paid=field('ДатаПоступило',date);
      if(paid<data.period[0]||paid>data.period[1])fail('Секция со строки '+d.line+': дата зачисления вне интервала выписки.');
      return {id:field('Номер',id),date:field('Дата',date),amt:field('Сумма',amount),paid,inn:rec,line:d.line};
    });
    if(seenInn.size>1)fail('У выбранного счёта разные ИНН получателей. Проверьте исходную выписку.');
    return {rows,stats:view.stats,recipient:[...seenInn][0]||''};
  }
  const key=r=>r.date+'|'+r.id;
  const titles={match:'Совпало',different:'Разные суммы',reportOnly:'Только в реестре',bankOnly:'Только в банке',ambiguous:'Неоднозначно'};
  const advice={
    match:'Дата и номер документа совпали, суммы равны до копейки.',
    different:'Сверьте платёжное поручение в кабинете и выписке. Проверьте сумму самого поручения, а не заказа или удержания.',
    reportOnly:'Проверьте соседние дни выписки, счёт, ИНН отправителя и статус выплаты. Отсутствие пары не означает недоплату.',
    bankOnly:'Сверьте отправителя и назначение, соседний отчётный период и договор. Не подбирайте поручение только по сумме.',
    ambiguous:'Проверьте исходные строки; одинаковый ключ не гарантирует, что это одна выплата. Строки не сложены и не зачтены.'
  };
  function reconcile(left,right,native=false){
    if(!left.length&&!right.length)fail('Нет ни одного поручения ни в одном источнике.');
    const groups=new Map(), txOwner=new Map(), repeatedTx=new Set();
    function add(row,side){
      const k=key(row);if(!groups.has(k))groups.set(k,{key:k,id:row.id,date:row.date,L:[],B:[]});
      groups.get(k)[side].push(row);
      if(native&&side==='L'){
        if(txOwner.has(row.tx)){repeatedTx.add(k);repeatedTx.add(txOwner.get(row.tx));}else txOwner.set(row.tx,k);
      }
    }
    left.forEach(r=>add(r,'L'));right.forEach(r=>add(r,'B'));
    let matched=0n, folded=0, matchedCount=0;
    for(const g of groups.values()){
      const reasons=[];
      let l=null,b=null;
      if(g.L.length){
        if(native){
          if(repeatedTx.has(g.key))reasons.push('Повтор ID транзакции в листе Маркета.');
          if(g.L.some(x=>x.amt!==g.L[0].amt))reasons.push('В строках одного поручения разные BANK_ORDER_SUM.');
          if(!reasons.length){l=g.L[0].amt;folded+=g.L.length-1;}
        }else if(g.L.length>1)reasons.push('В реестре несколько строк с одним номером и датой.');
        else l=g.L[0].amt;
      }
      if(g.B.length===1)b=g.B[0].amt;else if(g.B.length>1)reasons.push('В банке несколько документов с одним номером и датой.');
      const status=reasons.length?'ambiguous':l===null?'bankOnly':b===null?'reportOnly':l===b?'match':'different';
      Object.assign(g,{l,b,status,reason:reasons.join(' '),delta:status==='match'||status==='different'?b-l:null,hint:''});
      if(status==='match'){matchedCount++;matched+=l;}
    }
    const byId={L:new Map(),B:new Map()},byAmount={L:new Map(),B:new Map()};
    const addHint=(m,k,g)=>{if(!m.has(k))m.set(k,[]);const a=m.get(k);if(a.length<3)a.push(g);};
    for(const g of groups.values()){
      const side=g.status==='reportOnly'?'L':g.status==='bankOnly'?'B':'';
      if(side){addHint(byId[side],g.id,g);addHint(byAmount[side],side==='L'?g.l:g.b,g);}
    }
    for(const g of groups.values()){
      const opp=g.status==='reportOnly'?'B':g.status==='bankOnly'?'L':'';
      if(!opp)continue;
      const candidates=byId[opp].get(g.id)||byAmount[opp].get(opp==='B'?g.l:g.b);
      if(candidates?.length){const c=candidates[0];g.hint=(c.id===g.id?'Такой номер, но другая дата':'Такая сумма, но другие реквизиты')+': № '+c.id+' от '+ruDate(c.date)+'. Это подсказка, а не совпадение.';}
    }
    const rank={ambiguous:0,different:1,reportOnly:2,bankOnly:3,match:4};
    const items=[...groups.values()].sort((a,b)=>rank[a.status]-rank[b.status]||a.date.localeCompare(b.date)||a.id.length-b.id.length||a.id.localeCompare(b.id));
    return {items,matched,matchedCount,check:items.length-matchedCount,folded};
  }
  function evidence(rr,limit=3){
    if(!rr.length)return '';
    let d=rr.slice(0,limit).map(r=>'стр. '+r.line+': '+money(r.amt,true)+(r.paid?' · зач. '+ruDate(r.paid):'')).join('; ');
    if(rr.length>limit)d+='; ещё '+(rr.length-limit);return d;
  }
  function exportCSV(items) {
    const q=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
    const head=['Статус','Номер поручения','Дата поручения','Реестр, руб.','Банк, руб.','Банк минус реестр, руб.','Строки реестра','Строки банка / секции 1С','Даты зачисления','Что проверить'];
    return '\uFEFF'+[head,...items.map(g=>[
      titles[g.status],g.id,ruDate(g.date),money(g.l),money(g.b),money(g.delta),g.L.map(r=>r.line).join(' / '),
      g.B.map(r=>r.line).join(' / '),[...new Set(g.B.map(r=>ruDate(r.paid)).filter(Boolean))].join(' / '),
      [g.reason,g.hint,advice[g.status]].filter(Boolean).join(' ')
    ])].map(row=>row.map(q).join(';')).join('\r\n')+'\r\n';
  }
  return {LIMIT,ROW_LIMIT,csv,norm,guess,roles,amount,date,id,money,ruDate,parseTable,parse1c,oneCView,oneCRows,reconcile,evidence,exportCSV,titles,advice};
})();
