/* Release Sheet. Pure scanner; usable in a classic browser script or Node. */
(function(root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ReleaseSheet = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function() {
  'use strict';
  const LIMIT = Object.freeze({selected:3000, docs:600, file:2*1024*1024, total:32*1024*1024, rows:6000, json:16*1024*1024});
  const STATES = Object.freeze(['Не решено','На правку','Оставить','Уточнить']);
  const PRIOR = Object.freeze(['Сначала','Сверить','Справочно']);
  const EXT = /\.(html?|md|markdown|txt)$/i;
  const snapType = 'release-sheet/v1';
  const flat = x => String(x).replace(/\s+/gu,' ').trim();
  const lower = x => x.toLowerCase();
  const rxEsc = s => s.replace(/[.*+?^\x24{}()|[\]\\]/g,'\\$&');
  function settings(s) {
    const p = flat(s.product || ''), old = String(s.old || '').trim(), next = String(s.next || '').trim();
    if (p.length > 100) throw Error('Название продукта длиннее 100 знаков.');
    const pattern = /^v?[0-9][a-z0-9._+-]{0,39}$/i;
    if (!pattern.test(old) || !pattern.test(next)) throw Error('Укажите старый и новый номера, например 2021 и 11 или 0.1.0-dev и 1.0.0. До 40 знаков, без пробелов.');
    if (lower(old) === lower(next)) throw Error('Старый и новый номера совпадают. Укажите переход между разными версиями.');
    return {product:p, old, next};
  }
  const sameRules = (a,b) => a && b && lower(a.product)===lower(b.product) && lower(a.old)===lower(b.old) && lower(a.next)===lower(b.next);
  function decode(data, mode) {
    const b = data instanceof Uint8Array ? data : new Uint8Array(data);
    let enc = mode === '1251' ? 'windows-1251' : 'utf-8';
    if (b[0]===0xff && b[1]===0xfe) enc='utf-16le';
    else if (b[0]===0xfe && b[1]===0xff) enc='utf-16be';
    else if (b[0]===0xef && b[1]===0xbb && b[2]===0xbf) enc='utf-8';
    let value;
    try { value = new TextDecoder(enc,{fatal:true}).decode(b); }
    catch(_) { throw Error('Не прочитана кодировка. Для старой русской справки попробуйте Windows-1251.'); }
    if (/[\u0000-\u0008\u000e-\u001a]/u.test(value)) throw Error('Двоичные данные или неподдерживаемая кодировка.');
    return {text:value.replace(/\r\n?/g,'\n').replace(/^\uFEFF/,''), encoding:enc};
  }
  const isAlphaNum = ch => !!ch && /[\p{L}\p{N}]/u.test(ch);
  function eachHit(text, old, visit) {
    // RegExp scans the original string, so offsets are correct even if Unicode lowercasing changes length.
    const re = new RegExp(rxEsc(old),'gi');
    for (let m; (m=re.exec(text)); ) {
      const i=m.index, j=i+m[0].length, pre=text[i-1] || '', post=text[j] || '';
      const vprefix = /^[0-9]/.test(old) && /^v$/i.test(pre) && !isAlphaNum(text[i-2]);
      if ((isAlphaNum(pre) && !vprefix) || isAlphaNum(post)) continue;
      // Preserve common calendar years while rejecting version fragments such as 1.2.2021.
      const year=/^(?:19|20)\d{2}$/.test(m[0]), left=text.slice(Math.max(0,i-26),i), right=text.slice(j,j+12);
      const fullDateLeft=year&&/(?:^|[^\p{L}\d.])(?:0[1-9]|[12]\d|3[01])\.(?:0[1-9]|1[0-2])\.$/u.test(left);
      const fullDateRight=year&&/^\.(?:0[1-9]|1[0-2])\.(?:0[1-9]|[12]\d|3[01])(?![\d.])/u.test(right);
      if ((pre==='.' && /[0-9]/.test(text[i-2]||'') && !fullDateLeft) || (post==='.' && /[0-9]/.test(text[j+1]||'') && !fullDateRight)) continue;
      if (/^[-+](?:alpha|beta|rc|pre|snapshot|dev|build)(?:[.\-\d]|\b)/i.test(text.slice(j,j+18))) continue;
      visit(i,m[0]);
    }
  }
  function lineIndex(text) {
    const a=[0];
    for(let i=text.indexOf('\n');i>=0;i=text.indexOf('\n',i+1)) a.push(i+1);
    return a;
  }
  function position(lines,offset) {
    let lo=0, hi=lines.length;
    while(lo+1<hi) {const mid=(lo+hi)>>1;if(lines[mid]<=offset)lo=mid;else hi=mid;}
    return {line:lo+1,col:offset-lines[lo]+1};
  }
  const histPat=/(?:^|[/\s._–—:-])(?:archive[s]?|архив[а-яё]*|histor(?:y|ical)|история(?:\s+(?:версий|изменений|выпусков))?|changelog[s]?|release[ _-]?notes|журнал\s+(?:изменений|версий))(?=$|[/\s._–—:-])/iu;
  const examplePat=/(?:^|[/\s._–—:-])(?:examples?|samples?|примеры?|образец)(?=$|[/\s._–—:-])/iu;
  const compPat=/(?:совместим|обратн.{0,8}совмест|миграци|совместимость|compatibil|backward|supported versions|upgrade from)/iu;
  function classify(path, sec, text, i, match, kind, product) {
    const a=text.slice(Math.max(0,i-76),i), b=text.slice(i+match.length,i+match.length+58);
    const before=a.replace(/[*_\x60\[\]]/g,''), after=b.replace(/[*_\x60\[\]]/g,'');
    if (histPat.test(path) || sec.some(s=>histPat.test(s)))
      return ['Справочно','История','Путь или заголовок похож на архив / журнал изменений. Проверьте назначение записи.'];
    if (/^(?:19|20)\d{2}$/.test(match) && (
      /^\s*(?:год[а-яё]*\b|г\.(?:\s|$)|[-/.]\d{1,2}[-/.]\d{1,2}(?!\d))/iu.test(after) ||
      /^\s*год(?:а|у|ом|е|ы|ах)?(?:$|[^\p{L}])/iu.test(after) ||
      /(?:^|[\s.,(])(?:в|с|от|за|до|по)\s*$/iu.test(before) && /^\s*г(?:\.|\s|$)/iu.test(after) ||
      /(?:\d{1,2}[./-]\d{1,2}[./-]|[©]\s*(?:\d{4}\s*[–—-]\s*)?|copyright\s*(?:\d{4}\s*[–—-]\s*)?)$/iu.test(before)))
      return ['Справочно','Дата','Рядом признаки календарной даты или копирайта; номер релиза не установлен.'];
    if (compPat.test(sec.join(' / ')) || compPat.test(before.slice(-48)) || /(?:начиная\s+с|(?:обновлени[ея]|переход[ае]?|поддержк[аи]|импорт)\s+(?:с|из)?|(?:стар(?:ая|ой)|предыдущ(?:ая|ей))\s+верси[ия]|не\s+(?:ниже|старше)|(?:from|since)\s+(?:version\s*)?)\s*(?:[\p{L}\p{N}_.-]+\s*){0,3}$/iu.test(before))
      return ['Сверить','Совместимость','Это может быть граница поддержки или исходная версия при переходе. Не заменяйте автоматически.'];
    if (kind==='Адрес')
      return ['Сверить','Адрес','Номер есть в адресе. Назначение ссылки и доступность файла не проверялись.'];
    if (kind==='Код' || sec.some(s=>examplePat.test(s)) || examplePat.test(path))
      return ['Сверить','Код / пример','Номер в коде или примере может быть как зафиксированным значением, так и устаревшей командой.'];
    const adj = product && new RegExp(rxEsc(product)+'(?:\\s*[,:(·—–-]?\\s*(?:верс(?:ия|ии|ию)|релиз(?:а)?|version|v\\.)?\\s*[:№]?\\s*v?)$','iu').test(before);
    const headingProduct=product && sec.some(s=>lower(s).includes(lower(product)));
    const cur=/(?:текущ[а-яё]*|актуальн[а-яё]*|current|latest)\s+(?:верс[а-яё]*|version|релиз[а-яё]*)\s*[:=]?\s*v?$/iu.test(before);
    if (adj || (headingProduct && cur))
      return ['Сначала','Версия продукта',adj?'Номер стоит сразу после названия продукта. Проверьте, о текущем ли выпуске речь.':'Заголовок называет продукт, а текст называет текущую версию.'];
    return ['Сверить',kind==='Подпись'?'Подпись':'Без признака','Номер найден, но по соседнему тексту нельзя установить, что нужно менять.'];
  }
  const knownEntities={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',copy:'©',ndash:'–',mdash:'—',thinsp:' ',ensp:' ',emsp:' ',laquo:'«',raquo:'»',period:'.'};
  function fragments(raw,off,add) {
    const re=/&(#(?:\d{1,8}|[xX][\dA-Fa-f]{1,6})|[A-Za-z][A-Za-z0-9]{1,15});/g;
    let last=0;
    for(let m;(m=re.exec(raw));) {
      if(m.index>last)add(raw.slice(last,m.index),off+last,false);
      let val=knownEntities[m[1]];
      if(m[1][0]==='#') {const n = /^#x/i.test(m[1])?parseInt(m[1].slice(2),16):Number(m[1].slice(1));if(n>0&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff))val=String.fromCodePoint(n);}
      if(typeof val==='string')add(val,off+m.index,true);else add(m[0],off+m.index,false);
      last=re.lastIndex;
    }
    if(last<raw.length)add(raw.slice(last),off+last,false);
  }
  function attrs(tok) {
    const bag=Object.create(null), re=/\s+([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>]+)))?/g;
    for(let m;(m=re.exec(tok));) {
      const key=m[1].toLowerCase(); if(key in bag) continue;
      let val=m[2]??m[3]??m[4]??'';
      const k=m[0].indexOf('='), sub=k<0?m[0].length:k+1+(m[0].slice(k+1).match(/^\s*/)[0].length)+(m[2]!==undefined||m[3]!==undefined?1:0);
      bag[key]={val,pos:m.index+sub};
    }
    return bag;
  }
  const block=/^(?:address|article|aside|blockquote|br|caption|dd|div|dl|dt|fieldset|figcaption|figure|footer|form|h[1-6]|header|hr|li|main|nav|ol|p|section|table|tbody|td|th|thead|title|tr|ul|pre|code|samp)$/;
  const voidTag=/^(?:area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/;
  const rawTag=/^(?:script|style|template|noscript|textarea|svg|math)$/;
  function htmlUnits(text,emit) {
    const stack=[], suppressed=[], sections=[], pieces=[]; let txt='', head=null, p=0;
    function put(raw,off) {if(suppressed.length)return;fragments(raw,off,(s,at,fixed)=>{pieces.push({start:txt.length,at,fixed});txt+=s;});}
    function sendUnit(t,ps,kind,scope) {
      if(!t.trim())return;
      emit(t,i=>{let lo=0,hi=ps.length;while(lo+1<hi){const m=(lo+hi)>>1;if(ps[m].start<=i)lo=m;else hi=m;}const q=ps[lo];return q.at+(q.fixed?0:i-q.start);},kind,scope);
    }
    function flush(closeHeading) {
      const scope=sections.filter(Boolean), kind=head?'Заголовок':stack.some(x=>x==='pre'||x==='code'||x==='samp')?'Код':'Текст';
      if(head && closeHeading) {const h=flat(txt);sections.length=head-1;sections[head-1]=h;sendUnit(txt,pieces,kind,sections.filter(Boolean));head=null;}
      else if(!head) sendUnit(txt,pieces,kind,scope);
      else return;
      txt='';pieces.length=0;
    }
    function emitAttr(att,off,kind) {
      let val='';const ps=[];fragments(att.val,off+att.pos,(s,at,fixed)=>{ps.push({start:val.length,at,fixed});val+=s;});sendUnit(val,ps,kind,sections.filter(Boolean));
    }
    while(p<text.length) {
      const lt=text.indexOf('<',p);
      if(lt<0){put(text.slice(p),p);break;}
      if(lt>p)put(text.slice(p,lt),p);
      if(text.startsWith('<!--',lt)){const e=text.indexOf('-->',lt+4);p=e<0?text.length:e+3;continue;}
      const start=text.slice(lt,lt+96).match(/^<(\/?)([A-Za-z][\w:-]*)\b/);
      if(!start) {
        if(text.startsWith('<!',lt)||text.startsWith('<?',lt)){const end=text.indexOf('>',lt+2);p=end<0?text.length:end+1;continue;}
        put('<',lt);p=lt+1;continue;
      }
      let end=lt+start[0].length,q='';
      for(;end<text.length;end++){const c=text[end]; if(q){if(c===q)q='';}else if(c==='"'||c==="'")q=c;else if(c==='>')break;}
      if(end===text.length){put(text.slice(lt),lt);break;}
      const tok=text.slice(lt,end+1), n=start[2].toLowerCase(), close=!!start[1], isVoid=voidTag.test(n)||/\/\s*>$/.test(tok);
      p=end+1;
      if(close){
        if(suppressed.length){const at=suppressed.lastIndexOf(n);if(at>=0)suppressed.length=at;continue;}
        if(block.test(n))flush(/^h[1-6]$/.test(n)&&!!head);
        const si=stack.lastIndexOf(n);if(si>=0)stack.length=si;continue;
      }
      const atts=attrs(tok);
      if(/^(?:script|style|textarea|noscript)$/.test(n)){
        if(!isVoid){const endTag=new RegExp('</'+n+'\\s*>','gi');endTag.lastIndex=p;const m=endTag.exec(text);p=m?endTag.lastIndex:text.length;}
        continue;
      }
      if(suppressed.length||rawTag.test(n)||'hidden' in atts||String(atts['aria-hidden']?.val).toLowerCase()==='true'){
        if(!isVoid)suppressed.push(n);continue;
      }
      if(block.test(n))flush(/^h[1-6]$/.test(n)&&!!head);
      if(/^h[1-6]$/.test(n))head=Number(n.slice(1));
      if(n==='a' && atts.href)emitAttr(atts.href,lt,'Адрес');
      if((n==='a'||n==='img') && atts.title)emitAttr(atts.title,lt,'Подпись');
      if(n==='img' && atts.alt)emitAttr(atts.alt,lt,'Подпись');
      if(!isVoid)stack.push(n);
    }
    flush(!!head);
  }
  function markdownUnits(text,emit,isMd) {
    const lines=text.split('\n'), sections=[];let off=0, fence=null, comment=false;
    const fm=isMd && lines[0]?.trim()==='---' ? lines.slice(1,151).findIndex(s=>/^(?:---|\.\.\.)\s*$/.test(s)) : -1;
    for(let ln=0;ln<lines.length;ln++){
      const line=lines[ln], pos=off;off+=line.length+1;
      if(fm>=0&&ln<=fm+1)continue;
      if(!isMd){emit(line,i=>pos+i,'Текст',[]);continue;}
      const f=line.match(/^ {0,3}(\x60{3,}|~{3,})(.*)$/);
      if(f&&!comment){
        if(!fence){fence=f[1];continue;}
        if(f[1][0]===fence[0]&&f[1].length>=fence.length&&!f[2].trim()){fence=null;continue;}
      }
      if(fence || (!comment&&/^(?: {4}|\t)/.test(line))){emit(line,i=>pos+i,'Код',sections.filter(Boolean));continue;}
      // Replace comments by spaces of the same length so offsets remain source positions.
      let visible=line, start=0;
      if(comment){const e=line.indexOf('-->');if(e<0)continue;visible=' '.repeat(e+3)+line.slice(e+3);start=e+3;comment=false;}
      for(let b;(b=visible.indexOf('<!--',start))>=0;){const e=visible.indexOf('-->',b+4);
        if(e<0){visible=visible.slice(0,b)+' '.repeat(visible.length-b);comment=true;break;}
        visible=visible.slice(0,b)+' '.repeat(e+3-b)+visible.slice(e+3);start=e+3;}
      const h=visible.match(/^ {0,3}(#{1,6})(?:\s+|$)(.*)$/);
      if(h){sections.length=h[1].length-1;sections[h[1].length-1]=flat(h[2].replace(/\s+#+$/,''));}
      const spans=[];
      const code=/(\x60+)([^\x60]*?)\1/g, link=/\]\(\s*<?([^\s)>]+)>?/g, ref=/^\s*\[[^\]]+\]:\s*<?([^\s>]+)>?/g;
      for(let m;(m=code.exec(visible));)spans.push([m.index,m.index+m[0].length,'Код']);
      for(const r of [link,ref]) for(let m;(m=r.exec(visible));){const begin=m.index+m[0].lastIndexOf(m[1]);spans.push([begin,begin+m[1].length,'Адрес']);}
      emit(visible,i=>pos+i,i=>spans.find(s=>s[0]<=i&&i<s[1])?.[2]||(h?'Заголовок':'Текст'),sections.filter(Boolean));
    }
  }
  function scanFile(path, text, rules, available=LIMIT.rows) {
    const lines=lineIndex(text), rows=[], isHtml=/\.html?$/i.test(path);
    function unit(unitText,at,kind,sec) {
      eachHit(unitText,rules.old,(i,m)=>{
        if(rows.length>=available)throw Error('Больше '+LIMIT.rows+' совпадений. Выберите меньшую папку или более точный номер; неполный отчёт не создан.');
        const actual=typeof kind==='function'?kind(i):kind,loc=position(lines,at(i));
        const [priority,type,why]=classify(path,sec,unitText,i,m,actual,rules.product);
        // Full normalized context, not a hash and not a line number. Long/duplicate contexts are not reused.
        const locLeft=unitText.slice(Math.max(0,i-640),i), locRight=unitText.slice(i+m.length,i+m.length+640);
        const left=flat(locLeft),right=flat(locRight), secFull=sec.join(' › '), section=secFull.slice(0,240);
        const reusable=unitText.length<=640 && secFull.length<=240 && path.length<=512;
        const rawKey=JSON.stringify([path,section,actual,left.slice(-320),m,right.slice(0,320),i>320||unitText.length-i-m.length>320?':wide':'']);
        const key=rawKey.length>2000?rawKey.slice(0,2000)+':long':rawKey;
        const exact=reusable && rawKey.length<=2000 && i<=320 && unitText.length-i-m.length<=320;
        const before=(left.length>65?'…':'')+left.slice(-65)+(locLeft.length && /\s/u.test(locLeft.slice(-1))?' ':'');
        const after=(locRight.length && /\s/u.test(locRight[0])?' ':'')+right.slice(0,82)+(right.length>82?'…':'');
        rows.push({path, ...loc, section, sourceKind:actual, priority, type, why, before, match:m, after, key, reusable:exact, decision:STATES[0], note:'', delta:'Без сравнения'});
      });
    }
    if(isHtml)htmlUnits(text,unit);else markdownUnits(text,unit,/\.(md|markdown)$/i.test(path));
    return {rows,lines};
  }
  const excerpt=r=>r.before+r.match+r.after;
  function snapshot(report) {
    return {format:snapType, rules:report.rules, created:new Date().toISOString(), rows:report.rows.map(r=>({
      key:r.key,path:r.path,line:r.line,col:r.col,section:r.section,sourceKind:r.sourceKind,priority:r.priority,type:r.type,
      excerpt:excerpt(r),decision:r.decision,note:r.note,reusable:r.reusable
    }))};
  }
  function parseSnapshot(value) {
    const o=typeof value==='string'?JSON.parse(value.replace(/^\uFEFF/,'')):value;
    if(!o||o.format!==snapType||!o.rules||!Array.isArray(o.rows)||o.rows.length>LIMIT.rows)throw Error('Это не лист решений «Релизного листа» v1.');
    const rules=settings(o.rules);
    const str=(s,max)=>typeof s==='string'&&s.length<=max;
    for(const r of o.rows) {
      if(!r||!str(r.key,2100)||!str(r.path,850)||!Number.isInteger(r.line)||r.line<1||!Number.isInteger(r.col)||r.col<1||
       !str(r.section,240)||!str(r.sourceKind,35)||!PRIOR.includes(r.priority)||!str(r.type,45)||!str(r.excerpt,220)||
       !STATES.includes(r.decision)||!str(r.note,220)||typeof r.reusable!=='boolean')throw Error('Лист решений повреждён или имеет неподдерживаемый формат.');
    }
    return {rules,rows:o.rows};
  }
  function compare(report,baseline,keepLocal=false) {
    if(!sameRules(baseline.rules,report.rules)) throw Error('Другой переход: название продукта и оба номера в JSON должны совпадать с проверкой.');
    const old=new Map(), current=new Map();
    for(const r of baseline.rows){const group=old.get(r.key)||[];group.push(r);old.set(r.key,group);}
    for(const r of report.rows)current.set(r.key,(current.get(r.key)||0)+1);
    const covered=new Set(report.inventory.filter(x=>x.status==='Прочитан').map(x=>x.path)), taken=new Set();
    for(const r of report.rows) {
      const list=old.get(r.key)||[], preserved=keepLocal && (r.decision!==STATES[0] || !!r.note);
      const safe=list.length===1 && current.get(r.key)===1 && r.reusable && list[0].reusable;
      if(!preserved){r.decision=STATES[0];r.note='';}
      if(safe){taken.add(list[0]);if(!preserved){r.decision=list[0].decision;r.note=list[0].note;}r.delta=preserved?'Местное решение':'Повторное';}
      else r.delta=list.length?'Сверить повтор':'Новое';
    }
    report.previous=[];
    for(const r of baseline.rows){if(taken.has(r))continue;
      const delta=current.has(r.key)?'Неоднозначный повтор':covered.has(r.path)?'В файле не найдено':'Файл не проверен';
      report.previous.push({...r,delta});}
    report.compared=true;
    return report;
  }
  function safeCsvCell(v){
    let s=String(v??'');
    if(/^[\t\r\n]|^[\s\uFEFF]*[=+\-@]/u.test(s))s="'"+s;
    return '"'+s.replace(/"/g,'""')+'"';
  }
  const makeCsv = arr => '\uFEFF'+arr.map(line=>line.map(safeCsvCell).join(';')).join('\r\n')+'\r\n';
  function reportCsv(report) {
    const a=[['Продукт','Старый номер','Новый номер','Источник записи','Файл','Строка','Столбец','Раздел','Тип','Приоритет','Причина','Контекст','Сравнение','Решение','Комментарий']];
    const start=[report.rules.product,report.rules.old,report.rules.next];
    for(const r of report.rows) a.push([...start,'Текущая выгрузка',r.path,r.line,r.col,r.section,r.type,r.priority,r.why,excerpt(r),r.delta,r.decision,r.note]);
    for(const r of report.previous) a.push([...start,'Прошлый лист',r.path,r.line,r.col,r.section,r.type,r.priority,'Не подтверждает исправление',r.excerpt,r.delta,r.decision,r.note]);
    return makeCsv(a);
  }
  function inventoryCsv(report) {
    return makeCsv([['Файл','Статус','Совпадений','Кодировка','Причина'],...report.inventory.map(f=>[f.path,f.status,f.count??'',f.encoding||'',f.reason||''])]);
  }
  return {LIMIT,STATES,PRIOR,EXT,settings,decode,sameRules,scanFile,snapshot,parseSnapshot,compare,excerpt,reportCsv,inventoryCsv,safeCsvCell};
});
