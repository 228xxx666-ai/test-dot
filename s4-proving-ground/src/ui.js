/* S4 instrument panel. Pointer-owned analog axes permit independent multitouch. */
import './style.css';

const tracks = [
  {name:'Барьер',brief:'Разгони седан к стенду и посмотри, как складывается кузов.'},
  {name:'Подвеска',brief:'Пройди неровности и уклон. Следи за ходом колёс и креном кузова.'},
  {name:'Свободный заезд',brief:'Испытай машину на просторной площадке: повороты, слалом и свободный разгон.'}
];
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
const finite=(v,f=0)=>Number.isFinite(Number(v))?Number(v):f;
const id=x=>document.getElementById(x);
const text=(el,v)=>{const s=String(v);if(el.textContent!==s)el.textContent=s;};
const attr=(el,k,v)=>{const s=String(v);if(el.getAttribute(k)!==s)el.setAttribute(k,s);};

export function createUI(actions={}) {
  const root=document.documentElement,canvas=id('game');
  const e=Object.fromEntries(['welcome','start','start-label','spec-mass','spec-nodes','scenario-brief','intro-series',
    'scenario-code','scenario-name','speed','gear','rpm','rpm-fill','damage-fill','damage-value','lost-value','view-label',
    'pause-sheet','error-sheet','error-text','resume-btn','mute-btn','sound-icon','sound-label','camera-btn','slow-btn','slow-label','wire-btn','wire-note',
    'pause-btn','reset-btn','steer','wheel-art','brake','throttle','handbrake','reverse-btn','direction-label','toast',
    'fact-beams','fact-nodes','fact-mass','reload'].map(k=>[k,id(k)]));
  const options=[...document.querySelectorAll('button[data-sc]')];
  const s={started:false,paused:false,ready:false,scenario:0,reverse:false,slow:false,wire:false,camera:'chase',muted:false};
  const coarse=matchMedia('(any-pointer:coarse)');
  function touch(value){const v=value?'true':'false';if(root.dataset.touch!==v)root.dataset.touch=v;}
  const adapt=()=>touch(coarse.matches || navigator.maxTouchPoints>0);
  adapt();coarse.addEventListener?.('change',adapt);
  addEventListener('pointerdown',a=>{if(a.pointerType==='touch')touch(true);},{capture:true,passive:true});
  const call=(name,...args)=>{if(typeof actions[name]==='function')actions[name](...args);};
  const keys=new Set(), orbit=new Map(), slots={throttle:null,brake:null,handbrake:null};
  const amount={throttle:0,brake:0,handbrake:0};
  let steerPointer=null,steerMid=0,steerRange=1,steerVal=0,lookX=0,lookY=0,zoom=0,pinchDist=0,view='',failed=false,timer=0,lastWheel=NaN;
  const run=()=>s.started&&!s.paused&&!failed;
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
  for(const [which,op] of [['reset-btn','reset'],['camera-btn','camera'],['slow-btn','slow'],['wire-btn','wire'],['reverse-btn','reverse']])
    e[which].addEventListener('click',()=>{if(run())call(op);});
  e['mute-btn'].addEventListener('click',()=>call('mute'));
  e.reload.addEventListener('click',()=>location.reload());
  options.forEach(btn=>btn.addEventListener('click',()=>{
    const sc=Number(btn.dataset.sc);if(!s.ready||failed||Number(s.scenario)===sc)return;
    call('scenario',sc);
  }));

  const move=new Set(['KeyW','KeyS','KeyA','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space']);
  const commands={KeyV:'reverse',KeyC:'camera',KeyT:'slow',KeyX:'wire',KeyR:'reset',KeyM:'mute'};
  const fallback={w:'KeyW',s:'KeyS',a:'KeyA',d:'KeyD',r:'KeyR',c:'KeyC',v:'KeyV',t:'KeyT',x:'KeyX',m:'KeyM',' ':'Space'};
  const code=a=>a.code&&a.code!=='Unidentified'?a.code:(fallback[String(a.key).toLowerCase()]||a.key);
  window.addEventListener('keydown',a=>{
    if(a.metaKey||a.ctrlKey||a.altKey||a.isComposing||failed)return;
    const c=code(a);
    if(c==='Escape'&&s.started){a.preventDefault();if(!a.repeat)call('pause');return;}
    if(!s.started&&(c==='Enter'||c==='Space')&&a.target?.tagName!=='BUTTON'){
      a.preventDefault();if(!a.repeat)start();return;}
    if(!run())return;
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

  let oldScenario=-1,oldDamage=-1,oldRpmPct=-1;
  function update(partial={}){
    Object.assign(s,partial);
    const next=failed?'error':!s.started?'welcome':s.paused?'paused':'play';
    if(view!==next){
      const last=view;view=next;root.dataset.view=next;clear();e['pause-sheet'].hidden=next!=='paused';
      if(next==='paused')e['resume-btn'].focus({preventScroll:true});else if(next==='play'&&last==='paused')canvas.focus({preventScroll:true});
    }
    e.start.disabled=!s.ready || failed;text(e['start-label'],s.ready?'Начать заезд':'Готовим полигон…');
    if(failed)return;
    const sc=clamp(Math.floor(finite(s.scenario)),0,tracks.length-1);
    if(sc!==oldScenario){
      const num=String(sc+1).padStart(2,'0')+' / 03';text(e['intro-series'],num);text(e['scenario-code'],num);
      text(e['scenario-name'],tracks[sc].name);text(e['scenario-brief'],tracks[sc].brief);
      options.forEach(btn=>attr(btn,'aria-pressed',Number(btn.dataset.sc)===sc));oldScenario=sc;
    }
    const a=clamp(finite(s.damage),0,100), pct=Math.round(a*10)/10;
    if(oldDamage!==pct){
      text(e['damage-value'],(pct>0&&pct<1?String(pct).replace('.',','):Math.round(pct))+'%');
      e['damage-fill'].style.width=pct+'%';oldDamage=pct;
    }
    text(e['lost-value'],Math.max(0,Math.floor(finite(s.detached))));
    text(e.speed,Math.round(Math.abs(finite(s.kmh))));
    const rpm=Math.max(0,Math.round(finite(s.rpm))),rpct=Math.round(clamp(rpm/7200,0,1)*100);
    text(e.rpm,rpm);
    if(rpct!==oldRpmPct){e['rpm-fill'].style.width=rpct+'%';oldRpmPct=rpct;}
    const g=s.reverse||s.gear==='R'||Number(s.gear)<0?'R':s.gear===0||s.gear==='N'?'N':(s.gear??'1');
    text(e.gear,g);text(e['direction-label'],s.reverse?'R / D':'D / R');attr(e['reverse-btn'],'aria-pressed',!!s.reverse);
    const hood=s.camera==='hood';text(e['view-label'],hood?'Вид с капота':'Внешняя камера');
    text(e['slow-label'],s.slow?'×0,25':'Замедл.');attr(e['camera-btn'],'aria-label',hood?'Включить внешнюю камеру':'Включить вид с капота');
    attr(e['camera-btn'],'aria-pressed',hood);attr(e['slow-btn'],'aria-pressed',!!s.slow);attr(e['wire-btn'],'aria-pressed',!!s.wire);e['wire-note'].hidden=!s.wire;
    attr(e['sound-icon'],'href',s.muted?'#i-muted':'#i-sound');text(e['sound-label'],s.muted?'Включить звук':'Выключить звук');
    if(s.mass!=null&&Number.isFinite(Number(s.mass))){const m=Math.round(s.mass)+' кг';text(e['spec-mass'],m);text(e['fact-mass'],m);}
    if(s.nodes!=null&&Number.isFinite(Number(s.nodes))){const n=Math.round(s.nodes)+' узл.';text(e['spec-nodes'],n);text(e['fact-nodes'],n);}
    if(s.beams!=null&&Number.isFinite(Number(s.beams)))text(e['fact-beams'],Math.round(s.beams)+' связ.');
  }
  function toast(msg){clearTimeout(timer);text(e.toast,msg||'');e.toast.classList.add('on');timer=window.setTimeout(()=>e.toast.classList.remove('on'),2200);}
  function showError(msg){
    failed=true;clear();view='error';root.dataset.view='error';e['error-sheet'].hidden=false;e['pause-sheet'].hidden=true;
    text(e['error-text'],msg||'Полигон не запустился. Обнови страницу или открой ссылку в браузере с поддержкой WebGL 2.');
    e.reload.focus({preventScroll:true});
  }
  update(s);
  return {sample,update,toast,showError};
}
