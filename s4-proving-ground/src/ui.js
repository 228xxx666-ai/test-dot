/* S4 instrument panel. Pointer-owned analog axes permit independent multitouch. */
import './style.css';
import './widgets.css';
import {createEnvironmentControls} from './environment-controls.js';
import {createLightControls} from './light-controls.js';
import {createWidgets} from './widgets.js';
import {createInstrument} from './instruments.js';

const tracks=[
  {name:'Barrier',brief:'Drive into the barrier.'},
  {name:'Suspension',brief:'Cross the ridges and ramp.'},
  {name:'Free drive',brief:'Choose a lane and compare grip.'},
  {name:'Glass',brief:'Drive under the impact rig.'}
];
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
const finite=(v,f=0)=>Number.isFinite(Number(v))?Number(v):f;
const id=x=>document.getElementById(x);
const text=(el,v)=>{const s=String(v);if(el.textContent!==s)el.textContent=s;};
const attr=(el,k,v)=>{const s=String(v);if(el.getAttribute(k)!==s)el.setAttribute(k,s);};

export function createUI(actions={}) {
  const root=document.documentElement,canvas=id('game');
  const e=Object.fromEntries(['welcome','start','start-label','spec-mass','spec-nodes','scenario-brief','intro-series',
    'scenario-code','scenario-name','damage-fill','damage-value','lost-value','view-label',
    'pause-sheet','error-sheet','error-text','resume-btn','mute-btn','sound-icon','sound-label','camera-btn','surface-readout','surface-label','slow-btn','slow-label','wire-btn','wire-note',
    'pause-btn','reset-btn','steer','wheel-art','brake','throttle','handbrake','drive-range','direction-label','range-label','brake-label','brake-hint','gas-label','gas-hint','crush-row','nose-crush','wire-reference','bent-count','break-count',
    'fact-beams','fact-nodes','fact-mass','reload'].map(k=>[k,id(k)]));
  const options=[...document.querySelectorAll('button[data-sc]')],runOptions=[...document.querySelectorAll('button[data-run]')],runRows=[...document.querySelectorAll('[data-runup-row]')];
  const padOpts=[...document.querySelectorAll('button[data-pad]')],padRows=[...document.querySelectorAll('[data-pad-row]')];
  const glassOpts=[...document.querySelectorAll('button[data-glass-test]')],glassRows=[...document.querySelectorAll('[data-glass-row]')];
  const s={glassTest:0,padIndex:0,started:false,paused:false,ready:false,scenario:0,runup:1,reverse:false,slow:false,wire:false,camera:'chase',muted:false};
  const coarse=matchMedia('(any-pointer:coarse)');
  function touch(value){const v=value?'true':'false';if(root.dataset.touch!==v)root.dataset.touch=v;}
  const adapt=()=>touch(coarse.matches || navigator.maxTouchPoints>0);
  adapt();coarse.addEventListener?.('change',adapt);
  addEventListener('pointerdown',a=>{if(a.pointerType==='touch')touch(true);},{capture:true,passive:true});
  const call=(name,...args)=>{if(typeof actions[name]==='function')actions[name](...args);};
  const keys=new Set(), orbit=new Map(), slots={throttle:null,brake:null,handbrake:null};
  const amount={throttle:0,brake:0,handbrake:0};
  let steerPointer=null,steerMid=0,steerRange=1,steerVal=0,lookX=0,lookY=0,zoom=0,pinchDist=0,view='',failed=false,timer=0,lastWheel=NaN;
  let editor='off',pausedForLayout=false,widgets=null;
  const instruments=Object.fromEntries(['dial','digital','damage'].map(k=>[k,createInstrument(k,id('instrument-'+k))]));
  const environment=createEnvironmentControls(actions);
  const run=()=>s.started&&!s.paused&&!failed&&editor==='off'&&!environment.open;
  const lighting=createLightControls(call,run);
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
  const start=()=>{if(!failed&&!s.started&&s.ready){canvas.focus({preventScroll:true});call('start');}};
  e.start.addEventListener('click',start);
  e['pause-btn'].addEventListener('click',()=>{if(run())call('pause');});
  e['resume-btn'].addEventListener('click',()=>{if(s.paused&&!failed){call('pause');canvas.focus({preventScroll:true});}});
  for(const [which,op] of [['reset-btn','reset'],['camera-btn','camera'],['slow-btn','slow'],['wire-btn','wire'],['crush-row','inspect']])
    e[which].addEventListener('click',()=>{if(run())call(op);});
  e['mute-btn'].addEventListener('click',()=>call('mute'));
  e.reload.addEventListener('click',()=>location.reload());
  options.forEach(btn=>btn.addEventListener('click',()=>{
    const sc=Number(btn.dataset.sc);if(!s.ready||failed||Number(s.scenario)===sc)return;
    call('scenario',sc);
  }));

  runOptions.forEach(btn=>btn.addEventListener('click',()=>{
    const i=Number(btn.dataset.run);if(!s.ready||failed||Number(s.scenario)!==0||Number(s.runup)===i)return;
    call('runup',i);
  }));

  padOpts.forEach(btn=>btn.addEventListener('click',()=>{
    const i=Number(btn.dataset.pad);if(!s.ready||failed||Number(s.scenario)!==2||Number(s.padIndex)===i)return;
    call('pad',i);
  }));
  glassOpts.forEach(btn=>btn.addEventListener('click',()=>{
    const i=Number(btn.dataset.glassTest);if(!s.ready||failed||Number(s.scenario)!==3||Number(s.glassTest)===i)return;
    call('glassTest',i);
  }));
  const move=new Set(['KeyW','KeyS','KeyA','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space']);
  const commands={KeyF:'inspect',KeyC:'camera',KeyT:'slow',KeyX:'wire',KeyR:'reset',KeyM:'mute'};
  const fallback={w:'KeyW',s:'KeyS',a:'KeyA',d:'KeyD',r:'KeyR',c:'KeyC',f:'KeyF',t:'KeyT',x:'KeyX',m:'KeyM',' ':'Space'};
  const code=a=>a.code&&a.code!=='Unidentified'?a.code:(fallback[String(a.key).toLowerCase()]||a.key);
  window.addEventListener('keydown',a=>{
    if(a.metaKey||a.ctrlKey||a.altKey||a.isComposing||failed)return;
    const c=code(a);
    if(environment.open){if(c==='Escape'){a.preventDefault();environment.close();}return;}
    if(editor!=='off'){if(c==='Escape'){a.preventDefault();widgets?.close();}return;}
    if(c==='Escape'&&lighting.open){a.preventDefault();lighting.close();return;}
    if(c==='Escape'&&s.started){a.preventDefault();if(!a.repeat)call('pause');return;}
    if(!s.started&&(c==='Enter'||c==='Space')&&a.target?.tagName!=='BUTTON'){
      a.preventDefault();if(!a.repeat)start();return;}
    if(!run())return;
    if(lighting.key(c,a.key)){a.preventDefault();if(!a.repeat)lighting.activate(c,a.key);return;}
    if(move.has(c)){a.preventDefault();keys.add(c);return;}
    if(commands[c]){a.preventDefault();if(!a.repeat)call(commands[c]);}
  });
  window.addEventListener('keyup',a=>keys.delete(code(a)));

  function setSteer(evt){
    const raw=clamp((evt.clientX-steerMid)/steerRange,-1,1);
    steerVal=Math.sign(raw)*Math.max(0,(Math.abs(raw)-.045)/.955);
    wheel(steerVal);
  }
  e.steer.addEventListener('pointerdown',a=>{
    if(!run()||steerPointer!=null||(a.pointerType==='mouse'&&a.button!==0))return;
    a.preventDefault();const r=e.steer.getBoundingClientRect();
    steerMid=r.left+r.width/2;steerRange=Math.max(15,r.width*.40);steerPointer=a.pointerId;
    capture(e.steer,a);e.steer.classList.add('engaged');setSteer(a);
  });
  e.steer.addEventListener('pointermove',a=>{if(a.pointerId===steerPointer){a.preventDefault();setSteer(a);}});
  for(const event of ['pointerup','pointercancel','lostpointercapture'])e.steer.addEventListener(event,a=>{if(a.pointerId===steerPointer)stopSteer();});
  for(const k of Object.keys(slots)){
    const el=e[k];
    el.addEventListener('pointerdown',a=>{
      if(!run()||slots[k]||(a.pointerType==='mouse'&&a.button!==0))return;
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
    if(!run()||orbit.size>=2||(a.pointerType==='mouse'&&a.button!==0&&a.button!==2))return;
    a.preventDefault();canvas.focus({preventScroll:true});capture(canvas,a);orbit.set(a.pointerId,{x:a.clientX,y:a.clientY});
    if(orbit.size===2)pinchDist=gapBetween();canvas.classList.add('dragging');
  });
  canvas.addEventListener('pointermove',a=>{
    const p=orbit.get(a.pointerId);if(!p||!run())return;a.preventDefault();
    const dx=a.clientX-p.x,dy=a.clientY-p.y;p.x=a.clientX;p.y=a.clientY;
    if(orbit.size===1){lookX+=dx;lookY+=dy;}
    else{const d=gapBetween();if(d>4&&pinchDist>4)zoom+=Math.log(pinchDist/d)*5;pinchDist=d;}
  });
  for(const ev of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(ev,a=>{
    if(!orbit.has(a.pointerId))return;orbit.delete(a.pointerId);release(canvas,a.pointerId);pinchDist=0;
    if(!orbit.size)canvas.classList.remove('dragging');
  });
  canvas.addEventListener('wheel',a=>{
    if(!run())return;a.preventDefault();zoom+=clamp(a.deltaY*(a.deltaMode===1?16:a.deltaMode===2?innerHeight:1)/100,-2.5,2.5);
  },{passive:false});
  canvas.addEventListener('contextmenu',a=>a.preventDefault());

  function sample(){
    const valid=run(),left=keys.has('KeyA')||keys.has('ArrowLeft'),right=keys.has('KeyD')||keys.has('ArrowRight');
    const steer=valid?clamp((+right)-(+left)+steerVal,-1,1):0;
    if(root.dataset.touch==='true')wheel(steer);
    const out={steer,throttle:valid?Math.max(amount.throttle,+(keys.has('KeyW')||keys.has('ArrowUp'))):0,
      brake:valid?Math.max(amount.brake,+(keys.has('KeyS')||keys.has('ArrowDown'))):0,
      handbrake:valid?Math.max(amount.handbrake,+keys.has('Space')):0,lookX:valid?lookX:0,lookY:valid?lookY:0,zoom:valid?zoom:0};
    lookX=lookY=zoom=0;return out;
  }

  let oldScenario=-1,oldRunup=-1,oldGlass=-1,oldPad=-1,oldDamage=-1,oldRpmPct=-1;
  function update(partial={}){
    Object.assign(s,partial);
    const next=failed?'error':!s.started?'welcome':s.paused&&editor==='off'?'paused':'play';
    if(view!==next){
      const last=view;view=next;root.dataset.view=next;clear();widgets?.request();e['pause-sheet'].hidden=next!=='paused';
      if(next==='paused')e['resume-btn'].focus({preventScroll:true});else if(next==='play'&&last==='paused')canvas.focus({preventScroll:true});
    }
    e.start.disabled=!s.ready || failed;text(e['start-label'],s.ready?'Drive':'Loading…');
    if(failed)return;
    const sc=clamp(Math.floor(finite(s.scenario)),0,tracks.length-1);
    if(sc!==oldScenario){
      const num=String(sc+1).padStart(2,'0')+' / 04';text(e['intro-series'],num);text(e['scenario-code'],num);
      text(e['scenario-name'],tracks[sc].name);text(e['scenario-brief'],tracks[sc].brief);
      options.forEach(btn=>attr(btn,'aria-pressed',Number(btn.dataset.sc)===sc));runRows.forEach(row=>{row.hidden=sc!==0;});padRows.forEach(row=>{row.hidden=sc!==2;});glassRows.forEach(row=>{row.hidden=sc!==3;});oldScenario=sc;
    }
    const glassTest=clamp(Math.round(finite(s.glassTest)),0,1);
    if(glassTest!==oldGlass){glassOpts.forEach(btn=>attr(btn,'aria-pressed',Number(btn.dataset.glassTest)===glassTest));oldGlass=glassTest;}
    const runup=clamp(Math.round(finite(s.runup,1)),0,2);
    if(runup!==oldRunup){runOptions.forEach(btn=>attr(btn,'aria-pressed',Number(btn.dataset.run)===runup));oldRunup=runup;}
    const pad=clamp(Math.round(finite(s.padIndex)),0,3);
    if(pad!==oldPad){padOpts.forEach(btn=>attr(btn,'aria-pressed',Number(btn.dataset.pad)===pad));oldPad=pad;}
    text(e['surface-label'],s.surfaceLabel||'Dry asphalt');attr(e['surface-readout'],'data-surface',s.surfaceId||'asphalt');
    const a=clamp(finite(s.damage),0,100), pct=Math.round(a*10)/10;
    if(oldDamage!==pct){
      text(e['damage-value'],(pct>0&&pct<1?String(pct):Math.round(pct))+'%');
      e['damage-fill'].style.width=pct+'%';oldDamage=pct;
    }
    text(e['lost-value'],Math.max(0,Math.floor(finite(s.detached))));
    const reverse=!!s.reverse;
    text(e['direction-label'],reverse?'R':'D');text(e['range-label'],reverse?'Reverse':'Drive');
    attr(e['drive-range'],'data-range',reverse?'R':'D');
    text(e['brake-label'],reverse?'Reverse':'Brake');text(e['brake-hint'],reverse?'back up':'hold: reverse');
    text(e['gas-label'],reverse?'Forward':'Gas');text(e['gas-hint'],reverse?'brake first':'forward');
    attr(e.brake,'aria-label',reverse?'Reverse throttle':'Brake; hold to reverse');
    attr(e.throttle,'aria-label',reverse?'Brake; hold to move forward':'Forward throttle');
    const cm=Math.max(0,Math.round(finite(s.frontCrushCm)));
    e['crush-row'].hidden=cm<2;e['wire-reference'].hidden=cm<2;text(e['nose-crush'],cm+' cm');
    text(e['bent-count'],Math.max(0,Math.round(finite(s.plastified))));
    text(e['break-count'],Math.max(0,Math.round(finite(s.broken))));
    const viewNames={chase:'Chase',cockpit:'Cockpit',hood:'Hood',inspect:'Inspection'},nextView=s.camera==='chase'?'cockpit':s.camera==='cockpit'?'hood':'chase';
    text(e['view-label'],viewNames[s.camera]||'Chase');attr(e['camera-btn'],'title','Camera: '+(viewNames[s.camera]||'Chase')+' · Next: '+nextView+' (C)');
    text(e['slow-label'],s.slow?'×0.25':'Slow');attr(e['camera-btn'],'aria-label','Switch camera to '+nextView);
    attr(e['camera-btn'],'data-view',s.camera);attr(e['slow-btn'],'aria-pressed',!!s.slow);attr(e['wire-btn'],'aria-pressed',!!s.wire);e['wire-note'].hidden=!s.wire;
    attr(e['sound-icon'],'href',s.muted?'#i-muted':'#i-sound');text(e['sound-label'],s.muted?'Unmute':'Mute');
    if(s.mass!=null&&Number.isFinite(Number(s.mass))){const m=Math.round(s.mass)+' kg';text(e['spec-mass'],m);text(e['fact-mass'],m);}
    if(s.nodes!=null&&Number.isFinite(Number(s.nodes))){const n=Math.round(s.nodes)+' nodes';text(e['spec-nodes'],n);text(e['fact-nodes'],n);}
    if(s.beams!=null&&Number.isFinite(Number(s.beams)))text(e['fact-beams'],Math.round(s.beams)+' beams');
    environment.update(s);lighting.update(s);widgets?.update(s);
    if(s.started)for(const k in instruments)if(widgets?.visible(k)!==false)instruments[k].update(s);
  }
  function toast(msg){widgets?.post(msg);}
  function showError(msg){
    failed=true;clear();view='error';root.dataset.view='error';e['error-sheet'].hidden=false;e['pause-sheet'].hidden=true;
    text(e['error-text'],msg||'WebGL 2 is required. Enable hardware acceleration or try another browser.');
    e.reload.focus({preventScroll:true});
  }
  widgets=createWidgets({canEdit:()=>s.started&&!failed,onMode:(next,prev)=>{
    editor=next;clear();lighting.close();
    if(prev==='off'&&next!=='off'){pausedForLayout=!s.paused;if(pausedForLayout)call('pause');}
    if(next==='off'&&prev!=='off'){if(pausedForLayout&&s.paused)call('pause');pausedForLayout=false;}
    update(s);if(next==='off')canvas.focus({preventScroll:true});
  }});
  update(s);
  return {sample,update,toast,showError};
}
