"use strict";
(() => {
  const C=AuditCore,L=C.limits,$=id=>document.getElementById(id);
  const el=(tag,txt,cls)=>{const a=document.createElement(tag);if(txt!=null)a.textContent=txt;if(cls)a.className=cls;return a;};
  const b64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
  const pkg=JSON.parse($('package-data').textContent); const demo=JSON.parse($('demo-data').textContent);
  $('licenses').textContent=JSON.parse($('license-data').textContent);
  const unpack=async name=>{if(!Object.hasOwn(pkg,name))throw new Error('Встроенный ресурс не найден: '+name);
    return new Uint8Array(await new Response(new Blob([b64(pkg[name])]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());};
  const memUrl=(parts,type='text/javascript')=>URL.createObjectURL(new Blob(parts,{type}));
  let pdfLib=null,pdfWorkerUrl=null,readerP=null;
  const text=new TextDecoder('utf-8'), encoder=new TextEncoder();
  async function pdfLibReady(){
    if(!pdfLib)pdfLib=(async()=>{pdfWorkerUrl=memUrl([await unpack('pdf.worker.min.mjs')]);const apiUrl=memUrl([await unpack('pdf.min.mjs')]);await import(pdfWorkerUrl);return await import(apiUrl);})();
    return await pdfLib;
  }
  async function readerReady(){
    if(!readerP)readerP=(async()=>{
      const impl=await unpack('zxing-reader.js'), binary=await unpack('zxing-reader.wasm');
      const extra=`
self.onmessage=async({data:m})=>{try{
if(m.init){await ZXingWASM.prepareZXingModule({overrides:{wasmBinary:new Uint8Array(m.wasm),locateFile:()=>"embedded:zxing_reader.wasm"},fireImmediately:true});self.postMessage({id:m.id,result:[]});return;}
const img=new ImageData(new Uint8ClampedArray(m.rgba),m.w,m.h);
const out=await ZXingWASM.readBarcodes(img,{formats:["EAN13","UPCA","EAN8","UPCE","ISBN"],tryHarder:true,tryRotate:true,tryInvert:false,tryDownscale:true,minLineCount:3,maxNumberOfSymbols:32,returnErrors:true,eanAddOnSymbol:"Ignore",textMode:"Plain"});
self.postMessage({id:m.id,result:out.map(r=>({text:r.text,format:r.format,isValid:r.isValid,error:r.error,position:r.position,lineCount:r.lineCount}))});
}catch(e){self.postMessage({id:m.id,error:String(e?.message||e)})}};`;
      const url=memUrl([impl,'\n;',extra]); const worker=new Worker(url); URL.revokeObjectURL(url);
      const pending=new Map();let seq=0,dead=false;
      const fail=reason=>{if(dead)return;dead=true;readerP=null;worker.terminate();for(const p of pending.values()){clearTimeout(p.timer);p.reject(new Error(reason));}pending.clear();};
      worker.onmessage=({data})=>{const p=pending.get(data.id);if(!p)return;pending.delete(data.id);clearTimeout(p.timer);if(data.error)p.reject(new Error(data.error));else p.resolve(data.result);};
      worker.onerror=()=>fail('Не запустился локальный декодер. Откройте самостоятельный HTML в актуальном Chrome/Edge.');
      const call=(m,transfer=[])=>new Promise((resolve,reject)=>{if(dead){reject(new Error('Локальный декодер остановлен.'));return;}const id=++seq,timer=setTimeout(()=>fail('Превышено время чтения. Упростите экспорт и повторите.'),30000);pending.set(id,{resolve,reject,timer});try{worker.postMessage({...m,id},transfer);}catch(e){clearTimeout(timer);pending.delete(id);reject(e);}});
      await call({init:true,wasm:binary.buffer},[binary.buffer]);return call;
    })().catch(e=>{readerP=null;throw e;});
    return await readerP;
  }
  class LocalBinary{async fetch({kind,filename}){
    const dir={cMapUrl:'cmaps',standardFontDataUrl:'standard_fonts',wasmUrl:'wasm'}[kind];
    if(!dir||filename.includes('/')||filename.includes('..'))throw new Error('Неизвестный ресурс PDF.');
    return unpack(dir+'/'+filename);
  }}
  function prettyErr(e){
    if(e?.name==='PasswordException')return 'PDF защищён паролем. Предоставьте незапароленную копию, разрешённую владельцем.';
    if(e?.name==='InvalidPDFException'||e?.name==='MissingPDFException')return 'PDF повреждён или не является PDF. Экспортируйте его заново.';
    if(e?.name==='EncodingError'||e?.name==='InvalidStateError')return 'Не удалось прочитать изображение. Проверьте формат и повторите экспорт.';
    const m=String(e?.message||e||'Неизвестная ошибка').replace(/[\r\n]/g,' ').slice(0,200);return m;
  }
  function jpgDims(b){
    if(b.length<4||b[0]!==255||b[1]!==216)throw Error('Файл с расширением JPEG не похож на JPEG.');
    let i=2;while(i+3<b.length){if(b[i++]!==255)continue;while(b[i]===255)i++;const m=b[i++];if(m===217||m===218)break;if(m===1||m>=208&&m<=215)continue;
      if(i+1>=b.length)break;const n=(b[i]<<8)|b[i+1];if(n<2||i+n>b.length)break;
      if(m>=192&&m<=207&&![196,200,204].includes(m)&&n>=7)return [(b[i+5]<<8)|b[i+6],(b[i+3]<<8)|b[i+4]];i+=n;}
    throw Error('Размер JPEG не определён; сохраните обычный PNG или JPEG.');
  }
  const canvas=(w,h)=>{const c=document.createElement('canvas');c.width=Math.max(1,Math.ceil(w));c.height=Math.max(1,Math.ceil(h));return c;};
  async function imagePage(bytes,filename){
    let dims;const isPNG=/\.png$/i.test(filename);
    if(isPNG){
      if(bytes.length<24||![137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v))throw Error('Файл с расширением PNG не похож на PNG.');
      const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);dims=[v.getUint32(16),v.getUint32(20)];
    }else dims=jpgDims(bytes);
    if(dims.some(v=>!v)||dims[0]*dims[1]>L.pixels)throw Error('Изображение пустое или больше 40 Мп. Экспортируйте меньшую страницу.');
    const bm=await createImageBitmap(new Blob([bytes],{type:isPNG?'image/png':'image/jpeg'}));let c;
    try{const scale=Math.min(1,L.side/Math.max(bm.width,bm.height));c=canvas(bm.width*scale,bm.height*scale);const ctx=c.getContext('2d',{willReadFrequently:true});ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(bm,0,0,c.width,c.height);return c;}finally{bm.close();}
  }
  async function pdfPage(doc,n,api){
    const page=await doc.getPage(n);let c=null;
    try{const base=page.getViewport({scale:1});const max=Math.max(base.width,base.height);
      if(!Number.isFinite(max)||max<=0)throw Error('У PDF нет допустимого размера страницы.');
      const viewport=page.getViewport({scale:Math.min(4.2,L.side/max)});c=canvas(viewport.width,viewport.height);
      const ctx=c.getContext('2d',{willReadFrequently:true});const task=page.render({canvasContext:ctx,canvas:c,viewport,intent:'print',annotationMode:api.AnnotationMode.ENABLE,background:'#ffffff'});await task.promise;return c;
    }finally{page.cleanup();}
  }
  function preview(c,reads){
    const s=Math.min(1,650/Math.max(c.width,c.height)), out=canvas(c.width*s,c.height*s),g=out.getContext('2d');g.drawImage(c,0,0,out.width,out.height);
    g.strokeStyle='#c74c1d';g.lineWidth=2;g.fillStyle='rgba(255,154,56,.11)';
    for(const r of reads){const pos=r.position;if(!pos)continue;const pts=[pos.topLeft,pos.topRight,pos.bottomRight,pos.bottomLeft];if(pts.some(v=>!v||!Number.isFinite(v.x)||!Number.isFinite(v.y)))continue;
      g.beginPath();pts.forEach((v,i)=>i?g.lineTo(v.x*s,v.y*s):g.moveTo(v.x*s,v.y*s));g.closePath();g.fill();g.stroke();}
    const str=out.toDataURL('image/jpeg',.72);out.width=out.height=1;return str;
  }
  async function scanCanvas(c,row){
    try{const call=await readerReady(),g=c.getContext('2d',{willReadFrequently:true}),img=g.getImageData(0,0,c.width,c.height);
      const reads=await call({w:img.width,h:img.height,rgba:img.data.buffer},[img.data.buffer]);
      return {...row,...C.classify(reads,row.ean),preview:preview(c,reads),formats:reads.map(r=>r.format).join(' | ')};
    }finally{c.width=c.height=1;}
  }
  const hash=async b=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',b))].map(x=>x.toString(16).padStart(2,'0')).join('');
  const tick=()=>new Promise(r=>setTimeout(r,0));
  let files=[],manifestLabel='',demoMode=false,seq=0,manifestSeq=0,busy=false,report=null;
  function msg(m,err=false){$('message').textContent=m;$('message').className=err?'error':'';$('message').hidden=!m;}
  function invalidate(){seq++;report=null;$('report').hidden=true;$('results').replaceChildren();msg('');}
  function controls(v){
    busy=v;for(const id of ['manifestInput','proofInput','manifestText','runBtn','demoBtn','templateBtn'])$(id).disabled=v;
    $('runBtn').textContent=v?'Сверка идёт…':'Запустить сверку →';$('clearBtn').textContent=v?'Остановить и очистить':'Очистить';
  }
  function renderInputs(){
    $('manifestName').textContent=manifestLabel||($('manifestText').value.trim()?'Таблица вставлена вручную':'Ведомость не выбрана');
    $('proofNames').textContent=files.length?('Файлов: '+files.length+' · '+files.slice(0,5).map(f=>f.name).join(', ')+(files.length>5?'…':'')):'Макеты не выбраны';
    $('demoNotice').hidden=!demoMode;
  }
  async function readCSV(f){
    const ticket=++manifestSeq;invalidate();demoMode=false;manifestLabel='';$('manifestText').value='';renderInputs();if(!f)return;
    try{if(f.size>L.csv)throw Error('Ведомость больше 512 КиБ. Разделите заказ.');let s;try{s=new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer());}catch{throw Error('Ведомость не в UTF‑8 или файл не читается. Сохраните CSV UTF‑8 либо вставьте строки из Excel.');}
      if(ticket!==manifestSeq)return;$('manifestText').value=s;manifestLabel=f.name;renderInputs();}catch(e){if(ticket===manifestSeq)msg(prettyErr(e),true);}
  }
  $('manifestInput').addEventListener('change',e=>readCSV(e.target.files[0]));
  $('manifestText').addEventListener('input',()=>{manifestSeq++;invalidate();demoMode=false;manifestLabel='';$('manifestInput').value='';renderInputs();});
  $('proofInput').addEventListener('change',e=>{invalidate();files=Array.from(e.target.files);demoMode=false;renderInputs();});
  $('clearBtn').onclick=()=>{manifestSeq++;invalidate();controls(false);files=[];manifestLabel='';demoMode=false;for(const id of ['proofInput','manifestInput','manifestText'])$(id).value='';$('issuesOnly').checked=false;renderInputs();};
  function download(name,body,type){const u=URL.createObjectURL(new Blob([body],{type})),a=el('a');a.href=u;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000);}
  $('templateBtn').onclick=()=>download('образец-ведомости.csv',b64(demo['manifest.csv']),'text/csv;charset=utf-8');
  $('demoBtn').onclick=async()=>{manifestSeq++;invalidate();demoMode=true;manifestLabel='manifest.csv · пример';$('manifestInput').value='';$('proofInput').value='';$('manifestText').value=text.decode(b64(demo['manifest.csv']));
    files=['lineika.pdf','len.png'].map(n=>new File([b64(demo[n])],n,{type:n.endsWith('pdf')?'application/pdf':'image/png'}));renderInputs();await run();};
  const noRow=(f,page,digest)=>({file:f,page,sku:'',ean:'',name:'',line:'',actual:'',hash:digest,status:'unmapped',reason:'У файла или страницы нет задания. Проверьте комплектность и независимую ведомость. Содержимое не принималось за эталон.'});
  const getReasonMissing=(r,s,reason)=>({...r,status:s,actual:'',reason,hash:''});
  class BatchLimit extends Error{}
  async function run(){
    if(busy)return;invalidate();const token=seq;controls(true);const check=()=>{if(token!==seq)throw Error('cancel');};
    try{
      const source=$('manifestText').value,expected=C.parseManifest(source), chosen=Array.from(files);
      if(!chosen.length)throw Error('Выберите хотя бы один финальный PDF, PNG или JPEG. Пустая подборка не проверяется.');
      if(chosen.length>L.files)throw Error('Не более '+L.files+' файлов за сверку.');
      if(chosen.reduce((n,f)=>n+f.size,0)>L.total)throw Error('Суммарный размер макетов больше 150 МиБ. Разделите заказ.');
      const names=new Set();for(const f of chosen){
        const k=C.key(f.name);if(names.has(k))throw Error('Совпали имена выбранных файлов: '+f.name+'. Оставьте одну версию или переименуйте обе и исправьте ведомость.');
        names.add(k);if(f.size>L.file)throw Error('Файл '+f.name+' больше 25 МиБ. Подготовьте меньшую копию.');
        if(!/\.(pdf|png|jpe?g)$/i.test(f.name))throw Error('Формат файла '+f.name+' не поддерживается.');
      }
      if(!window.DecompressionStream||!window.WebAssembly||!window.Worker||!crypto.subtle)throw Error('Для этой автономной сборки нужен актуальный Chrome или Edge с WebAssembly и Web Crypto. Откройте HTML отдельным файлом, не в предпросмотре.');
      const manifestHash=await hash(encoder.encode(source));check();
      const byAddr=new Map(expected.map(r=>[C.addr(r.file,r.page),r])),vals=new Map(),extras=[];let totalPages=0;
      for(let fi=0;fi<chosen.length;fi++){
        check();const f=chosen[fi],fk=C.key(f.name),assigned=expected.filter(r=>C.key(r.file)===fk);let doc=null,port=null,worker=null,load=null,digest='',api=null;
        const tell=t=>{check();msg('Файл '+(fi+1)+'/'+chosen.length+' · '+f.name+' · '+t);};
        try{
          tell('чтение файла');await tick();const bytes=new Uint8Array(await f.arrayBuffer());digest=await hash(bytes);check();
          let n=1;const isPDF=/\.pdf$/i.test(f.name);
          if(isPDF){api=await pdfLibReady();check();api.GlobalWorkerOptions.workerSrc=pdfWorkerUrl;
            load=api.getDocument({data:bytes,BinaryDataFactory:LocalBinary,useWorkerFetch:false,cMapUrl:'local/cmaps/',standardFontDataUrl:'local/fonts/',wasmUrl:'local/wasm/',useSystemFonts:false,
              isEvalSupported:false,enableXfa:false,stopAtErrors:true,disableAutoFetch:true,disableStream:true,disableRange:true,maxImageSize:L.pixels,canvasMaxAreaInBytes:48000000,verbosity:0});
            doc=await load.promise;n=doc.numPages;
          }
          totalPages+=n;if(n>L.pages||totalPages>L.pages)throw new BatchLimit('Больше '+L.pages+' страниц в пакете. Разделите заказ; неполный протокол не сформирован.');
          for(let p=1;p<=n;p++){check();const a=C.addr(f.name,p),r=byAddr.get(a);
            if(!r){extras.push(noRow(f.name,p,digest));continue;}
            tell('страница '+p+'/'+n);await tick();
            try{const c=isPDF?await pdfPage(doc,p,api):await imagePage(bytes,f.name);const result=await scanCanvas(c,r);check();vals.set(a,{...result,hash:digest});}
            catch(e){check();vals.set(a,{...r,status:'docerror',actual:'',hash:digest,reason:prettyErr(e)});}
          }
          for(const r of assigned)if(r.page>n)vals.set(C.addr(r.file,r.page),{...r,status:'missingpage',actual:'',hash:digest,reason:'В файле '+n+' стр.; запрошенной страницы нет. Сверьте номер и версию файла.'});
        }catch(e){check();if(e instanceof BatchLimit)throw e;const reason=prettyErr(e);
          if(assigned.length)for(const r of assigned){const a=C.addr(r.file,r.page);if(!vals.has(a))vals.set(a,{...r,status:'docerror',actual:'',reason,hash:digest});}
          else extras.push({...noRow(f.name,'',digest),status:'docerror',reason});}
        finally{if(load)try{await load.destroy();}catch{}if(worker)try{worker.destroy();}catch{}if(port)port.terminate();}
      }
      check();const rows=expected.map(r=>vals.get(C.addr(r.file,r.page))||getReasonMissing(r,'missing','Выбранного файла нет. Добавьте точную версию макета или проверьте его имя в ведомости.')).concat(extras);
      report={rows:C.annotate(rows),date:new Date().toISOString(),manifestHash,manifestLabel:manifestLabel||'вставлено вручную',demo:demoMode,nFiles:chosen.length,nRows:expected.length};
      msg('');$('issuesOnly').checked=false;renderReport();$('report').scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
    }catch(e){if(token===seq){report=null;$('report').hidden=true;msg(e?.message||String(e),true);}}
    finally{if(token===seq)controls(false);}
  }
  $('runBtn').onclick=run;
  function renderTable(){
    const body=$('results');body.replaceChildren();if(!report)return;
    for(const [i,r] of report.rows.entries()){
      const tr=el('tr');tr.dataset.status=r.status;tr.hidden=$('issuesOnly').checked&&r.status==='match';
      const name=el('td');name.append(el('strong',r.sku||'Без привязки'),el('small',r.name||''));const file=el('td');file.append(el('strong',r.file),el('small',r.page?'стр. '+r.page:'—'));
      const codes=el('td');codes.append(el('span',r.ean||'—','mono'),el('span',r.actual||'—','mono meta'));
      const st=el('td');st.append(el('span',C.statuses[r.status]||r.status,'status'),el('span',r.reason,'printreason'));
      const act=el('td'),b=el('button','Разбор','textbtn');b.type='button';b.setAttribute('aria-label','Разбор: '+(r.sku||r.file)+', стр. '+(r.page||'—'));b.onclick=()=>details(i);act.append(b);
      tr.append(name,file,codes,st,act);body.append(tr);
    }
    $('issuesOnly').parentElement.title=$('issuesOnly').checked?'Скрытые строки будут включены в CSV и печать':'Показаны все строки';
  }
  function renderReport(){
    const rows=report.rows, ok=rows.filter(r=>r.status==='match').length,wrong=rows.filter(r=>r.status==='mismatch').length,other=rows.length-ok-wrong;
    $('reportMeta').textContent=(report.demo?'ДЕМО · ':'')+new Date(report.date).toLocaleString('ru-RU')+' · '+report.manifestLabel+' · строк эталона: '+report.nRows+' · файлов: '+report.nFiles+' · версия ведомости: '+report.manifestHash.slice(0,12);
    $('nOk').textContent=ok;$('nWrong').textContent=wrong;$('nReview').textContent=other;$('verdict').className='verdict'+(other+wrong?' warn':'');
    $('verdict').textContent=other+wrong?'Пакет требует разбора. Откройте отмеченные строки, исправьте комплект или макеты и запустите сверку заново.':'Во всех строках прочитанный код совпал с эталоном. Названия вариантов и контрольный оттиск остаются на проверку человеку.';
    $('report').hidden=false;renderTable();
  }
  $('issuesOnly').onchange=renderTable;
  function details(i){const r=report?.rows[i];if(!r)return;
    $('dTitle').textContent=r.sku||'Без привязки';$('dFile').textContent=(r.name?r.name+' · ':'')+r.file+(r.page?' · стр. '+r.page:'');
    if(r.preview){$('dImage').hidden=false;$('dImage').src=r.preview;$('dNote').textContent='Миниатюра проверенной страницы. Оранжевые рамки показывают обнаруженные символы; проверьте название варианта глазами.';}
    else{$('dImage').hidden=true;$('dImage').removeAttribute('src');$('dNote').textContent='Миниатюры нет: страница не анализировалась или файл не обработан.';}
    const dl=$('dData');dl.replaceChildren();for(const [k,v] of [['Итог',C.statuses[r.status]],['Ожидался',r.ean||'—'],['Прочитан',r.actual||'—'],['Символика',r.formats||'—'],['Что делать',r.reason],['SHA‑256 файла',r.hash||'—']])dl.append(el('dt',k),el('dd',v));
    $('detail').showModal();}
  $('closeDialog').onclick=()=>$('detail').close();
  $('exportBtn').onclick=()=>{if(!report)return;const t=[['артикул','вариант','файл','страница','ожидался_ean13','прочитан','символика','статус','пояснение','sha256_макета','sha256_текста_ведомости','строка_ведомости','проверено_utc','режим']];
    for(const r of report.rows)t.push([r.sku,r.name,r.file,r.page,r.ean,r.actual,r.formats||'',C.statuses[r.status],r.reason,r.hash||'',report.manifestHash,r.line||'',report.date,report.demo?'демо':'рабочая сверка']);
    download('сверка-этикеток-'+report.date.slice(0,10)+'.csv',C.tableCSV(t),'text/csv;charset=utf-8');};
  $('printBtn').onclick=()=>window.print();renderInputs();
})();
