(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const el=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;if(cls)n.className=cls;return n;};
  const addOpt=(sl,v,label)=>{const o=el('option',label);o.value=v;sl.append(o);};
  const cleanSide=()=>({kind:'empty',text:'',name:'',table:null,map:{},error:'',seq:0,account:'',payer:''});
  let state={L:cleanSide(),B:cleanSide()}, serials={L:0,B:0}, demo=false, output=null, issues=true, page=0, shown=[];
  const SIZE=40;
  const clearError=()=>{$('formError').hidden=true;$('formError').textContent='';};
  function formError(msg){$('formError').textContent=msg;$('formError').hidden=false;$('editor').open=true;}
  function invalidate(clearScope=true){output=null;shown=[];$('download').disabled=true;$('results').hidden=true;clearError();if(clearScope)$('scope').checked=false;}
  function info(side,msg,err=false){const n=$('info'+side);n.textContent=msg;n.setAttribute('aria-invalid',String(err));}
  function mapBox(side){const node=$('map'+side);node.replaceChildren();node.hidden=true;return node;}
  function setBad(side,msg){const st=state[side];st.kind='error';st.error=msg;st.table=null;mapBox(side);info(side,msg,true);}
  function prep(side,text='',name='',xlsxTable=null){
    const st=state[side];Object.assign(st,cleanSide(),{text,name});mapBox(side);
    if(!text.trim()&&!xlsxTable){info(side,'Источник пока не выбран.');return;}
    try{
      if(side==='B' && /^\uFEFF?\s*1CClientBankExchange(?:\r?\n|\r)/.test(text)){
        st.bank=Ledger.parse1c(text);st.kind='1c';st.account='';st.payer='';
        info(side,(name?name+' · ':'')+'TXT 1С · документов: '+st.bank.docs.length+' · '+st.bank.period.map(Ledger.ruDate).join(' → '));bankOptions();return;
      }
      if(side==='L' && name && !xlsxTable && /^(?:period_closure_|transaction_date|netting_report_)/i.test(name) && !/^period_closure_income_paid(?:\s*\(\d+\))?\.csv$/i.test(name))throw Error('Это другой лист отчёта. Нужен period_closure_income_paid.csv, а не '+name+'.');
      const table=xlsxTable||Ledger.csv(text);
      st.table=table;st.kind='table';
      if(side==='L' && (xlsxTable||/^period_closure_income_paid(?:\s*\(\d+\))?\.csv$/i.test(name)))$('marketMode').value='paid';
      if(side==='L')$('marketMode').disabled=!!xlsxTable;
      const native=side==='L'&&$('marketMode').value==='paid', keys=['id','date','amt',...(native?['tx','inn']:side==='B'?['paid']:[])];
      for(const k of keys)st.map[k]=Ledger.guess(table.header,k);
      info(side,(name?name+' · ':'')+(xlsxTable?'Лист «Перечислено на ваш счёт»':'Таблица')+' · строк данных: '+table.rows.length);
      const box=$('map'+side);box.hidden=false;
      const det=el('details');det.className='sourceMap';
      det.open=keys.some(k=>k!=='paid'&&st.map[k]<0);
      det.append(el('summary',det.open?'Укажите нужные столбцы':'Проверить сопоставление столбцов'));
      const grid=el('div',undefined,'mapgrid');det.append(grid);
      for(const k of keys){
        const label=el('label',Ledger.roles[k]+(k==='paid'?' (необязательно)':'')),sl=el('select');sl.id=side+'-'+k;sl.setAttribute('aria-label',(side==='L'?'Реестр: ':'Банк: ')+Ledger.roles[k]);
        addOpt(sl,'-1',k==='paid'?'Не использовать':'Выберите столбец');
        table.header.forEach((head,i)=>{if(head)addOpt(sl,String(i),(i+1)+'. '+head);});
        sl.value=String(st.map[k]);sl.addEventListener('change',()=>{invalidate();st.map[k]=+sl.value;});
        label.append(sl);grid.append(label);
      }
      if(table.rows.length){
        const first=table.rows[0],parts=keys.filter(k=>k==='id'||k==='date'||k==='amt').map(k=>st.map[k]>=0?String(first.v[st.map[k]]??'').slice(0,40):'—');
        det.append(el('p','Первая строка при первоначальном распознавании: '+parts.join(' · '),'map-note'));
      }
      box.append(det);
    }catch(e){setBad(side,e.message);}
  }
  function bankOptions(){
    const st=state.B,box=mapBox('B');box.hidden=false;
    const container=el('div',undefined,'nativeopts');box.append(container);
    const acct=el('select'),payer=el('select');
    acct.id='acct';payer.id='payer';
    const a=el('label','Расчётный счёт получателя');a.append(acct);container.append(a);
    const p=el('label','Плательщик: выберите по проверенным реквизитам');p.append(payer);container.append(p);
    addOpt(acct,'','Выберите свой счёт');for(const code of st.bank.accounts)addOpt(acct,code,code);
    acct.value=st.account;
    const tip=el('p',undefined,'map-note');container.append(tip);
    const update=()=>{
      payer.replaceChildren();addOpt(payer,'','Выберите плательщика');tip.textContent='';
      if(!st.account){payer.disabled=true;return;}
      try{
        const v=Ledger.oneCView(st.bank,st.account);payer.disabled=false;
        for(const x of v.payers.values())addOpt(payer,x.inn,(x.name?x.name+' · ':'')+'ИНН '+x.inn+' · '+x.count+' стр.');
        addOpt(payer,'none','Нужного отправителя нет: пустая выборка');payer.value=st.payer;
        tip.textContent='Остальные плательщики и счета не попадут в сравнение. Для нескольких отправителей подготовьте отдельные пары источников.';
      }catch(e){payer.disabled=true;tip.textContent=e.message;tip.className='error';}
    };
    acct.addEventListener('change',()=>{invalidate();st.account=acct.value;st.payer='';tip.className='map-note';update();});
    payer.addEventListener('change',()=>{invalidate();st.payer=payer.value;});
    update();
  }
  function myWork(){
    ++serials.L;++serials.B;demo=false;state={L:cleanSide(),B:cleanSide()};invalidate();
    $('home').hidden=true;$('work').hidden=false;$('editor').hidden=false;$('editor').open=true;$('workTitle').textContent='Сверка выплат';$('modeBadge').textContent='СВОИ ДАННЫЕ';$('reset').textContent='Очистить';$('showDemo').hidden=false;
    $('marketMode').disabled=false;$('marketMode').value='registry';
    for(const side of ['L','B']){$('file'+side).value='';$('paste'+side).value='';$('pasteBox'+side).open=false;prep(side);}
    $('workTitle').focus({preventScroll:true});window.scrollTo(0,0);
  }
  function hasUserData(){return !demo && ['L','B'].some(k=>state[k].kind!=='empty');}
  function okToReset(){return !hasUserData()||window.confirm('Очистить текущие источники и результат? Исходные файлы на компьютере не изменятся.');}
  function doDemo(){
    if(!okToReset())return;
    myWork();demo=true;$('editor').hidden=true;$('reset').textContent='Свои данные';$('showDemo').hidden=true;
    $('modeBadge').textContent='ВЫМЫШЛЕННЫЕ ДАННЫЕ';$('workTitle').textContent='Пример сверки';
    $('marketMode').value='paid';prep('L',LedgerDemo.market,'period_closure_income_paid.csv');prep('B',LedgerDemo.bank,'uchebny-bank.txt');
    state.B.account=LedgerDemo.account;state.B.payer=LedgerDemo.payer;$('scope').checked=true;run(true);window.scrollTo(0,0);
  }
  $('demo').addEventListener('click',doDemo);$('showDemo').addEventListener('click',doDemo);$('own').addEventListener('click',myWork);
  $('reset').addEventListener('click',()=>{if(okToReset())myWork();});
  $('marketMode').addEventListener('change',()=>{invalidate();const s=state.L;prep('L',s.text,s.name,s.table?.fromXlsx?s.table:null);});
  $('scope').addEventListener('change',()=>{invalidate(false);});
  function decode(bytes){
    try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes);}
    catch{const s=new TextDecoder('windows-1251').decode(bytes);if(s.includes('\uFFFD'))throw Error('Не удалось декодировать файл. Выберите UTF-8/Windows-1251 или вставьте ячейки.');return s;}
  }
  for(const s of ['L','B']){
    $('paste'+s).addEventListener('input',()=>{
      ++serials[s];invalidate();$('file'+s).value='';if(s==='L')$('marketMode').disabled=false;
      prep(s,$('paste'+s).value);
    });
    $('file'+s).addEventListener('change',async()=>{
      const f=$('file'+s).files[0];if(!f)return;
      const token=++serials[s];invalidate();$('paste'+s).value='';$('pasteBox'+s).open=false;
      if(s==='L')$('marketMode').disabled=false;state[s]=cleanSide();state[s].kind='loading';mapBox(s);info(s,'Читаю файл…');
      try{
        if(f.size>Ledger.LIMIT)throw Error('Файл больше 8 МиБ. Сократите период.');
        if(/\.(xlsx?|xlsm|zip)$/i.test(f.name)&&!(s==='L'&&/\.xlsx$/i.test(f.name)))throw Error('Такой файл не поддерживается. Используйте текстовую таблицу или нужный лист XLSX на стороне Маркета.');
        const bytes=new Uint8Array(await f.arrayBuffer());
        if(s==='L'&&/\.xlsx$/i.test(f.name)){const tab=await PaidWorkbook.read(bytes);if(token!==serials[s])return;prep(s,'',f.name,tab);}
        else{const txt=decode(bytes);if(token!==serials[s])return;prep(s,txt,f.name);}
      }catch(e){if(token===serials[s])setBad(s,'Не удалось прочитать файл. '+e.message);}
    });
  }
  function must(s){
    const st=state[s], label=s==='L'?'Реестр':'Банк';
    if(st.kind==='error')throw Error(label+': '+st.error);
    if(st.kind==='loading')throw Error('Дождитесь загрузки файла.');
    if(st.kind==='empty')throw Error(label+': выберите файл или вставьте таблицу с заголовками.');
    return st;
  }
  function run(fromDemo=false){
    try{
      invalidate(false);
      const L=must('L'),B=must('B');const native=$('marketMode').value==='paid';
      let left,right;
      try{left=Ledger.parseTable(L.table,L.map,native?'paid':'registry');}catch(e){throw Error('Реестр: '+e.message);}
      let extra='';
      try{
        if(B.kind==='1c'){
          const bank=Ledger.oneCRows(B.bank,B.account,B.payer);right=bank.rows;
          const inn=left.find(x=>x.inn)?.inn;
          if(inn&&right.some(r=>!r.inn))throw Error('В выбранном поступлении нет ИНН получателя: невозможно сверить его с листом Маркета. Проверьте выписку или используйте подготовленную таблицу.');
          if(inn&&bank.recipient&&inn!==bank.recipient)throw Error('ИНН получателя в листе Маркета и в выбранных банковских поступлениях различаются. Сравнение остановлено.');
          const x=bank.stats;
          extra='1С: счёт …'+B.account.slice(-4)+'; '+(B.payer==='none'?'явно выбрана пустая выборка':'ИНН плательщика '+B.payer)+'; дата зачисления в выписке: '+B.bank.period.map(Ledger.ruDate).join(' – ')+'. Исключено: другой тип документа '+x.otherType+', без зачисления '+x.noCredit+', другой счёт '+x.otherAccount+', другой плательщик '+x.otherPayer+'.';
        }else right=Ledger.parseTable(B.table,B.map,'bank');
      }catch(e){throw Error('Банк: '+e.message);}
      if(!$('scope').checked)throw Error('Подтвердите выбранный счёт, отправителя и период перед сверкой.');
      const out=Ledger.reconcile(left,right,native);
      output=out;issues=out.check>0;page=0;$('status').value='';
      $('results').hidden=false;$('editor').open=false;
      $('sumMatched').textContent=Ledger.money(out.matched,true);$('nMatched').textContent=String(out.matchedCount);$('nCheck').textContent=String(out.check);
      const notice=[fromDemo?'Учебный пример. Все реквизиты и суммы вымышлены.':'', 'Строк в сверке: реестр '+left.length+', банк '+right.length+'.'+(native?' Повторений общей суммы, не сложенных повторно: '+out.folded+'.':''),extra];
      if(!left.length||!right.length)notice.push('В одном из источников ноль строк: подтвердите охват периода и отбор. Это не доказательство отсутствия платежей.');
      $('auditInfo').textContent=notice.filter(Boolean).join('\n');render();
      if(!fromDemo){$('outTitle').focus({preventScroll:true});$('workTitle').scrollIntoView({block:'start'});}
    }catch(e){output=null;$('results').hidden=true;formError(e.message);if(fromDemo){$('editor').hidden=false;}}
  }
  $('run').addEventListener('click',()=>run(false));
  const statusNames=Object.entries(Ledger.titles);
  function setStatusOptions(){
    const before=$('status').value,s=$('status');s.replaceChildren();addOpt(s,'','Любой');
    for(const [k,v] of statusNames)if(!issues||k!=='match')addOpt(s,k,v);
    if(Array.from(s.options).some(o=>o.value===before))s.value=before;
  }
  function row(g){
    const tr=el('tr');tr.dataset.status=g.status;
    const d=el('td',undefined,'doc');d.append(el('strong','№ '+g.id),el('span',Ledger.ruDate(g.date)));tr.append(d);
    for(const x of [g.l,g.b,g.delta])tr.append(el('td',x===null?'—':Ledger.money(x,true),'n'));
    const last=el('td'),pill=el('span',Ledger.titles[g.status],'pill s-'+g.status),detail=el('details',undefined,'proof');
    detail.append(el('summary','Строки и пояснение'));
    if(g.reason)detail.append(el('p',g.reason));if(g.hint)detail.append(el('p',g.hint));
    detail.append(el('p',Ledger.advice[g.status]));
    if(g.L.length)detail.append(el('p','Реестр: '+Ledger.evidence(g.L,8)));
    if(g.B.length)detail.append(el('p','Банк: '+Ledger.evidence(g.B,8)));
    if(g.L.length>1&&g.l!==null)detail.append(el('p','Взята одна общая сумма поручения, а не сумма строк.'));
    last.append(pill,detail);tr.append(last);return tr;
  }
  function render(){
    if(!output)return;
    $('onlyIssues').setAttribute('aria-pressed',String(issues));$('showAll').setAttribute('aria-pressed',String(!issues));setStatusOptions();
    const st=$('status').value;
    shown=output.items.filter(g=>(!issues||g.status!=='match')&&(!st||g.status===st));
    const max=Math.max(0,Math.ceil(shown.length/SIZE)-1);page=Math.max(0,Math.min(page,max));
    const first=page*SIZE,part=shown.slice(first,first+SIZE);
    const tbody=$('bodyRows'),f=document.createDocumentFragment();for(const g of part)f.append(row(g));tbody.replaceChildren(f);
    $('prev').disabled=page===0;$('next').disabled=page===max;
    $('range').textContent=shown.length?'Строки '+(first+1)+'–'+(first+part.length)+' из '+shown.length+' по фильтру. CSV включает все строки фильтра.':'По фильтру: 0.';
    $('empty').hidden=!!shown.length;$('empty').textContent='По этому фильтру нет поручений.';$('download').disabled=!shown.length;
  }
  $('onlyIssues').addEventListener('click',()=>{issues=true;page=0;$('status').value='';render();});
  $('showAll').addEventListener('click',()=>{issues=false;page=0;$('status').value='';render();});
  $('status').addEventListener('change',()=>{page=0;render();});$('prev').addEventListener('click',()=>{page--;render();});$('next').addEventListener('click',()=>{page++;render();});
  $('download').addEventListener('click',()=>{if(!output||!shown.length)return;const b=new Blob([Ledger.exportCSV(shown)],{type:'text/csv;charset=utf-8'}),href=URL.createObjectURL(b),a=el('a');a.href=href;a.download=(demo?'uchebny-':'')+'sverka-'+(issues?'proverit':'vse')+($('status').value?'-'+$('status').value:'')+'.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(href),3000);});
})();
