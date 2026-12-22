/* Minimal offline OOXML reader, not a general spreadsheet engine.
   We only read the named worksheet and require the documented columns. */
const PaidWorkbook = (() => {
  'use strict';
  const fail=m=>{throw new Error(m);};
  const MAX_XML=16*1024*1024, MAX_TOTAL=32*1024*1024;
  const crcTable=Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=c&1?(c>>>1)^0xEDB88320:c>>>1;return c>>>0;});
  function crc(bytes){let c=-1;for(const b of bytes)c=(c>>>8)^crcTable[(c^b)&255];return (c^-1)>>>0;}
  function zip(buf){
    const bytes=buf instanceof Uint8Array?buf:new Uint8Array(buf);
    if(bytes.length>Ledger.LIMIT)fail('Книга больше 8 МиБ.');
    const dv=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    const u16=i=>dv.getUint16(i,true),u32=i=>dv.getUint32(i,true);
    const decoder=new TextDecoder('utf-8'), names=new Map();let total=0,end=-1;
    for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--)if(u32(i)===0x06054b50 && i+22+u16(i+20)===bytes.length){end=i;break;}
    if(end<0||u16(end+4)||u16(end+6)||u16(end+8)!==u16(end+10))fail('Не распознана обычная цельная книга XLSX.');
    let at=u32(end+16);const entries=u16(end+10),boundary=at+u32(end+12);
    if(entries>1500||boundary>end)fail('Не поддерживается такая структура XLSX.');
    for(let i=0;i<entries;i++){
      if(at+46>boundary||u32(at)!==0x02014b50)fail('Повреждён каталог XLSX.');
      const n=u16(at+28),extra=u16(at+30),comment=u16(at+32),next=at+46+n+extra+comment;
      if(next>boundary)fail('Обрезан каталог XLSX.');
      const name=decoder.decode(bytes.subarray(at+46,at+46+n));
      if(names.has(name))fail('В XLSX есть повтор пути внутри книги.');
      names.set(name,{flag:u16(at+8),method:u16(at+10),crc:u32(at+16),size:u32(at+20),raw:u32(at+24),local:u32(at+42)});
      at=next;
    }
    async function read(name){
      const f=names.get(name);
      if(!f)fail('В книге нет ожидаемой части: '+name);
      if(f.flag&1)fail('Защищённые паролем книги не поддерживаются.');
      if(f.raw>MAX_XML || (total+=f.raw)>MAX_TOTAL)fail('Распакованный XML слишком велик. Скопируйте нужные столбцы.');
      if(f.local+30>boundary||u32(f.local)!==0x04034b50)fail('Повреждён заголовок части XLSX.');
      const pos=f.local+30+u16(f.local+26)+u16(f.local+28);
      if(pos+f.size>boundary||decoder.decode(bytes.subarray(f.local+30,f.local+30+u16(f.local+26)))!==name)fail('Повреждено содержимое XLSX.');
      let out;
      if(f.method===0)out=bytes.subarray(pos,pos+f.size);
      else if(f.method===8){
        if(!globalThis.DecompressionStream)fail('Этот браузер не умеет распаковывать XLSX. Скопируйте ячейки или откройте в современном Chrome/Edge.');
        let reader;
        try{reader=new Blob([bytes.subarray(pos,pos+f.size)]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();}
        catch{fail('Нет распаковки XLSX в браузере. Вставьте ячейки или используйте CSV.');}
        out=new Uint8Array(f.raw);let written=0;
        for(;;){const {done,value}=await reader.read();if(done)break;if(written+value.length>f.raw){await reader.cancel();fail('Некорректный распакованный размер XLSX.');}out.set(value,written);written+=value.length;}
        if(written!==f.raw)fail('Неполная распаковка XLSX.');
      }else fail('Метод сжатия XLSX не поддерживается.');
      if(out.length!==f.raw || crc(out)!==f.crc)fail('Контроль целостности XLSX не пройден. Скачайте книгу повторно.');
      return new TextDecoder('utf-8',{fatal:true}).decode(out);
    }
    return {read,has:name=>names.has(name)};
  }
  function xml(s){
    if(/<!DOCTYPE|<!ENTITY/i.test(s))fail('Декларации DTD/ENTITY в этой книге не поддерживаются.');
    const x=new DOMParser().parseFromString(s,'application/xml');
    if(x.getElementsByTagNameNS('*','parsererror').length)fail('Не удалось разобрать XML книги.');
    return x;
  }
  const tags=(n,tag)=>Array.from(n.getElementsByTagNameNS('*',tag));
  function rich(n){return tags(n,'t').filter(e=>e.parentElement?.localName!=='rPh').map(t=>t.textContent).join('');}
  const uniq=(h,arr)=>{const a=h.map((x,i)=>arr.includes(Ledger.norm(x))?i:-1).filter(i=>i>=0);return a.length===1?a[0]:-1;};
  function serial(t,mac){
    if(!/^\d+(?:\.0+)?$/.test(t))return t;
    const n=Number(t);
    if(!Number.isInteger(n)||n<0||n>109573||(!mac&&(n===0||n===60)))fail('Неверная серийная дата Excel.');
    const base=mac?Date.UTC(1904,0,1):(n<60?Date.UTC(1899,11,31):Date.UTC(1899,11,30));
    return new Date(base+n*86400000).toISOString().slice(0,10);
  }
  async function read(buf){
    const archive=zip(buf), wb=xml(await archive.read('xl/workbook.xml'));
    const sheets=tags(wb,'sheet').filter(x=>Ledger.norm(x.getAttribute('name'))==='перечислено на ваш счет');
    if(sheets.length!==1)fail('В XLSX нужен один лист «Перечислено на ваш счёт». Соседние листы и другие отчёты не читаются.');
    const rid=sheets[0].getAttribute('r:id')||sheets[0].getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id');
    const rel=tags(xml(await archive.read('xl/_rels/workbook.xml.rels')),'Relationship').find(r=>r.getAttribute('Id')===rid);
    if(!rel||rel.getAttribute('TargetMode')==='External')fail('Нет локальной связи с листом.');
    let path=rel.getAttribute('Target')||'';
    path=path.startsWith('/')?path.slice(1):'xl/'+path.replace(/^\.\//,'');
    if(!/^xl\/worksheets\/[^/\\]+\.xml$/.test(path))fail('Нестандартное расположение листа. Вместо книги вставьте нужные столбцы.');
    const ws=xml(await archive.read(path));
    const cells=tags(ws,'sheetData')[0];if(!cells)fail('В листе нет данных.');
    const rows=tags(cells,'row');
    if(rows.length>Ledger.ROW_LIMIT+41)fail('Больше 20 000 строк данных.');
    const hasShared=rows.some(r=>Array.from(r.children).some(c=>c.localName==='c'&&c.getAttribute('t')==='s'));
    const shared=hasShared?tags(xml(await archive.read('xl/sharedStrings.xml')),'si').map(rich):[];
    const mac=['1','true'].includes(tags(wb,'workbookPr')[0]?.getAttribute('date1904'));
    let header=null,map=null;const out=[];let lastLine=0;
    for(const row of rows){
      const line=Number(row.getAttribute('r')||lastLine+1);
      if(!Number.isInteger(line)||line<=lastLine||line>1048576)fail('Непоследовательные номера строк XLSX.');
      lastLine=line;
      const v=[],formula=new Set(),numeric=new Set(),used=new Set();
      for(const c of Array.from(row.children).filter(a=>a.localName==='c')){
        const match=(c.getAttribute('r')||'').match(/^([A-Z]+)(\d+)$/);
        if(!match||+match[2]!==line)fail('Не распознан адрес ячейки XLSX.');
        const col=[...match[1]].reduce((n,a)=>n*26+a.charCodeAt(0)-64,0)-1;
        const sval=tags(c,'v')[0]?.textContent??'', inline=tags(c,'is')[0];
        if(!sval&&!inline&&!tags(c,'f').length)continue; // formatted blank
        if(col>79)fail('В заполненной части листа больше 80 столбцов.');
        if(used.has(col))fail('Два значения в одной ячейке XLSX.');used.add(col);
        const t=c.getAttribute('t')||'n';
        if(tags(c,'f').length)formula.add(col);
        if(t==='s'){
          if(!/^\d+$/.test(sval) || Number(sval)>=shared.length)fail('Повреждена ссылка на строку XLSX.');
          v[col]=shared[Number(sval)];
        }else if(t==='inlineStr')v[col]=inline?rich(inline):'';
        else{v[col]=sval;if(t==='n')numeric.add(col);}
      }
      if(!used.size)continue;
      if(!header){
        if(line>40)fail('Не найдена строка заголовков в первых 40 строках листа.');
        const h=Array.from({length:v.length},(_,i)=>v[i]||'');
        const id=uniq(h,['bank_order_id','номер платежного поручения']), date=uniq(h,['bank_order_date','дата платежного поручения']), amt=uniq(h,['bank_order_sum','сумма платежного поручения или удерживаемая за услуги сумма']), tx=Ledger.guess(h,'tx'), inn=Ledger.guess(h,'inn');
        if([id,date,amt,tx,inn].some(x=>x<0))continue;
        header=h;map={id,date,amt,tx,inn};continue;
      }
      for(const c of Object.values(map))if(formula.has(c))fail('Строка '+line+': формула вместо исходного поля поручения. Сверьте значение и вставьте его как текст.');
      const fields=Array.from({length:header.length},(_,i)=>v[i]??'');
      if(numeric.has(map.date))fields[map.date]=serial(fields[map.date],mac);
      out.push({line,v:fields});
      if(out.length>Ledger.ROW_LIMIT)fail('Больше 20 000 строк данных.');
    }
    if(!header)fail('В листе не найдены ID транзакции, ИНН, номер, дата и сумма поручения с документированными названиями.');
    return {header,rows:out,delim:null,fromXlsx:true};
  }
  return {read,serial};
})();
