/*
 * The app catalog belongs to the player. Layouts are local to this browser and
 * orientation, with coordinates stored as fractions of the *available* space.
 * No cloud storage, purchases, accounts, or simulation mutations.
 */
const defs={
 dial:{name:'Analog cluster',desc:'Speed and engine RPM',w:168,min:68,max:270,scale:[1,.61,.55],place:[[1,1],[1,.68],[.80,1]],ico:'dial'},
 digital:{name:'Digital speed',desc:'Compact speed readout',w:130,min:64,max:255,scale:[1,.69,.75],place:[[.19,1],[0,.77],[.17,1]],ico:'digital'},
 damage:{name:'Vehicle damage',desc:'Body, wheels and glass',w:111,min:60,max:205,scale:[1,.65,.64],place:[[0,.96],[0,.25],[0,.45]],ico:'damage'},
 status:{name:'Status feed',desc:'Vehicle and session events',w:205,min:115,max:335,scale:[1,.72,.74],place:[[.50,0],[0,.108],[.48,0]],ico:'status'}
};
const key='s4.widgets.layout.v1',clamp=(n,a,b)=>Math.max(a,Math.min(b,n)),by=x=>document.getElementById(x);
const fmt=(n,d=0)=>Number(n.toFixed(d));
function safeLoad(){try{const d=JSON.parse(localStorage.getItem(key));if(d&&typeof d==='object'&&d.version===1){
  // R4 retired the entire 'Test data' widget. Keep users' surviving sizes,
  // enabled flags and positions, even for orientations not opened this run.
  let dirty=false;for(const p of Object.values(d.profiles||{}))if(p&&typeof p==='object'&&Object.prototype.hasOwnProperty.call(p,'test')){delete p.test;dirty=true;}
  if(dirty)try{localStorage.setItem(key,JSON.stringify(d));}catch{}
  return d;
 }}catch{}return {version:1};}
