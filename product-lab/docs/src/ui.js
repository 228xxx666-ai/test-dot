(function(){
'use strict';
const A=ReleaseSheet, $=id=>document.getElementById(id);
let report=null,page=0,busy=false,dirty=false;
const PAGE=32;
const el=(tag,txt,cls)=>{const x=document.createElement(tag);if(txt!==undefined)x.textContent=txt;if(cls)x.className=cls;return x;};
const rules=()=>A.settings({product:$('product').value,old:$('old').value,next:$('next').value});
function message(text,error=false){const n=$('msg');n.className='notice'+(error?' error':'');n.textContent=text;n.hidden=false;}
function fail(err){message((err&&err.message||'Не удалось выполнить операцию.')+(report?' Показанный ниже отчёт не заменён.':''),true);}
function lock(on){busy=on;for(const id of ['demo','demoAfter','folderButton','filesButton','save','load','product','old','next','enc','csv','covCsv'])$(id).disabled=on; $('workspace').inert=on;}
function stateLabel(){$('stateLabel').textContent=dirty?'Есть несохранённые решения':(report?.compared?'Сравнение с листом':'Без сравнения');}
function clearFilters(){for(const id of ['priority','status','query'])$(id).value='';page=0;}
function canStart(newId,newRules){
  return !dirty||!report||(newId===report.sourceId&&A.sameRules(newRules,report.rules))||confirm('В текущем листе есть несохранённые решения. Открыть другую справку без сохранения JSON?');
}
function countBox() {
  const box=$('counts');box.replaceChildren();
  const read=report.inventory.filter(i=>i.status==='Прочитан').length;
  const cases=[['Проверено файлов',read+' / '+report.inventory.length],['Всего упоминаний',report.rows.length],
    ['Проверить сначала',report.rows.filter(r=>r.priority==='Сначала').length],['Решений принято',report.rows.filter(r=>r.decision!=='Не решено').length]];
  for(const [name,value] of cases){const c=el('div',undefined,'stat');c.append(el('strong',value),el('span',name));box.append(c);}
  stateLabel();
}
function textMatch(r,q){return [r.path,r.section,r.type,A.excerpt(r),r.note].some(x=>x.toLocaleLowerCase('ru').includes(q));}
function drawRows() {
  const p=$('priority').value,s=$('status').value,q=$('query').value.trim().toLocaleLowerCase('ru');
  const pool=report.rows.filter(r=>(!p||p===r.priority)&&(!s||s===r.decision)&&(!q||textMatch(r,q)));
  page=Math.min(page,Math.max(0,Math.ceil(pool.length/PAGE)-1));const tb=$('results');tb.replaceChildren();
  for(const r of pool.slice(page*PAGE,(page+1)*PAGE)){
    const tr=el('tr');tr.dataset.file=r.path;
    const c1=el('td'),path=el('button',r.path+':'+r.line,'path');path.type='button';path.title='Исходный фрагмент, строка '+r.line;path.onclick=()=>openSource(r);c1.append(path);
    if(r.section)c1.append(el('div',r.section,'sub'));
    if(report.compared)c1.append(el('div',r.delta,'delta'));
    const c2=el('td'),badge=el('span',r.priority+' · '+r.type,'chip p'+A.PRIOR.indexOf(r.priority));
    const fr=el('div',undefined,'fragment');fr.append(document.createTextNode(r.before),el('mark',r.match),document.createTextNode(r.after));c2.append(badge,fr,el('div',r.why,'sub'));
    const c3=el('td',undefined,'actions-state');const sel=el('select');sel.setAttribute('aria-label','Решение: '+r.path+', строка '+r.line);for(const v of A.STATES)sel.add(new Option(v,v));
    sel.value=r.decision;sel.onchange=()=>{r.decision=sel.value;dirty=true;countBox();if($('status').value)drawRows();};
    const note=el('input');note.type='text';note.maxLength=220;note.value=r.note;note.placeholder='Комментарий';note.setAttribute('aria-label','Комментарий: '+r.path+', строка '+r.line);
    note.oninput=()=>{r.note=note.value;dirty=true;stateLabel();};c3.append(sel,note);tr.append(c1,c2,c3);tb.append(tr);
  }
  if(!pool.length){const tr=el('tr'),td=el('td',report.rows.length?'По этим фильтрам ничего не найдено.':'Старый номер не найден в проверенных частях прочитанных файлов. Сверьте состав выгрузки.','empty');td.colSpan=3;tr.append(td);tb.append(tr);}
  $('shown').textContent=pool.length?'Показаны '+(page*PAGE+1)+'–'+Math.min((page+1)*PAGE,pool.length)+' из '+pool.length+(pool.length!==report.rows.length?' · всего '+report.rows.length:''):'Показано 0 · всего '+report.rows.length;
  $('prev').disabled=page===0;$('more').disabled=(page+1)*PAGE>=pool.length;
}
function miniTable(headers, rows, limit=120){
  const area=el('div',undefined,'mini'),t=el('table'),h=el('thead'),hr=el('tr');for(const s of headers)hr.append(el('th',s));h.append(hr);t.append(h);const b=el('tbody');
  for(const data of rows.slice(0,limit)){const tr=el('tr');for(const s of data)tr.append(el('td',s));b.append(tr);}t.append(b);area.append(t);
  if(rows.length>limit)area.append(el('p','Здесь первые '+limit+' записей из '+rows.length+'. Полная таблица есть в CSV.','muted'));
  return area;
}
function drawAll(){
  $('workspace').hidden=false;$('report-title').textContent=(report.rules.product||'Без названия')+' · '+report.rules.old+' → '+report.rules.next;
  $('subtitle').textContent=report.sourceName+' · '+(report.compared?'Сравнение по относительному пути, разделу и контексту.':'Первичный разбор. Все упоминания открыты для проверки.');
  const skip=report.inventory.filter(x=>x.status!=='Прочитан').length;$('coverageTitle').textContent='Состав выгрузки · '+report.inventory.length+' файлов · пропущено '+skip;
  $('coverage').replaceChildren(miniTable(['Файл','Статус','Совпадения','Примечание'],report.inventory.map(x=>[x.path,x.status,x.count??'—',x.reason||x.encoding||''])));
  $('prevBox').hidden=!report.previous.length;$('prevTitle').textContent='Записи прошлого листа без однозначной пары · '+report.previous.length;
  $('previous').replaceChildren();if(report.previous.length)$('previous').append(miniTable(['Прежнее место','Сравнение','Контекст','Решение','Комментарий'],report.previous.map(r=>[r.path+':'+r.line,r.delta,r.excerpt,r.decision,r.note])));
  $('demoAfter').hidden=report.sourceId!=='demo'||report.after;
  countBox();drawRows();
}
function openSource(r){
  const s=report.sources.get(r.path);if(!s)return;
  $('srcTitle').textContent=r.path;$('srcMeta').textContent='Строка '+r.line+', столбец '+r.col+'. Это исходный текст, не исполняемая страница.';
  const pre=$('snippet');pre.replaceChildren();
  for(let n=Math.max(1,r.line-2);n<=Math.min(s.lines.length,r.line+2);n++){
    const start=s.lines[n-1],end=n<s.lines.length?s.lines[n]-1:s.text.length, length=end-start;
    const center=n===r.line?r.col-1:0;const from=Math.max(0,Math.min(center-95,length-250)),to=Math.min(length,from+250);
    const line=el('span',String(n).padStart(3,' ')+' │ '+(from?'…':'')+s.text.slice(start+from,start+to)+(to<length?'…':''),'srcline'+(n===r.line?' active':''));
    pre.append(line);
  }
  $('source').showModal();$('close').focus();
}
function dl(name,type,value){
  const url=URL.createObjectURL(new Blob([value],{type})),a=el('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
function suitable(f){return A.EXT.test(f.path)&&!f.path.split('/').some(s=>['.git','.hg','.svn','node_modules'].includes(s));}
function fileData(fileList,folder){
  const a=Array.from(fileList||[]);if(!a.length)return null;
  if(a.length>A.LIMIT.selected)throw Error('Больше '+A.LIMIT.selected+' выбранных файлов. Выберите меньшую папку; неполный отчёт не создан.');
  const first=a[0].webkitRelativePath||'',root=folder&&first?first.split('/')[0]:'';
  const entries=a.map(f=>{let path=(folder&&f.webkitRelativePath?f.webkitRelativePath.split('/').slice(1).join('/'):f.name);
    return {path,size:f.size,blob:f};});
  const id=root?'folder:'+root:'files:'+entries.map(x=>x.path).sort().join('|');return {entries,sourceId:id,sourceName:root?'Папка «'+root+'»':'Отдельные файлы (без дерева папок)'};
}
const pause=()=>new Promise(resolve=>setTimeout(resolve,0));
async function run(input,cfg,enc,after=false,confirmed=false) {
  if(!confirmed&&!canStart(input.sourceId,cfg))return;
  const usePrev=report&&report.sourceId===input.sourceId&&A.sameRules(report.rules,cfg);
  const old=usePrev?A.snapshot(report):null;
  const prevDirty=usePrev && dirty;
  lock(true);
  try{
    const fs=input.entries.slice().sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0),elig=fs.filter(suitable);
    if(elig.length>A.LIMIT.docs)throw Error('Больше '+A.LIMIT.docs+' документов. Выберите меньшую папку; неполный отчёт не создан.');
    const total=elig.filter(f=>f.size<=A.LIMIT.file).reduce((sum,f)=>sum+f.size,0);
    if(total>A.LIMIT.total)throw Error('Общий размер поддерживаемых файлов превышает 32 МиБ. Разделите выгрузку; неполный отчёт не создан.');
    const duplicate=new Set(),paths=new Set();for(const f of fs){if(paths.has(f.path))duplicate.add(f.path);paths.add(f.path);}
    if(duplicate.size)throw Error('Одинаковые имена без уникального пути: '+[...duplicate].slice(0,2).join(', ')+'. Выберите общую папку целиком.');
    const out={rules:cfg,sourceId:input.sourceId,sourceName:input.sourceName,after,rows:[],inventory:[],sources:new Map(),previous:[],compared:false};
    for(let i=0;i<fs.length;i++){
      const f=fs[i], iv={path:f.path,status:'Пропущен'};
      if(i%20===0){message('Проверка файлов: '+i+' / '+fs.length+'…');await pause();}
      if(!suitable(f))iv.reason='Другой формат или служебная папка';
      else if(f.path.length>800)iv.reason='Путь длиннее 800 знаков';
      else if(f.size>A.LIMIT.file)iv.reason='Файл больше 2 МиБ';
      else{
        let decoded;
        if(typeof f.text==='string')decoded={text:f.text.replace(/\r\n?/g,'\n'),encoding:'utf-8'};
        else try{decoded=A.decode(await f.blob.arrayBuffer(),enc);}catch(e){iv.reason=e.message||'Не удалось прочитать файл';}
        if(decoded){
          const got=A.scanFile(f.path,decoded.text,cfg,A.LIMIT.rows-out.rows.length);
          iv.status='Прочитан';iv.count=got.rows.length;iv.encoding=decoded.encoding;out.rows.push(...got.rows);
          out.sources.set(f.path,{text:decoded.text,lines:got.lines});
        }
      }
      out.inventory.push(iv);
    }
    out.rows.sort((a,b)=>A.PRIOR.indexOf(a.priority)-A.PRIOR.indexOf(b.priority)||a.path.localeCompare(b.path,'ru')||a.line-b.line||a.col-b.col);
    if(old)A.compare(out,old);
    report=out;dirty=!!prevDirty;clearFilters();drawAll();
    const read=out.inventory.filter(x=>x.status==='Прочитан').length,skip=fs.length-read,arch=out.previous.length;
    message(!read?'Ни одного документа не прочитано. Проверьте раздел «Состав выгрузки» и кодировку.':
      'Проверено файлов: '+read+' из '+fs.length+'. Найдено упоминаний: '+out.rows.length+'.'+(skip?' Пропущено: '+skip+'; причины указаны в составе выгрузки.':'')+
      (old?' Предыдущий лист сопоставлен.'+(arch?' Строк без однозначной пары: '+arch+'.':''):'') ,!!skip||!read);
    $('msg').scrollIntoView({block:'start',behavior:'instant'});
  }catch(e){fail(e);}finally{lock(false);}
}
function startDemo(after=false){
  if(busy)return;
  const cfg=A.settings({product:'СеверПроект',old:'2021',next:'11'}),src=after?RELEASE_DEMO.after:RELEASE_DEMO.help;
  // Do not change settings until the user has accepted a possible switch.
  if(!canStart('demo',cfg))return;
  $('product').value=cfg.product;$('old').value=cfg.old;$('next').value=cfg.next;$('enc').value='utf8';
  const entries=Object.entries(src).map(([path,text])=>({path,text,size:new TextEncoder().encode(text).length}));
  run({sourceId:'demo',sourceName:after?'Учебная справка · после правки':'Учебная справка · до правки',entries},cfg,'utf8',after,true);
}
function choose(input){if(busy)return;try{rules();$(input).value='';$(input).click();}catch(e){fail(e);}}
for(const [button,field] of [['folderButton','folder'],['filesButton','files']]){
  $(button).onclick=()=>choose(field);$(field).onchange=()=>{
    try{const input=fileData($(field).files,field==='folder');if(input)run(input,rules(),$('enc').value);}catch(e){fail(e);}
  };
}
$('demo').onclick=()=>startDemo(false);$('demoAfter').onclick=()=>startDemo(true);
$('close').onclick=()=>$('source').close();$('source').onclick=e=>{if(e.target===$('source')){const b=$('source').getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)$('source').close();}};
for(const i of ['priority','status','query'])$(i).addEventListener(i==='query'?'input':'change',()=>{page=0;drawRows();});
$('reset').onclick=()=>{clearFilters();drawRows();};$('prev').onclick=()=>{page--;drawRows();};$('more').onclick=()=>{page++;drawRows();};
$('csv').onclick=()=>{if(report)dl('release-review.csv','text/csv;charset=utf-8',A.reportCsv(report));};$('covCsv').onclick=()=>{if(report)dl('release-coverage.csv','text/csv;charset=utf-8',A.inventoryCsv(report));};
$('save').onclick=()=>{if(!report)return;const value=JSON.stringify(A.snapshot(report));if(new Blob([value]).size>A.LIMIT.json){fail(Error('Этот лист больше 16 МиБ. Сохраните CSV и проверяйте более мелкие папки для переноса решений.'));return;}dl('release-decisions.json','application/json',value);dirty=false;stateLabel();message('Создан JSON текущих совпадений и решений. Старые строки без пары, если нужны, сохраните отдельно в CSV.');};
$('load').onclick=()=>{if(!report||busy)return;$('baseFile').value='';$('baseFile').click();};
$('baseFile').onchange=async()=>{
  const f=$('baseFile').files[0];if(!f||!report||busy)return;
  lock(true);try{
    if(f.size>A.LIMIT.json)throw Error('JSON больше 16 МиБ. Выберите лист решений от этого приложения.');
    let parsed;try{parsed=A.parseSnapshot(await f.text());}catch(e){throw Error(e instanceof SyntaxError?'Не удалось прочитать JSON. Нужен файл из кнопки «Сохранить лист JSON».':e.message);}
    A.compare(report,parsed,true);drawAll();message('Лист решений сопоставлен. Повторных совпадений: '+report.rows.filter(x=>x.delta==='Повторное'||x.delta==='Местное решение').length+'. Местные пометки не перезаписывались.');
  }catch(e){fail(e);}finally{lock(false);}
};
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
})();
