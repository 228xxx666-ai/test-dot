import * as T from 'three';
import {createFlightMotion} from './spectator-motion.js';
import './spectator.css';

const bitmaps={
  up:'<path d="m6 13 6-6 6 6M12 7v12"/>',
  down:'<path d="m6 11 6 6 6-6M12 17V5"/>',
  pad:'<path d="m10 5 2-2 2 2m-4 14 2 2 2-2m-9-9-2 2 2 2m14-4 2 2-2 2"/>'
};
const svg=k=>'<svg aria-hidden="true" viewBox="0 0 24 24">'+bitmaps[k]+'</svg>';
const moveCodes=new Set(['KeyW','KeyS','KeyA','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyQ','KeyE','ShiftLeft','ShiftRight']);
const fallback={w:'KeyW',s:'KeyS',a:'KeyA',d:'KeyD',q:'KeyQ',e:'KeyE','ц':'KeyW','ы':'KeyS','ф':'KeyA','в':'KeyD','й':'KeyQ','у':'KeyE','shift':'ShiftLeft'};
const code=e=>e.code&&e.code!=='Unidentified'?e.code:(fallback[String(e.key).toLowerCase()]||e.key);
const typing=target=>target?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable=false]),[role=textbox]');
const bool=v=>v?1:0;

// One small reusable mesh. Each corner follows the actual height field; a
// painted arrow indicates which end is the nose even when looking straight down.
function createFootprint(scene,world){
  if(!scene)return null;
  const local=[];
  function triangle(x0,z0,x1,z1,x2,z2){local.push(x0,z0,x1,z1,x2,z2);}
  function bar(x0,z0,x1,z1,width){
    const dx=x1-x0,dz=z1-z0,k=width/(2*Math.hypot(dx,dz)),nx=-dz*k,nz=dx*k;
    triangle(x0+nx,z0+nz,x0-nx,z0-nz,x1+nx,z1+nz);
    triangle(x1+nx,z1+nz,x0-nx,z0-nz,x1-nx,z1-nz);
  }
  for(const a of [-1,1])for(const b of [-1,1]){
    bar(a*.57,b*2.35,a*1.04,b*2.35,.105);
    bar(a*.99,b*2.35,a*.99,b*1.66,.105);
  }
  bar(0,-.8,0,-1.62,.12);
  triangle(-.32,-1.48,.32,-1.48,0,-1.99);
  bar(-.18,0,.18,0,.055);bar(0,-.18,0,.18,.055);
  const geo=new T.BufferGeometry(),verts=new T.BufferAttribute(new Float32Array(local.length/2*3),3).setUsage(T.DynamicDrawUsage);
  geo.setAttribute('position',verts);
  const mat=new T.MeshBasicMaterial({color:0x55e6bd,side:T.DoubleSide,toneMapped:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
  const mesh=new T.Mesh(geo,mat);mesh.name='Spectator / spawn footprint';mesh.frustumCulled=false;mesh.visible=false;
  scene.add(mesh);let x=NaN,z=NaN,yaw=NaN,valid=true;
  return {
    show(on){mesh.visible=!!on;},
    update(p){
      if(p.x===x&&p.z===z&&p.yaw===yaw)return;
      x=p.x;z=p.z;yaw=p.yaw;const c=Math.cos(yaw),s=Math.sin(yaw);
      for(let j=0;j<local.length;j+=2){
        const X=x+local[j]*c+local[j+1]*s,Z=z-local[j]*s+local[j+1]*c;
        verts.setXYZ(j/2,X,world.height(X,Z)+.047,Z);
      }
      verts.needsUpdate=true;
    },
    setValid(v){if(v!==valid){valid=v;mat.color.setHex(v?0x55e6bd:0xff785d);}},
    dispose(){mesh.removeFromParent();geo.dispose();mat.dispose();}
  };
}

export function createSpectator({camera,scene,world,canvas,canInput=()=>true}){
  const motion=createFlightMotion(world),marker=createFootprint(scene,world),dir=new T.Vector3();
  const doc=canvas.ownerDocument,win=doc.defaultView,root=doc.documentElement;
  const deck=doc.createElement('div');deck.id='s4-flight-controls';deck.hidden=true;deck.setAttribute('role','group');deck.setAttribute('aria-label','Spectator flight controls');
  deck.innerHTML='<div class="s4-flight-stick-wrap"><div id="s4-flight-stick" role="img" aria-label="Move spectator with the touch stick or WASD">'+svg('pad')+'<i class="s4-flight-knob"></i></div><span class="s4-flight-tag" aria-hidden="true">Move</span></div>'+
    '<div class="s4-flight-lift"><button id="s4-flight-up" type="button" aria-label="Fly up (E)" title="Hold to fly up">'+svg('up')+'<span>Up</span></button><button id="s4-flight-down" type="button" aria-label="Fly down (Q)" title="Hold to fly down">'+svg('down')+'<span>Down</span></button></div>';
  (doc.getElementById('hud')||doc.body).append(deck);
  const stick=deck.querySelector('#s4-flight-stick'),knob=stick.querySelector('i'),up=deck.querySelector('#s4-flight-up'),down=deck.querySelector('#s4-flight-down');
  const keys=new Set(),motionInput={forward:0,strafe:0,lift:0,boost:false,lookX:0,lookY:0,touch:false};
  const aborter=new AbortController();
  const listen=(el,ev,fn)=>el.addEventListener(ev,fn,{signal:aborter.signal});
  let active=false,focused=doc.hasFocus(),stickId=null,upId=null,downId=null;
  let sx=0,sz=0,mx=0,my=0,travel=1,hadInput=false,disposed=false;
  const allowed=()=>active&&focused&&!doc.hidden&&canInput();
  const capture=(el,id)=>{try{el.setPointerCapture(id);}catch{}};
  const release=(el,id)=>{try{if(id!==null&&el.hasPointerCapture(id))el.releasePointerCapture(id);}catch{}};
  function clearStick(){
    const id=stickId;stickId=null;sx=sz=0;
    stick.removeAttribute('data-on');knob.style.removeProperty('transform');release(stick,id);
  }
  function clearLift(el){
    const isUp=el===up,id=isUp?upId:downId;
    if(isUp)upId=null;else downId=null;el.removeAttribute('data-on');release(el,id);
  }
  function clear(){
    keys.clear();if(stickId!==null)clearStick();if(upId!==null)clearLift(up);if(downId!==null)clearLift(down);
  }
  function axes(e){
    let x=(e.clientX-mx)/travel,z=(my-e.clientY)/travel;
    const d=Math.hypot(x,z),unit=Math.max(1,d);x/=unit;z/=unit;
    // The knob follows the finger inside the visual gate. The dead zone at the
    // centre is independent of pointer pressure or the size of the viewport.
    knob.style.transform='translate(calc(-50% + '+(x*travel).toFixed(1)+'px),calc(-50% - '+(z*travel).toFixed(1)+'px))';
    const radius=Math.min(1,d),gain=radius>.08?(radius-.08)/(.92*radius):0;
    sx=x*gain;sz=z*gain;
  }
  const pointerOK=e=>e.pointerType!=='mouse'||e.button===0;
  listen(stick,'pointerdown',e=>{
    if(!allowed()||stickId!==null||!pointerOK(e))return;
    e.preventDefault();const r=stick.getBoundingClientRect();mx=r.x+r.width/2;my=r.y+r.height/2;travel=Math.max(1,Math.min(r.width,r.height)*.325);
    stickId=e.pointerId;capture(stick,stickId);stick.dataset.on='';axes(e);
  });
  listen(stick,'pointermove',e=>{if(e.pointerId===stickId){e.preventDefault();if(allowed())axes(e);else clearStick();}});
  for(const event of ['pointerup','pointercancel','lostpointercapture'])listen(stick,event,e=>{if(e.pointerId===stickId)clearStick();});
  for(const el of [up,down]){
    const isUp=el===up;
    listen(el,'pointerdown',e=>{
      if(!allowed()||!pointerOK(e)||(isUp?upId:downId)!==null)return;
      e.preventDefault();if(isUp)upId=e.pointerId;else downId=e.pointerId;
      capture(el,e.pointerId);el.dataset.on='';
    });
    for(const ev of ['pointerup','pointercancel','lostpointercapture'])listen(el,ev,e=>{
      if(e.pointerId===(isUp?upId:downId))clearLift(el);
    });
    // Keyboard/assistive button activation (without a pointer hold) nudges
    // the eye by a useful discrete increment rather than doing nothing.
    listen(el,'click',e=>{if(e.detail===0&&allowed())motion.step(.065,{lift:isUp?1:-1});});
  }
  listen(win,'keydown',e=>{
    if(!allowed()||e.metaKey||e.ctrlKey||e.altKey||e.isComposing||typing(e.target))return;
    const c=code(e);if(!moveCodes.has(c))return;
    // A repeat that survived blur, a modal or a mode switch may not reacquire
    // control. A fresh key-down (or the next deliberate stick contact) is needed.
    if(e.repeat&&!keys.has(c))return;
    e.preventDefault();keys.add(c);
  });
  listen(win,'keyup',e=>keys.delete(code(e)));
  listen(win,'blur',()=>{focused=false;clear();});
  listen(win,'focus',()=>{focused=true;});
  listen(win,'orientationchange',clear);
  listen(doc,'visibilitychange',()=>{if(doc.hidden)clear();});
  listen(doc,'focusin',e=>{if(active&&(!canInput()||typing(e.target)))clear();});
  const axis=(a,b)=>bool(keys.has(a)||keys.has(b));
  function applyCamera(){
    const p=motion.pose;
    camera.position.set(p.x,p.y,p.z);camera.up.set(0,1,0);camera.rotation.set(p.pitch,p.yaw,0,'YXZ');
    const fov=camera.aspect<.82?69:62;
    if(camera.near!==.065||camera.fov!==fov){camera.near=.065;camera.fov=fov;camera.updateProjectionMatrix();}
    marker?.update(p);
  }
  function enter(){
    if(active||disposed)return;clear();camera.getWorldDirection(dir);motion.begin(camera.position,dir);
    active=true;focused=doc.hasFocus();hadInput=false;deck.hidden=false;marker?.show(true);applyCamera();
  }
  function leave(){clear();active=false;hadInput=false;deck.hidden=true;marker?.show(false);}
  function update(dt,look){
    if(!active)return;
    const ok=allowed();
    if(ok){
      motionInput.forward=sz+axis('KeyW','ArrowUp')-axis('KeyS','ArrowDown');
      motionInput.strafe=sx+axis('KeyD','ArrowRight')-axis('KeyA','ArrowLeft');
      motionInput.lift=bool(keys.has('KeyE')||upId!==null)-bool(keys.has('KeyQ')||downId!==null);
      motionInput.boost=!!axis('ShiftLeft','ShiftRight');
      motionInput.lookX=look?.lookX||0;motionInput.lookY=look?.lookY||0;motionInput.touch=root.dataset.touch==='true';
      motion.step(dt,motionInput);
    }else if(hadInput||keys.size||stickId!==null||upId!==null||downId!==null)clear();
    hadInput=ok;applyCamera();
  }
  function dispose(){if(disposed)return;leave();aborter.abort();marker?.dispose();deck.remove();disposed=true;}
  return {enter,leave,update,clear,dispose,spawnPose:motion.spawnPose,
    state:()=>({active,...motion.pose}),setSpawnValid:v=>marker?.setValid(!!v),get active(){return active;}};
}
