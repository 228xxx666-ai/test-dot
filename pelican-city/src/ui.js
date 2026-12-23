/* Port Wind dispatch console. All controls use physical key codes or pointer IDs. */
import './style.css';

const byId = id => document.getElementById(id);
const clamp = (n, l, h) => Math.max(l, Math.min(h, n));
const numeric = (v, fallback = 0) => Number.isFinite(Number(v)) ? Number(v) : fallback;
const present = (el, text) => { if (el.textContent !== text) el.textContent = text; };

export function createUI(actions = {}) {
  const root = document.documentElement, canvas = byId('game');
  const els = Object.fromEntries([
    'start','start-label','welcome','hud','pause-sheet','error-sheet','error-text','reload','resume','reset',
    'mute','pause','mount','mount-label','mount-icon','key-mode','bell','brake','boost','stick','stick-knob','toast',
    'route-series','route-count','route-distance','target-name','nav-disc','nav-arrow','progress',
    'speed','mode','mode-icon','sound-icon'
  ].map(id => [id,byId(id)]));
  const live = { started:false, paused:false, riding:true, nearBike:true, muted:false, finished:false };
  const button = (id, fn) => els[id].addEventListener('click', fn);
  const act = id => { if (typeof actions[id] === 'function') actions[id](); };
  const keys = new Set(), holdIds = {brake:null, boost:null}, orbitPts = new Map();
  let stickId = null, stickX = 0, stickY = 0, stickRadius = 29, centerX = 0, centerY = 0;
  let lookX = 0, lookY = 0, zoom = 0, pinch = 0, toastTimer = 0, error = false;
  const coarse = window.matchMedia('(any-pointer: coarse)');
  const setTouch = value => {const v=value?'true':'false'; if (root.dataset.touch!==v) root.dataset.touch=v;};
  const mediaTouch = () => setTouch(coarse.matches || (navigator.maxTouchPoints || 0)>0);
  mediaTouch();
  coarse.addEventListener?.('change',mediaTouch);
  window.addEventListener('pointerdown', e => { if (e.pointerType === 'touch') setTouch(true); }, {capture:true, passive:true});
  const playing = () => live.started && !live.paused && !error;
  const capture = (el,e) => {try { el.setPointerCapture(e.pointerId); } catch { /* pointer ended */ }};
  const release = (el,id) => {try { if (id!=null && el.hasPointerCapture(id)) el.releasePointerCapture(id); } catch { /* tab changed */ }};
  function stickOff() {
    const id=stickId; stickId=null; stickX=stickY=0;
    els.stick.classList.remove('engaged'); els['stick-knob'].style.transform='';
    release(els.stick,id);
  }
  function stopHold(id) {
    const pid=holdIds[id]; holdIds[id]=null; els[id].classList.remove('is-down'); release(els[id],pid);
  }
  function clearInput() {
    keys.clear(); stickOff(); stopHold('brake'); stopHold('boost');
    const ids=[...orbitPts.keys()]; orbitPts.clear(); ids.forEach(id=>release(canvas,id));
    canvas.classList.remove('dragging'); lookX=lookY=zoom=pinch=0;
  }
  window.addEventListener('blur',clearInput);
  document.addEventListener('visibilitychange',()=> {if(document.hidden) clearInput();});
  const triggerStart = () => {
    if (error || live.started || els.start.disabled) return;
    canvas.focus({preventScroll:true}); act('start');
  };
  button('start',triggerStart);
  button('pause',()=>{if(playing())act('pause');});
  button('resume',()=>{if(live.paused){canvas.focus({preventScroll:true});act('pause');}});
  button('mute',()=>act('mute'));
  button('reset',()=>act('reset'));
  button('mount',()=>{if(playing())act('mount');});
  button('bell',()=>{if(playing())act('bell');});
  button('reload',()=>location.reload());

  const movement = new Set(['KeyW','KeyS','KeyA','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight','Space']);
  const command = {KeyE:'mount', KeyB:'bell', KeyR:'reset', KeyM:'mute'};
  const keyFallback = {w:'KeyW',a:'KeyA',s:'KeyS',d:'KeyD',e:'KeyE',b:'KeyB',r:'KeyR',m:'KeyM',' ':'Space',Shift:'ShiftLeft'};
  const codeOf=e=> e.code && e.code!=='Unidentified' ? e.code : (keyFallback[e.key] || keyFallback[String(e.key).toLowerCase()] || e.key);
  window.addEventListener('keydown',e=>{
    if(e.ctrlKey||e.altKey||e.metaKey||e.isComposing||error)return;
    const c=codeOf(e);
    if(c==='Escape' && live.started) {e.preventDefault(); if(!e.repeat)act('pause'); return;}
    if(!live.started && (c==='Enter'||c==='Space') && e.target!==els.start) {
      e.preventDefault();if(!e.repeat)triggerStart();return;
    }
    if(!playing())return;
    if(movement.has(c)) { e.preventDefault();keys.add(c);return; }
    if(command[c]) { e.preventDefault(); if (!e.repeat) act(command[c]); }
  });
  window.addEventListener('keyup', e=>keys.delete(codeOf(e)));

  function setStick(e) {
    const dx=e.clientX-centerX,dy=e.clientY-centerY, len=Math.hypot(dx,dy);
    const reach=clamp(len,0,stickRadius), ux=len?dx/len:0,uy=len?dy/len:0;
    const q=clamp((reach/stickRadius-.09)/.91,0,1);
    stickX=ux*q;stickY=-uy*q;
    els['stick-knob'].style.transform='translate3d('+(ux*reach).toFixed(2)+'px,'+(uy*reach).toFixed(2)+'px,0)';
  }
  els.stick.addEventListener('pointerdown', e=>{
    if(!playing() || stickId!==null || (e.pointerType==='mouse' && e.button!==0))return;
    e.preventDefault();const r=els.stick.getBoundingClientRect(), k=els['stick-knob'].offsetWidth;
    centerX=r.left+r.width/2;centerY=r.top+r.height/2;stickRadius=Math.max(12,(r.width-k)/2-3);
    stickId=e.pointerId;capture(els.stick,e);els.stick.classList.add('engaged');setStick(e);
  });
  els.stick.addEventListener('pointermove',e=>{if(e.pointerId===stickId){e.preventDefault();setStick(e);}});
  for(const name of ['pointerup','pointercancel','lostpointercapture']) {
    els.stick.addEventListener(name,e=>{if(e.pointerId===stickId)stickOff();});
  }
  for(const id of ['brake','boost']){
    const el=els[id];
    el.addEventListener('pointerdown',e=>{
      if(!playing()||holdIds[id]!==null||(e.pointerType==='mouse'&&e.button!==0))return;
      e.preventDefault();holdIds[id]=e.pointerId;capture(el,e);el.classList.add('is-down');
    });
    for(const ev of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(ev,e=>{
      if(holdIds[id]===e.pointerId)stopHold(id);
    });
  }
  const fingersDistance=()=>{
    if(orbitPts.size!==2)return 0;
    const [p,q]=orbitPts.values();return Math.hypot(p.x-q.x,p.y-q.y);
  };
  canvas.addEventListener('pointerdown',e=>{
    if(!playing()||orbitPts.size>=2)return;
    if(e.pointerType==='mouse' && e.button!==0 && e.button!==2)return;
    e.preventDefault();canvas.focus({preventScroll:true});capture(canvas,e);
    orbitPts.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(orbitPts.size===2)pinch=fingersDistance();canvas.classList.add('dragging');
  });
  canvas.addEventListener('pointermove',e=>{
    const p=orbitPts.get(e.pointerId); if(!p||!playing())return;
    e.preventDefault(); const dx=e.clientX-p.x,dy=e.clientY-p.y;
    p.x=e.clientX;p.y=e.clientY;
    if(orbitPts.size===1){ lookX+=dx;lookY+=dy; }
    else {const next=fingersDistance();if(pinch>4 && next>4)zoom+=Math.log(pinch/next)*5;pinch=next;}
  });
  function orbitEnd(e){
    if(!orbitPts.has(e.pointerId))return;orbitPts.delete(e.pointerId);release(canvas,e.pointerId);pinch=0;
    if(!orbitPts.size)canvas.classList.remove('dragging');
  }
  for(const ev of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(ev,orbitEnd);
  canvas.addEventListener('contextmenu',e=>e.preventDefault());
  canvas.addEventListener('wheel',e=>{
    if(!playing())return;e.preventDefault();
    let delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?window.innerHeight:1);
    zoom+=clamp(delta/100,-2.5,2.5);
  },{passive:false});

  function sample(){
    let x=(keys.has('KeyD')||keys.has('ArrowRight')?1:0)-(keys.has('KeyA')||keys.has('ArrowLeft')?1:0)+stickX;
    let y=(keys.has('KeyW')||keys.has('ArrowUp')?1:0)-(keys.has('KeyS')||keys.has('ArrowDown')?1:0)+stickY;
    const mag=Math.hypot(x,y); if(mag>1){x/=mag;y/=mag;}
    const out=playing()?{x,y,lookX,lookY,brake:keys.has('Space')||holdIds.brake!==null,boost:keys.has('ShiftLeft')||keys.has('ShiftRight')||holdIds.boost!==null,zoom}:
       {x:0,y:0,lookX:0,lookY:0,brake:false,boost:false,zoom:0};
    lookX=lookY=zoom=0; return out;
  }

  let previousState='',previousTarget='',previousStep=-1,previousTotal=-1,previousAngle=NaN,previousSpeed=-1,
    previousDistance='',previousRiding=null,previousNear=null,previousMuted=null,previousFinish=null;
  function update(s={}){
    Object.assign(live,s);
    const view=error?'error':!live.started?'welcome':live.paused?'paused':'play';
    if(view!==previousState){
      root.dataset.view=view;els['pause-sheet'].hidden=view!=='paused';
      clearInput();if(view==='paused')els.resume.focus({preventScroll:true});
      if(view==='play'&&previousState==='paused')canvas.focus({preventScroll:true});
      previousState=view;
    }
    if(view==='error')return;
    const done=!!live.finished,step=Math.max(0,Math.floor(numeric(live.delivered))),total=Math.max(1,Math.floor(numeric(live.total,5)));
    if(previousFinish!==done){
      present(els['route-series'],done?'Все открытки вручены':'Рейс открыток');
      els['nav-arrow'].querySelector('use').setAttribute('href',done?'#i-check':'#i-nav');
      previousFinish=done;previousAngle=NaN;
    }
    if(previousStep!==step||previousTotal!==total){
      present(els['route-count'],Math.min(step,total)+'/'+total);els.progress.style.width=(100*clamp(step/total,0,1)).toFixed(2)+'%';
      previousStep=step;previousTotal=total;
    }
    const target=done?'Свободный маршрут':(live.targetName||'Первая остановка');
    if(previousTarget!==target){present(els['target-name'],target);previousTarget=target;}
    const dist=Number(live.targetDistance);
    const distText=done?'Гуляй по Порту Ветра':(Number.isFinite(dist)?Math.max(0,Math.round(dist))+' м до метки':'К золотой метке');
    if(previousDistance!==distText){present(els['route-distance'],distText);previousDistance=distText;}
    const angle=done?0:Math.round(numeric(live.targetAngle)*180/Math.PI);
    if(previousAngle!==angle){els['nav-arrow'].style.transform='rotate('+angle+'deg)';previousAngle=angle;}
    const speed=Math.max(0,Math.round(Math.abs(numeric(live.speedKmh))));
    if(speed!==previousSpeed){present(els.speed,String(speed));previousSpeed=speed;}
    const ride=!!live.riding, near=!!live.nearBike;
    if(ride!==previousRiding||near!==previousNear){
      present(els.mode,ride?'В седле':'Пешком');
      els['mode-icon'].setAttribute('href',ride?'#i-bike':'#i-walk');
      els['mount-icon'].setAttribute('href',ride?'#i-walk':'#i-bike');
      const actionLabel=ride?'Слезть':'Сесть';
      present(els['mount-label'],actionLabel);present(els['key-mode'],actionLabel.toLowerCase());
      els.mount.setAttribute('aria-label',ride?'Слезть с велосипеда':near?'Сесть на велосипед':'Сесть рядом с велосипедом');
      previousRiding=ride;previousNear=near;
    }
    if(live.muted!==previousMuted){
      els['sound-icon'].setAttribute('href',live.muted?'#i-muted':'#i-sound');
      els.mute.setAttribute('aria-label',live.muted?'Включить звук':'Выключить звук');
      els.mute.title=live.muted?'Включить звук (M)':'Выключить звук (M)';
      els.mute.setAttribute('aria-pressed',String(!!live.muted));previousMuted=live.muted;
    }
  }
  function toast(message){
    clearTimeout(toastTimer);present(els.toast,String(message||''));els.toast.classList.add('visible');
    toastTimer=window.setTimeout(()=>els.toast.classList.remove('visible'),2700);
  }
  function showError(message) {
    error=true;clearInput();root.dataset.view='error';els['error-sheet'].hidden=false;els['pause-sheet'].hidden=true;
    present(els['error-text'],message||'Обнови страницу или открой ссылку в браузере с поддержкой WebGL.');
    els.reload.focus({preventScroll:true});
  }
  update(live);
  present(els['start-label'],'Начать рейс');els.start.disabled=false;document.body.classList.add('ui-ready');
  return {sample,update,toast,showError};
}
