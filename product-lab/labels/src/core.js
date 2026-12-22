/* Тираж.Сверка · 0.1.0; offline audit core. No browser APIs in this module. */
"use strict";
const AuditCore = (() => {
  const limits = Object.freeze({rows:200, files:100, pages:200, file:25*1024*1024, total:150*1024*1024, csv:512*1024, side:2800, pixels:40e6});
  const required = ['file','sku','ean'];
  const aliases = {file:['файл','имя файла','макет','file','filename'],page:['страница','стр','page'],sku:['артикул','sku'],ean:['ean13','ean-13','ean','gtin13','gtin-13','штрихкод','штрих-код'],name:['вариант','название','name','variant']};
  const key = s => String(s).normalize('NFC').trim().toLowerCase();
  const addr = (f,p) => key(f)+'\u0000'+p;
  const validEAN = s => /^\d{13}$/.test(s) && [...s].reduce((n,c,i)=>n+(c.charCodeAt(0)-48)*(i%2?3:1),0)%10===0;
  function csvRows(s, sep) {
    const rows=[]; let fields=[], field='', quoted=false, after=false, line=1, start=1;
    const finish=()=>{fields.push(field); if(fields.some(t=>t.trim()!==''))rows.push({line:start,fields}); field='';fields=[]; after=false;};
    for(let i=0;i<s.length;i++){
      const c=s[i];
      if(quoted){
        if(c==='"'){if(s[i+1]==='"'){field+='"';i++;}else {quoted=false;after=true;}}
        else {field+=c;if(c==='\n')line++;}
      }else if(c===sep){fields.push(field);field='';after=false;}
      else if(c==='\n'||c==='\r'){if(c==='\r'&&s[i+1]==='\n')i++;finish();line++;start=line;}
      else if(c==='"'){if(field!==''||after)throw new Error('Строка '+line+': неожиданная кавычка.');quoted=true;}
      else if(after){if(c!==' ')throw new Error('Строка '+line+': после кавычек должен быть разделитель.');}
      else field+=c;
    }
    if(quoted)throw new Error('Строка '+start+': поле в кавычках не закрыто.');
    finish();return rows;
  }
  function parseManifest(input){
    let s=String(input).replace(/^\uFEFF/,'');
    if(!s.trim())throw new Error('Добавьте эталонную таблицу: CSV или строки из Excel с заголовками.');
    if(s.length>limits.csv)throw new Error('Таблица больше 512 КиБ. Разделите заказ.');
    const head=s.trimStart().split(/\r?\n/)[0];
    const counts=new Map([[';',0],[',',0],['\t',0]]);let inQ=false;
    for(let i=0;i<head.length;i++){if(head[i]==='"'){if(inQ&&head[i+1]==='"')i++;else inQ=!inQ;}else if(!inQ&&counts.has(head[i]))counts.set(head[i],counts.get(head[i])+1);}
    const sep=[...counts].sort((a,b)=>b[1]-a[1])[0][0];
    const raw=csvRows(s,sep);
    if(raw.length<2)throw new Error('Нужны заголовки и хотя бы одна строка данных.');
    if(raw.length-1>limits.rows)throw new Error('Не более '+limits.rows+' строк за сверку. Разделите заказ.');
    const headers=raw[0].fields.map(key), cols={};
    for(const [k,names] of Object.entries(aliases)){
      const matches=headers.flatMap((h,i)=>names.includes(h)?[i]:[]);
      if(matches.length>1)throw new Error('Дважды задан столбец «'+names[0]+'».');
      if(matches.length)cols[k]=matches[0];
    }
    const missing=required.filter(k=>!(k in cols)).map(k=>aliases[k][0]);
    if(missing.length)throw new Error('Нет обязательных столбцов: '+missing.join(', ')+'. Нужны файл, артикул и ean13.');
    const err=[], rows=[], addresses=new Map(), codes=new Map(), skus=new Map();
    const add=(line,msg)=>err.push('Строка '+line+': '+msg);
    for(const {line,fields} of raw.slice(1)){
      if(fields.length!==headers.length){add(line,'число ячеек не совпадает с заголовком.');continue;}
      const val=k=>cols[k]==null?'':fields[cols[k]].trim().normalize('NFC');
      const file=val('file'), sku=val('sku'), ean=val('ean'), name=val('name'), p=val('page'), page=p===''?1:Number(p);
      if(!file || /[\\/\u0000-\u001F]/.test(file) || !/\.(pdf|png|jpe?g)$/i.test(file))add(line,'укажите имя PDF/PNG/JPEG с расширением, без пути к папке.');
      if(p!==''&&!/^\d+$/.test(p)||!Number.isSafeInteger(page)||page<1||page>limits.pages)add(line,'страница должна быть целым числом от 1 до '+limits.pages+'.');
      if(/\.(png|jpe?g)$/i.test(file)&&page!==1)add(line,'у изображения есть только страница 1.');
      if(!sku||sku.length>200||/[\u0000-\u001F]/.test(sku))add(line,'артикул пуст, длиннее 200 символов или содержит управляющий знак.');
      if(name.length>250)add(line,'название длиннее 250 символов.');
      if(!/^\d{13}$/.test(ean))add(line,'EAN должен состоять ровно из 13 цифр. Верните ведущие нули из первоисточника, не дополняйте номер наугад.');
      else if(!validEAN(ean))add(line,'не сходится контрольная цифра EAN '+ean+'. Проверьте первоисточник.');
      const a=addr(file,page); if(addresses.has(a))add(line,'этот файл и страница уже назначены в строке '+addresses.get(a)+'.');else addresses.set(a,line);
      const sk=sku.normalize('NFC');
      if(codes.has(ean)&&codes.get(ean)!==sk)add(line,'тот же EAN задан разным артикулам; в этой ведомости у варианта должен быть один код.');
      if(skus.has(sk)&&skus.get(sk)!==ean)add(line,'один артикул связан с разными EAN. Разделите варианты или исправьте эталон.');
      codes.set(ean,sk);skus.set(sk,ean);rows.push({file,page,sku,ean,name,line});
    }
    if(err.length)throw new Error(err.slice(0,8).join('\n')+(err.length>8?'\nЕщё замечаний: '+(err.length-8):''));
    return rows;
  }
  const statuses={match:'Совпал код',mismatch:'Чужой код',multiple:'Несколько кодов',unreadable:'Не прочитан',unsupported:'Другая символика',invalid:'Ошибка чтения',missing:'Нет файла',missingpage:'Нет страницы',unmapped:'Нет в ведомости',docerror:'Файл не обработан'};
  function classify(reads,expected){
    if(!reads.length)return {status:'unreadable',actual:'',reason:'EAN/UPC не обнаружен. Перепроверьте экспорт и реальный образец; отсутствие чтения не доказывает отсутствие кода.'};
    const normalize=r=>{const t=String(r.text||'');if(r.format==='UPCA'&&/^\d{12}$/.test(t))return '0'+t;return t;};
    const actual=reads.map(normalize).filter(Boolean).join(' | ');
    if(reads.length>1)return {status:'multiple',actual,reason:'Обнаружено символов EAN/UPC: '+reads.length+'. Нужен отдельный макет с одним товарным кодом; выбор «подходящего» не выполнялся.'};
    const r=reads[0], e=normalize(r);
    if(!r.isValid||r.error)return {status:'invalid',actual,reason:'Декодер вернул ошибку чтения символа. Код не принят; проверьте исходник и контрольный образец.'};
    if(!['EAN13','UPCA','ISBN'].includes(r.format))return {status:'unsupported',actual,reason:'Прочитан '+r.format+', а эту ведомость сверяем только с EAN‑13 (и эквивалентным UPC‑A с начальным 0).'};
    if(!validEAN(e))return {status:'invalid',actual,reason:'В прочитанном значении не 13 цифр или не сходится контрольная цифра. Сверьте вручную.'};
    if(e!==expected)return {status:'mismatch',actual:e,reason:'У изображения полос другое значение. Исправьте макет или согласованную привязку и повторите сверку.'};
    return {status:'match',actual:e,reason:r.format==='UPCA'?'UPC‑A представлен как EAN‑13 с начальным нулём; значение совпало с ведомостью.':'Значение прочитанных полос совпало с эталоном этой страницы.'};
  }
  function annotate(rows){
    const byExpected=new Map();for(const r of rows)if(r.ean){if(!byExpected.has(r.ean))byExpected.set(r.ean,[]);byExpected.get(r.ean).push(r);}
    for(const r of rows)if(r.status==='mismatch'){
      const targets=byExpected.get(r.actual)||[];
      const reverse=targets.find(t=>t.status==='mismatch'&&t.actual===r.ean);
      if(reverse)r.reason='Взаимная подмена: здесь код артикула «'+reverse.sku+'», а в его макете прочитан код «'+r.sku+'». Сверьте оба исходника.';
      else if(targets.length)r.reason='Прочитан код, назначенный в этой ведомости артикулу «'+targets[0].sku+'». Проверьте привязку и экспорт.';
    }return rows;
  }
  // Prefix potentially executable spreadsheet cells; do not generate ="…" formulas for EAN.
  function csvCell(v){let s=String(v??'');if(/^[\s\uFEFF]*[=+@-]/u.test(s)||/^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';}
  const tableCSV=table=>'\uFEFF'+table.map(row=>row.map(csvCell).join(';')).join('\r\n')+'\r\n';
  return {limits,key,addr,validEAN,parseManifest,statuses,classify,annotate,tableCSV};
})();
