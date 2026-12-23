/* S4 instrument panel. Pointer-owned analog axes permit independent multitouch. */
import './style.css';
import './widgets.css';
import {createEnvironmentControls} from './environment-controls.js';
import {createLightControls} from './light-controls.js';
import {createWidgets} from './widgets.js';
import {createGarageControls} from './garage-ui.js';
import {createInstrument} from './instruments.js';

import {createFleetControls,buildLabel,fleetName} from './fleet-ui.js';
import './sandbox-ui.css';

const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
const finite=(v,f=0)=>Number.isFinite(Number(v))?Number(v):f;
const id=x=>document.getElementById(x);
const text=(el,v)=>{const s=String(v);if(el.textContent!==s)el.textContent=s;};
const attr=(el,k,v)=>{const s=String(v);if(el.getAttribute(k)!==s)el.setAttribute(k,s);};

export function createUI(actions={}) {
  const root=document.documentElement,canvas=id('game');
  const e=Object.fromEntries(['welcome','start','start-label','spec-mass','spec-nodes','view-label',
    'pause-sheet','error-sheet','error-text','resume-btn','mute-btn','sound-icon','sound-label','camera-btn','slow-btn','slow-label','wire-btn',
    'pause-btn','reset-btn','inspect-btn','steer','wheel-art','brake','throttle','handbrake','drive-range','direction-label','range-label','brake-label','brake-hint','gas-label','gas-hint',
    'fact-beams','fact-nodes','fact-mass','reload','sandbox-mode','sandbox-subject','spectate-btn','spectate-icon','spectate-label','spawn-here','spawn-dock','spawn-note','spawn-setup','next-config','pause-summary'].map(k=>[k,id(k)]));
  const s={started:false,paused:false,ready:false,spectator:false,activeId:null,fleet:[],fleetLimit:0,spawnValid:true,spawnReason:'',
    reverse:false,slow:false,wire:false,camera:'chase',muted:false};
  const coarse=matchMedia('(any-pointer:coarse)');
  function touch(value){const v=value?'true':'false';if(root.dataset.touch!==v)root.dataset.touch=v;}
  const adapt=()=>touch(coarse.matches || navigator.maxTouchPoints>0);
  adapt();coarse.addEventListener?.('change',adapt);
  addEventListener('pointerdown',a=>{if(a.pointerType==='touch')touch(true);},{capture:true,passive:true});
  const call=(name,...args)=>actions[name]?.(...args);
  const keys=new Set(), orbit=new Map(), slots={throttle:null,brake:null,handbrake:null};
  const amount={throttle:0,brake:0,handbrake:0};
  let steerPointer=null,steerMid=0,steerRange=1,steerVal=0,lookX=0,lookY=0,zoom=0,pinchDist=0,view='',failed=false,timer=0,lastWheel=NaN;
  let editor='off',pausedForLayout=false,widgets=null,flightStamp=null,lastId;
  const focusCanvas=()=>canvas.focus({preventScroll:true});
  const instruments=Object.fromEntries(['dial','digital','damage'].map(k=>[k,createInstrument(k,id('instrument-'+k))]));
  const environment=createEnvironmentControls(actions);
  const cars=()=>Array.isArray(s.fleet)?s.fleet:[];
  const full=()=>Number(s.fleetLimit)>0&&cars().length>=Number(s.fleetLimit);
  const spawnAllowed=()=>s.spectator&&!full()&&s.spawnValid!==false;
  const spawnReason=()=>full()?'Fleet full. Remove a car to make room.':s.spawnValid===false?(s.spawnReason||'Move to clear, open ground.'):'Look down to see the spawn spot.';
  function clearMenusInput(){clear();lighting.close();}
  function placeCar(config){
    if(!basePlay()||!spawnAllowed())return;
    clear();call('spawnCar',config);focusCanvas();
  }
  const garage=createGarageControls({
    canOpen:trigger=>!failed&&s.ready&&editor==='off'&&!environment.open&&!fleet.visible&&(!s.started||s.paused||(s.spectator&&trigger===e['spawn-setup'])),
    onOpen:clearMenusInput,
    getContext:trigger=>({mode:!s.started?'start':trigger===e['spawn-setup']?'spawn':'save',allowed:spawnAllowed(),reason:spawnReason()}),
    onPreference:cfg=>text(e['next-config'],buildLabel(cfg)),
    onAccept:(cfg,op)=>{
      clear();if(op==='start'){call('start',cfg);focusCanvas();}else if(op==='spawn')placeCar(cfg);else toast('Next car setup saved.');
    }
  });
  const fleet=createFleetControls({
    getState:()=>s,canOpen:()=>s.started&&s.ready&&!failed&&editor==='off'&&!environment.open&&!garage.open,
    onOpen:clearMenusInput,
    onDrive:id=>{clear();call('driveCar',id);focusCanvas();},
    onRemove:(id,last)=>{clear();call('removeCar',id);if(last){if(s.paused)call('pause');focusCanvas();}},
    onFly:()=>{clear();if(s.paused)call('pause');if(!s.spectator)call('spectate');focusCanvas();}
  });
  const basePlay=()=>s.started&&!s.paused&&!failed&&editor==='off'&&!environment.open&&!garage.open&&!fleet.visible;
  const run=()=>basePlay()&&!s.spectator&&!lighting.open;
  const flightAllowed=()=>basePlay()&&s.spectator&&!lighting.open;
  const freeLook=()=>basePlay()&&!lighting.open;
  const lighting=createLightControls(call,()=>basePlay()&&!s.spectator);
  id('lights-btn').addEventListener('click',clear);
  // The press that dismisses the non-modal light panel must not also latch
  // a pedal, grab the steering wheel, or start a camera drag underneath it.
  const menuPresses=new WeakSet();
  window.addEventListener('pointerdown',evt=>{if(lighting.open)menuPresses.add(evt);},{capture:true,passive:true});
  function capture(el,evt){try{el.setPointerCapture(evt.pointerId);}catch{}}
  function release(el,p){try{if(p!=null&&el.hasPointerCapture(p))el.releasePointerCapture(p);}catch{}}
  function wheel(v){
    const val=Math.round(clamp(v,-1,1)*112);
    if(lastWheel!==val){e['wheel-art'].style.transform='rotate('+val+'deg)';lastWheel=val;}
  }
  function stopSteer(){
    const p=steerPointer;steerPointer=null;steerVal=0;
    e.steer.classList.remove('engaged');wheel(0);release(e.steer,p);
  }
  function stopPedal(k){
    const p=slots[k]?.id;slots[k]=null;amount[k]=0;e[k].classList.remove('is-down');
    if(k!=='handbrake')e[k].style.removeProperty('--press');
    release(e[k],p);
  }
  function clear(){
    keys.clear();stopSteer();Object.keys(slots).forEach(stopPedal);
    const ids=[...orbit.keys()];orbit.clear();ids.forEach(p=>release(canvas,p));
    canvas.classList.remove('dragging');lookX=lookY=zoom=pinchDist=0;
  }
  window.addEventListener('blur',clear);window.addEventListener('orientationchange',clear);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)clear();});
  const start=()=>{if(!failed&&!s.started&&s.ready&&!garage.open){call('start',garage.value);focusCanvas();}};
  e.start.addEventListener('click',start);
  e['pause-btn'].addEventListener('click',()=>{if(basePlay())call('pause');});
  e['resume-btn'].addEventListener('click',()=>{if(s.paused&&!failed){call('pause');focusCanvas();}});
  for(const [which,op] of [['reset-btn','reset'],['camera-btn','camera'],['slow-btn','slow'],['wire-btn','wire'],['inspect-btn','inspect']])
    e[which].addEventListener('click',()=>{if((op==='slow'?basePlay():run())){call(op);focusCanvas();}});
  e['mute-btn'].addEventListener('click',()=>call('mute'));
  e.reload.addEventListener('click',()=>location.reload());
  function toggleFlight(){if(!basePlay()||s.spectator&&!cars().length)return;clearMenusInput();call('spectate');focusCanvas();}
  e['spectate-btn'].addEventListener('click',toggleFlight);
  e['spawn-here'].addEventListener('click',()=>placeCar(garage.value));
  id('pause-sheet').addEventListener('keydown',a=>{
    if(a.key!=='Tab'||garage.open||fleet.visible||environment.open||editor!=='off')return;
    const elements=[...id('pause-sheet').querySelectorAll('button:not(:disabled),summary,[tabindex="0"]')].filter(o=>o.getClientRects().length);
    if(a.shiftKey&&document.activeElement===elements[0]){a.preventDefault();elements.at(-1)?.focus();}
    else if(!a.shiftKey&&document.activeElement===elements.at(-1)){a.preventDefault();elements[0]?.focus();}
  });
  const move=new Set(['KeyW','KeyS','KeyA','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space']);
  const commands={KeyF:'inspect',KeyC:'camera',KeyT:'slow',KeyX:'wire',KeyR:'reset',KeyM:'mute'};
  const fallback={w:'KeyW',s:'KeyS',a:'KeyA',d:'KeyD',r:'KeyR',c:'KeyC',f:'KeyF',t:'KeyT',x:'KeyX',m:'KeyM',v:'KeyV',g:'KeyG',b:'KeyB',j:'KeyJ',' ':'Space'};
  const code=a=>a.code&&a.code!=='Unidentified'?a.code:(fallback[String(a.key).toLowerCase()]||a.key);
  window.addEventListener('keydown',a=>{
    if(a.metaKey||a.ctrlKey||a.altKey||a.isComposing||a.defaultPrevented||failed)return;
    const c=code(a);
    if(garage.open||fleet.visible)return; // Native dialogs own Escape, radios and focus.
    if(environment.open){if(c==='Escape'){a.preventDefault();environment.close();}return;}
    if(editor!=='off'){if(c==='Escape'){a.preventDefault();widgets?.close();}return;}
    if(c==='Escape'&&lighting.open){a.preventDefault();lighting.close();return;}
    if(c==='Escape'&&s.started){a.preventDefault();if(!a.repeat)call('pause');return;}
    const field=a.target?.closest?.('input,textarea,select,[contenteditable="true"]');
    const activate=a.target?.closest?.('button,summary,a[href]');
    if(field||activate&&(c==='Enter'||c==='Space'))return; // preserve native keyboard activation
    if(!s.started&&(c==='Enter'||c==='Space')){a.preventDefault();if(!a.repeat)start();return;}
    if(!basePlay())return;
    if(!s.spectator&&lighting.key(c,a.key)){a.preventDefault();if(!a.repeat)lighting.activate(c,a.key);return;}
    if(lighting.open)return;
    if(['KeyV','KeyG','KeyJ','KeyB'].includes(c)){
      if(c==='KeyB'&&!s.spectator)return;
      a.preventDefault();if(a.repeat)return;
      if(c==='KeyV')toggleFlight();else if(c==='KeyG')fleet.open();else if(c==='KeyJ'&&(cars().length>1||s.spectator&&cars().length)){clear();call('nextCar');focusCanvas();}
      else if(c==='KeyB')garage.openFrom(e['spawn-setup']);return;
    }
    if(!s.spectator&&move.has(c)){a.preventDefault();if(!a.repeat||keys.has(c))keys.add(c);return;}
    if(commands[c]&&(!s.spectator||c==='KeyT'||c==='KeyM')){a.preventDefault();if(!a.repeat)call(commands[c]);}
  });
  window.addEventListener('keyup',a=>keys.delete(code(a)));

  function setSteer(evt){
    const raw=clamp((evt.clientX-steerMid)/steerRange,-1,1);
    steerVal=Math.sign(raw)*Math.max(0,(Math.abs(raw)-.045)/.955);
    wheel(steerVal);
  }
  e.steer.addEventListener('pointerdown',a=>{
    if(menuPresses.has(a)||!run()||steerPointer!=null||(a.pointerType==='mouse'&&a.button!==0))return;
    a.preventDefault();const r=e.steer.getBoundingClientRect();
    steerMid=r.left+r.width/2;steerRange=Math.max(15,r.width*.40);steerPointer=a.pointerId;
    capture(e.steer,a);e.steer.classList.add('engaged');setSteer(a);
  });
  e.steer.addEventListener('pointermove',a=>{if(a.pointerId===steerPointer){a.preventDefault();setSteer(a);}});
  for(const event of ['pointerup','pointercancel','lostpointercapture'])e.steer.addEventListener(event,a=>{if(a.pointerId===steerPointer)stopSteer();});
  for(const k of Object.keys(slots)){
    const el=e[k];
    el.addEventListener('pointerdown',a=>{
      if(menuPresses.has(a)||!run()||slots[k]||(a.pointerType==='mouse'&&a.button!==0))return;
      a.preventDefault();const h=el.getBoundingClientRect().height;
      slots[k]={id:a.pointerId,y:a.clientY,travel:Math.max(27,h*.67)};
      amount[k]=1;capture(el,a);el.classList.add('is-down');
      if(k!=='handbrake')el.style.setProperty('--press','100%');
    });
    el.addEventListener('pointermove',a=>{
      const slot=slots[k];if(!slot||slot.id!==a.pointerId||k==='handbrake')return;
      a.preventDefault();amount[k]=clamp(1-(a.clientY-slot.y)/slot.travel,0,1);
      el.style.setProperty('--press',Math.round(amount[k]*100)+'%');
    });
    for(const ev of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(ev,a=>{
      if(slots[k]?.id===a.pointerId)stopPedal(k);
    });
  }

  function gapBetween(){if(orbit.size!==2)return 0;const [p,q]=orbit.values();return Math.hypot(p.x-q.x,p.y-q.y);}
  canvas.addEventListener('pointerdown',a=>{
    if(menuPresses.has(a)||!freeLook()||orbit.size>=2||(a.pointerType==='mouse'&&a.button!==0&&a.button!==2))return;
    a.preventDefault();canvas.focus({preventScroll:true});capture(canvas,a);orbit.set(a.pointerId,{x:a.clientX,y:a.clientY});
    if(orbit.size===2)pinchDist=gapBetween();canvas.classList.add('dragging');
  });
  canvas.addEventListener('pointermove',a=>{
    const p=orbit.get(a.pointerId);if(!p||!freeLook())return;a.preventDefault();
    const dx=a.clientX-p.x,dy=a.clientY-p.y;p.x=a.clientX;p.y=a.clientY;
    if(orbit.size===1){lookX+=dx;lookY+=dy;}
    else{const d=gapBetween();if(d>4&&pinchDist>4)zoom+=Math.log(pinchDist/d)*5;pinchDist=d;}
  });
  for(const ev of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(ev,a=>{
    if(!orbit.has(a.pointerId))return;orbit.delete(a.pointerId);release(canvas,a.pointerId);pinchDist=0;
    if(!orbit.size)canvas.classList.remove('dragging');
  });
  canvas.addEventListener('wheel',a=>{
    if(!freeLook())return;a.preventDefault();zoom+=clamp(a.deltaY*(a.deltaMode===1?16:a.deltaMode===2?innerHeight:1)/100,-2.5,2.5);
  },{passive:false});
  canvas.addEventListener('contextmenu',a=>a.preventDefault());

  function sample(){
    const valid=run(),looking=freeLook(),left=keys.has('KeyA')||keys.has('ArrowLeft'),right=keys.has('KeyD')||keys.has('ArrowRight');
    const steer=valid?clamp((+right)-(+left)+steerVal,-1,1):0;
    if(root.dataset.touch==='true')wheel(steer);
    const out={steer,throttle:valid?Math.max(amount.throttle,+(keys.has('KeyW')||keys.has('ArrowUp'))):0,
      brake:valid?Math.max(amount.brake,+(keys.has('KeyS')||keys.has('ArrowDown'))):0,
      handbrake:valid?Math.max(amount.handbrake,+keys.has('Space')):0,lookX:looking?lookX:0,lookY:looking?lookY:0,zoom:looking?zoom:0};
    lookX=lookY=zoom=0;return out;
  }

  function update(partial={}){
    Object.assign(s,partial);
    const next=failed?'error':!s.started?'welcome':s.paused&&editor==='off'?'paused':'play';
    if(view!==next){
      const last=view;view=next;root.dataset.view=next;clear();widgets?.request();e['pause-sheet'].hidden=next!=='paused';
      if(next==='paused')e['resume-btn'].focus({preventScroll:true});else if(next==='play'&&last==='paused')focusCanvas();
    }
    if(flightStamp!==s.spectator||lastId!==s.activeId){
      clear();lighting.close();root.dataset.sandboxMode=s.spectator?'flight':'drive';flightStamp=s.spectator;lastId=s.activeId;widgets?.request();
    }
    e.start.disabled=!s.ready||failed;text(e['start-label'],s.ready?'Enter sandbox':'Loading…');garage.setReady(s.ready&&!failed);
    if(failed)return;
    const all=cars(),count=all.length,current=all.find(v=>v.id===s.activeId);
    text(e['sandbox-mode'],s.spectator?'SPECTATOR':'DRIVING');text(e['sandbox-subject'],s.spectator?'Free flight':fleetName(current?.id));
    const switchLabel=s.spectator?'Drive car':'Free flight';text(e['spectate-label'],switchLabel);
    attr(e['spectate-icon'],'href',s.spectator?'#i-drive':'#i-flight');attr(e['spectate-btn'],'aria-label',s.spectator?'Return to a car':'Enter free flight');
    e['spectate-btn'].hidden=s.spectator&&count===0;e['spawn-dock'].hidden=!s.spectator;e['spawn-here'].disabled=!spawnAllowed();text(e['spawn-note'],spawnReason());
    attr(e['spawn-note'],'data-blocked',!spawnAllowed());text(e['pause-summary'],(s.spectator?'Free flight':fleetName(current?.id))+' · '+count+(count===1?' car on the map':' cars on the map'));
    fleet.update();
    const reverse=!!s.reverse;
    text(e['direction-label'],reverse?'R':'D');text(e['range-label'],reverse?'Reverse':'Drive');
    attr(e['drive-range'],'data-range',reverse?'R':'D');
    text(e['brake-label'],reverse?'Reverse':'Brake');text(e['brake-hint'],reverse?'back up':'hold: reverse');
    text(e['gas-label'],reverse?'Forward':'Gas');text(e['gas-hint'],reverse?'brake first':'forward');
    attr(e.brake,'aria-label',reverse?'Reverse throttle':'Brake; hold to reverse');
    attr(e.throttle,'aria-label',reverse?'Brake; hold to move forward':'Forward throttle');
    const viewNames={chase:'Chase',cockpit:'Cockpit',hood:'Hood',inspect:'Inspection'},nextView=s.camera==='chase'?'cockpit':s.camera==='cockpit'?'hood':'chase';
    text(e['view-label'],viewNames[s.camera]||'Chase');attr(e['camera-btn'],'title','Camera: '+(viewNames[s.camera]||'Chase')+' · Next: '+nextView+' (C)');
    text(e['slow-label'],s.slow?'×0.25':'Slow');attr(e['camera-btn'],'aria-label','Switch camera to '+nextView);
    attr(e['camera-btn'],'data-view',s.camera);attr(e['slow-btn'],'aria-pressed',!!s.slow);attr(e['wire-btn'],'aria-pressed',!!s.wire);attr(e['inspect-btn'],'aria-pressed',s.camera==='inspect');
    attr(e['sound-icon'],'href',s.muted?'#i-muted':'#i-sound');text(e['sound-label'],s.muted?'Unmute':'Mute');
    if(s.mass!=null&&Number.isFinite(Number(s.mass))){const m=Math.round(s.mass)+' kg';text(e['spec-mass'],m);text(e['fact-mass'],m);}
    if(s.nodes!=null&&Number.isFinite(Number(s.nodes))){const n=Math.round(s.nodes)+' nodes';text(e['spec-nodes'],n);text(e['fact-nodes'],n);}
    if(s.beams!=null&&Number.isFinite(Number(s.beams)))text(e['fact-beams'],Math.round(s.beams)+' beams');
    environment.update(s);lighting.update(s);widgets?.update(s);
    if(s.started&&!s.spectator)for(const k in instruments)if(widgets?.visible(k)!==false)instruments[k].update(s);
  }
  function toast(msg){widgets?.post(msg);}
  function showError(msg){
    failed=true;garage.close(false);fleet.close(false);lighting.close();clear();view='error';root.dataset.view='error';e['error-sheet'].hidden=false;e['pause-sheet'].hidden=true;
    text(e['error-text'],msg||'WebGL 2 is required. Enable hardware acceleration or try another browser.');
    e.reload.focus({preventScroll:true});
  }
  widgets=createWidgets({canEdit:()=>s.started&&!failed&&!fleet.visible&&!garage.open&&!environment.open,onMode:(next,prev)=>{
    editor=next;clear();lighting.close();
    if(prev==='off'&&next!=='off'){pausedForLayout=!s.paused;if(pausedForLayout)call('pause');}
    if(next==='off'&&prev!=='off'){if(pausedForLayout&&s.paused)call('pause');pausedForLayout=false;}
    update(s);if(next==='off')canvas.focus({preventScroll:true});
  }});
  update(s);
  return {sample,update,toast,showError,flightAllowed,clearInputs:clear};
}