function icon(n){
 const body={
  dial:'<path d="M3 16a9 9 0 1 1 18 0"/><path d="m12 13 5-6M5 11h2m10 0h2m-7-7v2"/><circle cx="12" cy="13" r="1.5"/>',
  digital:'<rect x="2.5" y="5" width="19" height="14" rx="2"/><path d="M6 9h3v6m4-6h4v6h-4z"/>',
  damage:'<path d="m8 2-2 3v12l2 5h8l2-5V5l-2-3z"/><path d="m8 8 1.5-2h5L16 8m-8 8 1.5 2h5l1.5-2"/>',
  status:'<path d="M3 5h18v12H9l-5 4v-4H3zM7 9h10m-10 4h6"/>'
 }[n];
 return '<svg viewBox="0 0 24 24" aria-hidden="true">'+body+'</svg>';
}
export function createWidgets({onMode,canEdit}={}){
 const area=by('widget-area'),catalog=by('widget-panel'),bar=by('arrange-bar'),list=by('widget-list'),modeButtons=[by('widgets-btn'),by('menu-widgets')].filter(Boolean);
 const els=Object.fromEntries(Object.keys(defs).map(id=>[id,by('widget-'+id)]));
 const data=safeLoad();let mode='off',profile='',pi=0,map={},selected='digital',drag=null,feedback=null,raf=0,past=[],lastClock=-1,lastEventId=null,progress='';
 const lastStats=()=>Object.fromEntries(Object.entries(map).map(([k,a])=>[k,{x:fmt(a.x,5),y:fmt(a.y,5),width:fmt(a.w,3),enabled:a.enabled}]));
 function sessionProfile(){const touch=document.documentElement.dataset.touch==='true'||matchMedia('(pointer:coarse)').matches;
  return touch?(innerHeight>=innerWidth?['portrait',1]:['landscape',2]):['desktop',0];}
 function defaults(id){const d=defs[id];return {x:d.place[pi][0],y:d.place[pi][1],w:d.w*d.scale[pi],enabled:true};}
 function syncProfile(){
  const [p,i]=sessionProfile();if(profile===p)return;profile=p;pi=i;map={};
  const source=(data.profiles||{})[p]||{};
  for(const id in defs){const raw=source[id]||{},d=defaults(id);for(const n of ['x','y'])if(Number.isFinite(raw[n]))d[n]=clamp(raw[n],0,1);
   if(Number.isFinite(raw.width))d.w=clamp(raw.width,defs[id].min,defs[id].max);
   if(typeof raw.enabled==='boolean')d.enabled=raw.enabled;
   map[id]=d;
  }
 }
 function persist(){data.profiles??={};data.profiles[profile]=lastStats();try{localStorage.setItem(key,JSON.stringify(data));}catch{}}
 function renderCatalog(){
  for(const [id,s] of Object.entries(map)){const b=list.querySelector('[data-widget-toggle="'+id+'"]');if(b){b.setAttribute('aria-pressed',String(s.enabled));b.querySelector('small').textContent=s.enabled?'On':'Off';}
   const r=list.querySelector('[data-widget-config="'+id+'"]');if(r)r.dataset.selected=String(id===selected);
  }
  by('widget-size-value').textContent=Math.round(map[selected]?.w||0)+' px';
  by('widget-picked').textContent=defs[selected].name;
 }
 function position(){
  raf=0;syncProfile();if(!area.clientWidth||!area.clientHeight){renderCatalog();return;}
  const W=area.clientWidth,H=area.clientHeight;
  for(const [id,o] of Object.entries(els)){const v=map[id],d=defs[id];o.hidden=!v.enabled;
   const f=Math.min(H*.82/(o.offsetHeight||d.w),W/d.w,v.w/d.w);
   o.style.setProperty('--factor',f.toFixed(5));o.style.setProperty('--base',d.w+'px');
   const ww=d.w*f,hh=(o.offsetHeight||0)*f,x=Math.max(0,W-ww)*v.x,y=Math.max(0,H-hh)*v.y;
   o.style.transform='translate('+fmt(x,2)+'px,'+fmt(y,2)+'px) scale('+fmt(f,5)+')';
   o.dataset.selected=String(selected===id);o.tabIndex=mode==='arrange'&&v.enabled?0:-1;
  }
  renderCatalog();
 }
 function request(){if(!raf)raf=requestAnimationFrame(position);}
 function setMode(next){
  if(next===mode)return;if(next!=='off'&&mode==='off'&&canEdit&&!canEdit())return;
  const before=mode;mode=next;document.documentElement.dataset.widgetMode=mode;catalog.hidden=next!=='catalog';bar.hidden=next!=='arrange';
  if(onMode)onMode(mode,before);if(next==='catalog')by('catalog-done').focus({preventScroll:true});
  if(next==='arrange')by('arrange-done').focus({preventScroll:true});if(next==='off'){drag=null;persist();}
  position();
 }
 list.innerHTML=Object.entries(defs).map(([id,d])=>'<div class="catalog-row" data-widget-config="'+id+'"><button class="catalog-pick" data-widget-pick="'+id+'" type="button" aria-label="Select '+d.name+'">'+icon(d.ico)+'<span><b>'+d.name+'</b><em>'+d.desc+'</em></span></button><button type="button" class="catalog-toggle" aria-label="Show '+d.name+'" data-widget-toggle="'+id+'" aria-pressed="true"><i></i><small>On</small></button></div>').join('');
 for(const [id,o] of Object.entries(els)){o.dataset.widget=id;o.style.setProperty('--base',defs[id].w+'px');
  const h=document.createElement('span');h.className='widget-resizer';h.dataset.resize=id;h.setAttribute('aria-hidden','true');h.innerHTML='<svg viewBox="0 0 16 16"><path d="m4 12 8-8m-3 9 4-4"/></svg>';o.append(h);
 }
 function choose(id){if(!defs[id])return;selected=id;position();}
 list.addEventListener('click',e=>{const pick=e.target.closest('[data-widget-pick]'),t=e.target.closest('[data-widget-toggle]');
  if(t){const id=t.dataset.widgetToggle;map[id].enabled=!map[id].enabled;selected=id;position();persist();}
  else if(pick)choose(pick.dataset.widgetPick);
 });
 function resize(id,dr){const a=map[id];a.w=clamp(a.w+dr,defs[id].min,defs[id].max);position();persist();}
 by('widget-minus').onclick=()=>resize(selected,-(pi===0?10:7));by('widget-plus').onclick=()=>resize(selected,pi===0?10:7);
 by('catalog-done').onclick=()=>setMode('off');by('arrange-done').onclick=()=>setMode('off');
 by('catalog-arrange').onclick=()=>setMode('arrange');by('arrange-catalog').onclick=()=>setMode('catalog');
 by('catalog-reset').onclick=()=>{for(const id in defs)map[id]=defaults(id);position();persist();const x=by('catalog-reset');
  x.textContent='Defaults restored';clearTimeout(feedback);feedback=setTimeout(()=>x.textContent='Restore defaults',1200);};
 for(const btn of modeButtons)btn.onclick=()=>setMode('catalog');
 function onDown(e){
  if(mode!=='arrange'||drag||e.button!==0)return;const w=e.target.closest('[data-widget]');if(!w)return;
  selected=w.dataset.widget;const v=map[selected],r=w.getBoundingClientRect(),ar=area.getBoundingClientRect(),res=!!e.target.closest('[data-resize]');
  e.preventDefault();e.stopPropagation();w.focus({preventScroll:true});w.setPointerCapture?.(e.pointerId);
  drag={id:selected,p:e.pointerId,x:e.clientX,y:e.clientY,w:v.w,dx:r.x-ar.x,dy:r.y-ar.y,left:v.x,top:v.y,
   rw:r.width,rh:r.height,aw:ar.width,ah:ar.height,resize:res};position();
 }
 function onMove(e){
  if(!drag||drag.p!==e.pointerId)return;const d=drag,v=map[d.id],k=defs[d.id],dx=e.clientX-d.x,dy=e.clientY-d.y;
  e.preventDefault();e.stopPropagation();
  if(d.resize){
   // scale according to the axis moved furthest, including an inward swipe
   const dw=Math.abs(dx)>Math.abs(dy*d.rw/Math.max(1,d.rh))?dx:dy*d.rw/Math.max(1,d.rh);
   v.w=clamp(d.w+dw*d.w/Math.max(1,d.rw),k.min,Math.min(k.max,d.aw));
   v.x=clamp(d.dx/Math.max(1,d.aw-d.rw*v.w/d.w),0,1);v.y=clamp(d.dy/Math.max(1,d.ah-d.rh*v.w/d.w),0,1);
  }else{v.x=clamp((d.dx+dx)/Math.max(1,d.aw-d.rw),0,1);v.y=clamp((d.dy+dy)/Math.max(1,d.ah-d.rh),0,1);}
  position()
 }
 function onUp(e){if(!drag||drag.p!==e.pointerId)return;const id=drag.id;drag=null;e.preventDefault();e.stopPropagation();
  try{if(els[id].hasPointerCapture(e.pointerId))els[id].releasePointerCapture(e.pointerId);}catch{}persist();position();}
 area.addEventListener('pointerdown',onDown,true);area.addEventListener('pointermove',onMove,true);
 for(const name of ['pointerup','pointercancel','lostpointercapture'])area.addEventListener(name,onUp,true);
 area.addEventListener('click',e=>{if(mode==='arrange'){e.preventDefault();e.stopPropagation();}},true);
 area.addEventListener('keydown',e=>{if(mode!=='arrange')return;const w=e.target.closest('[data-widget]');if(!w)return;
  const id=w.dataset.widget,v=map[id],diff=e.shiftKey?.08:.018;
  if(e.key==='ArrowLeft')v.x=clamp(v.x-diff,0,1);else if(e.key==='ArrowRight')v.x=clamp(v.x+diff,0,1);
  else if(e.key==='ArrowUp')v.y=clamp(v.y-diff,0,1);else if(e.key==='ArrowDown')v.y=clamp(v.y+diff,0,1);
  else if(['=','+','-'].includes(e.key))resize(id,e.key==='-'?-7:7);else return;
  e.preventDefault();e.stopPropagation();selected=id;persist();position();
 });
 catalog.addEventListener('click',e=>{if(e.target===catalog)setMode('off');});
 addEventListener('resize',request);if(typeof ResizeObserver!=='undefined'){const obs=new ResizeObserver(request);obs.observe(area);for(const e of Object.values(els))obs.observe(e);}
 syncProfile();position();
 function append(text,level='info',id=''){
  text=String(text||'').trim();if(!text)return;
  const t=performance.now();if(past.some(e=>e.text===text&&t-e.t<850))return;
  past.unshift({text,level,t,id});past=past.slice(0,8);renderFeed();
 }
 const feed=by('status-feed'),feedList=by('status-lines');
 function renderFeed(){const now=performance.now(),lines=past.filter(e=>now-e.t<6200).slice(0,3),stamp=lines.map(o=>o.t).join('/');
  if(stamp!==progress||!feed.dataset.ready){progress=stamp;feed.dataset.ready='true';feedList.replaceChildren();
   for(const e of lines){const li=document.createElement('li');li.dataset.level=e.level;li.textContent=e.text;feedList.append(li);}
   feed.dataset.empty=String(!lines.length);if(lines.length)request();
  }
 }
 let vehicleKey=null;
 function update(s){
  const nextKey=s.spectator?null:(s.activeId??null);
  if(vehicleKey!==nextKey){vehicleKey=nextKey;past=[];lastClock=-1;lastEventId=null;progress='';feed.dataset.ready='';}
  if(s.spectator){renderFeed();return;}
  const incoming=s.statusEvents?.length?s.statusEvents[s.statusEvents.length-1].id:null;
  // R starts a new physical session. Never replay a detached part or cracked
  // pane from a previous vehicle, including closely timed repeated repairs.
  if((s.clock!=null&&s.clock+1e-5<lastClock)||(incoming!=null&&lastEventId!=null&&Number(incoming)<Number(lastEventId))){past=[];lastEventId=null;progress='';}
  lastClock=s.clock??lastClock;
  if(Array.isArray(s.statusEvents)&&s.statusEvents.length){
   const ev=s.statusEvents,end=ev[ev.length-1];if(end.id!==lastEventId){
    const from=lastEventId==null?Math.max(0,ev.length-2):ev.findIndex(x=>x.id===lastEventId)+1;
    for(const e of ev.slice(from))if(e.text)append(e.text,e.level||'info',e.id);lastEventId=end.id;
   }
  }renderFeed();
 }
 return {update,post:append,request,visible:id=>!!map[id]?.enabled,get mode(){return mode;},close:()=>setMode('off'),open:()=>setMode('catalog')};
}
