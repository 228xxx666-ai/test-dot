import {createEnvironment} from './environment.js';
import {COCKPIT_VIEW} from './cockpit.js';
import {createPresentation} from './presentation.js';
import {createPedals} from './pedals.js';
import {createReference} from './reference.js';
import * as T from 'three';
import {createWorld} from './world.js';
import {createFleet} from './fleet.js';
import {CONTROL_DT,CONTROL_RATE,createFixedClock} from './fixed-clock.js';
import {STRUCTURE_HZ} from './structure.js';
import {createSpectator} from './spectator.js';
import {createGpuTimer,createPixelBudget} from './pixel-budget.js';
import {attachFrameMeter} from './frame-meter.js';
import {createParkedVisibility} from './parked-visibility.js';
import {createFacility} from './facility.js';
import {createSedan} from './sedan.js';
import {createPhysicsDebug} from './r5-debug.js';
import {createUI} from './ui.js';
import {readGaragePreference} from './garage-ui.js';
import {normalizeGarage,garagePaintHex} from './garage-spec.js';
import {createSound} from './sound.js';
import {createWitness} from './witness.js';
const clamp=T.MathUtils.clamp;
const ae=(a,b,k,dt)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*(1-Math.exp(-k*dt));
const damp=(a,b,k,dt)=>T.MathUtils.damp(a,b,k,dt);
const canvas=document.getElementById('game'),touch=matchMedia('(pointer:coarse)').matches||navigator.maxTouchPoints>0,reduced=matchMedia('(prefers-reduced-motion:reduce)').matches;
const environment=createEnvironment(),pedals=createPedals(),snd=createSound(),world=createWorld(),zero={steer:0,brake:0,throttle:0,handbrake:0,reverse:false};
let renderer,scene,camera,car,display,model,site,witness,reference,ui,tele,physicsDebug,fleet,flight,gpuTimer,ready=false,started=false,paused=false,failed=false,wire=false,slow=false,view='chase',skystamp=0,headYaw=0,headPitch=0,headHold=0;
let width=1,height=1,dpr=1,scale=1,frames=0,prev=0,yaw=-2.51,pitch=.21,zoom=1,manual=0,realTime=0,uiTime=0;
const chasePrevious=new T.Vector3(),chaseTranslation=new T.Vector3();
let snap=true,calls=0,tris=0,camDist=7,lastInput={...zero},rawInput={steer:0,throttle:0,brake:0,handbrake:0};
let carConfig=normalizeGarage(readGaragePreference());
const focus=new T.Vector3(),desired=new T.Vector3(),aim=new T.Vector3(),camup=new T.Vector3(0,1,0),look=new T.Vector3(),camRight=new T.Vector3(),intent=new T.Vector3(),WUP=new T.Vector3(0,1,0);
const initialSpawn=Object.freeze({x:0,z:53,yaw:0});
const renderPref='s4.gpuAdaptive.v1';
function readRenderPreference(){try{return localStorage.getItem(renderPref)==='yes';}catch{return false;}}
const budget=createPixelBudget(readRenderPreference()), frameClock=createFixedClock(), poses=[], timing={frameMs:0,physicsMs:0,modelMs:0,drawMs:0,steps:0};
const driving=()=>can()&&!flight?.active&&!!car;
const maxCars=4;
const frameMeter=new URLSearchParams(location.search).has('fps')?attachFrameMeter():null;
let reportRows=[],spawnValid=false,spawnReason='',fleetAge=0,previousGravity=1;
function reportFleet(force=false){
 const entries=fleet?.entries??[];reportRows=entries.map(e=>{
   // Inspect only currently displayed instruments at instrument cadence; an
   // unselected, sleeping car doesn't need a full structural scan every frame.
   if(car===e.car)e.tel=tele;
   else if(!e.tel||force||Math.abs((e.tel.clock??-1)-e.car.clock)>.31)e.tel=e.car.telemetry();
   const q=e.tel||{};return {id:e.id,config:e.config,speedKmh:q.kmh||0,damagePct:q.damage||0,frontCrushCm:q.frontCrushCm||0,brokenBeams:q.broken||0,detached:q.detached||0,massKg:q.mass??0,sleeping:!!e.sleeping,x:q.x,y:q.y,z:q.z};
 });
 if(flight?.active){
   spawnValid=fleet.canSpawn(flight.spawnPose());
   spawnReason=spawnValid?'':entries.length>=maxCars?'Remove a vehicle before adding another.':'Move to clear ground away from vehicles and obstacles.';
   flight.setSpawnValid?.(spawnValid);
 }else{spawnValid=false;spawnReason='Enter free flight to place a vehicle.';}
}
function state(){return {...(tele||{}),ready,started,paused,wire,slow,dusk:environment.dusk,adaptiveResolution:budget.adaptive,environment:{...environment.state},camera:view,garage:{...carConfig},muted:snd.muted,reverse:(car?.gear.gear??1)<0,pedalMode:pedals.mode,spectator:!!flight?.active,activeId:fleet?.active?.id??null,fleet:reportRows,fleetLimit:maxCars,spawnValid,spawnReason};}
function updateUI(force=true){
 if(car)tele=car.telemetry();else tele={clock:0,kmh:0,rpm:0,gear:0,damage:0,partDamage:{},statusEvents:[],lights:{}};
 if(force||fleetAge>=.24){reportFleet(force);fleetAge=0;}ui?.update(state());
}
function can(){return ready&&started&&!paused&&!failed;}
function applyEnvironment(){if(!site||skystamp===environment.revision)return;skystamp=environment.revision;
 const g=environment.state.gravity;for(const e of fleet?.entries||[])e.car.sim.gravity=9.81*g;
 if(g!==previousGravity){fleet?.wakeAll();previousGravity=g;}site.setEnvironment(environment.state);}
function showPhysicalFrame(value){
 wire=!!value&&!!car;model?.setWire(wire,false);witness?.setVisible(!wire);
 if(wire&&!physicsDebug)physicsDebug=createPhysicsDebug(scene,car,model);
 physicsDebug?.set(wire);
}
function inputReset(resetView=true){lastInput={...pedals.reset()};Object.assign(rawInput,zero);ui?.clearInputs?.();if(resetView){headYaw=headPitch=headHold=manual=0;snap=true;}}
function onActive(e,old){
 if(old&&old!==e){physicsDebug?.set(false);physicsDebug?.dispose?.();physicsDebug=null;old.model?.setWire(false,false);old.witness?.setVisible(true);}
 wire=false;car=e?.car??null;display=e?.display??null;model=e?.model??null;witness=e?.witness??null;reference=e?.reference??null;
 carConfig=e?.config??carConfig;tele=car?.telemetry()??null;snd.reset(car,tele?.broken||0);inputReset();
 if(e){const p=e.display.pose();yaw=Math.atan2(-p.forward.x,-p.forward.z)-.22;pitch=.246;}
}
function createEntry(e){
 e.car.sim.gravity=9.81*environment.state.gravity;
 e.display=createPresentation(e.car);e.model=createSedan(scene,e.display.view);e.model.setPaint(garagePaintHex(e.config.color));e.parkedVisibility=createParkedVisibility(e.model.group);
 e.witness=createWitness(scene,world);e.reference=createReference(scene,e.display.view.sim);e.seenHit=0;e.wasSleeping=false;
}
function disposeEntry(e){
 // A selected debug pane owns scene children AND DOM listeners. Detach from the
 // old vehicle before disposing the meshes; a subsequent selection starts clean.
 if(e.car===car&&physicsDebug){physicsDebug.set(false);physicsDebug.dispose?.();physicsDebug=null;}
 e.witness?.dispose?.();e.reference?.dispose?.();e.model?.dispose();
}
function resetEntry(e){e.parkedVisibility?.set(false);e.display?.sync();e.model?.update(0);e.witness?.clear();e.seenHit=e.car.sim.lastImpact?.serial||0;e.tel=null;e.wasSleeping=false;
 if(e.car===car){inputReset();snd.reset(car);if(view==='inspect')view='chase';}}
function reset(){
 if(!driving())return;const e=fleet.active;if(!fleet.reset(e.id,e.spawnAt)){ui.toast('Reset point occupied. Move the other vehicle first.');return;}
 updateUI();
}
function enterFlight(){if(!flight.active){showPhysicalFrame(false);flight.enter();inputReset();}view='spectator';snd.setActive(false);}
function driveCar(id){
 const e=fleet.entries.find(v=>v.id===id);if(!e)return false;
 flight.leave();view='chase';paused=false;
 if(fleet.active!==e)fleet.select(id);else {inputReset();const p=e.car.pose();yaw=Math.atan2(-p.forward.x,-p.forward.z)-.22;pitch=.246;}
 snd.ready();snd.setActive(true);if(car){tele=car.telemetry();snd.reset(car,tele.broken);}updateUI();return true;
}
function spawnCar(config){
 if(!started||failed||!flight.active)return false;
 const at=flight.spawnPose();const e=fleet.spawn(normalizeGarage(config??carConfig),at);
 if(!e){updateUI();ui.toast(spawnReason);return false;}return driveCar(e.id);
}
function setAdaptiveResolution(on){if(budget.adaptive!==!!on){gpuTimer?.dispose();budget.setAdaptive(!!on);scale=1;resize();}try{localStorage.setItem(renderPref,on?'yes':'no');}catch{}}
const actions={
 start(config){if(!ready||failed||started||!fleet.active)return;const e=fleet.active;
   const cfg=normalizeGarage(config??carConfig);e.config=carConfig=cfg;e.car.gear.setConfig(cfg);e.model.setPaint(garagePaintHex(cfg.color));
   started=true;paused=false;snd.ready();snd.setActive(true);yaw=-.22;pitch=.246;snap=true;manual=.55;prev=performance.now();frameClock.reset();updateUI();},
 pause(){if(!started||failed)return;paused=!paused;prev=performance.now();frameClock.reset();inputReset(false);if(!paused)snd.ready();snd.setActive(driving());updateUI();},
 reset,spawnCar,driveCar,
 spectate(){if(!started||failed)return false;
   if(flight.active&&fleet.active)return driveCar(fleet.active.id);
   paused=false;enterFlight();updateUI();return true;},
 nextCar(){if(!started||!fleet.entries.length)return;const i=fleet.entries.indexOf(fleet.active);return driveCar(fleet.entries[(i+1)%fleet.entries.length].id);},
 removeCar(id){if(!started||failed)return false;const e=fleet.entries.find(v=>v.id===id);if(!e)return false;
   // Snapshot the actual pre-removal camera; last-car removal must never
   // dereference a deleted pose or leave the driver at a fixed spawn menu.
   const removedDriver=fleet.active===e;
   if(fleet.entries.length===1){enterFlight();paused=false;}fleet.remove(id);if(!fleet.active)enterFlight();else if(removedDriver&&!flight.active){view='chase';snap=true;}
   updateUI();return true;},
 inspect(){if(!driving())return;if(view==='inspect'){view='chase';manual=0;zoom=1;}else{
   const p=car.pose(),side=(Math.sin(yaw)*p.right.x+Math.cos(yaw)*p.right.z)>=0?1:-1;
   yaw=Math.atan2(-p.forward.x,-p.forward.z)+side*1.83;pitch=.21;zoom=1;manual=3;view='inspect';}
   snap=true;updateUI();},
 camera(){if(!driving())return;view=view==='chase'?'cockpit':view==='cockpit'?'hood':'chase';if(view==='cockpit'&&wire){showPhysicalFrame(false);model.update(0);}headYaw=headPitch=headHold=manual=0;zoom=1;snap=true;updateUI();},
 slow(){if(!can())return;slow=!slow;updateUI();},
 wire(){if(!driving())return;if(!wire&&view==='cockpit'){view='chase';snap=true;}showPhysicalFrame(!wire);updateUI();},
 mute(){snd.toggle();updateUI();},
 daylight(){if(!ready||failed)return;environment.bump();applyEnvironment();updateUI();},
 environment(patch){if(!ready||failed)return;environment.set(patch);applyEnvironment();updateUI();},
 adaptiveResolution(on){if(!ready||failed)return;setAdaptiveResolution(on);updateUI();},
 environmentReset(){if(!ready||failed)return;setAdaptiveResolution(false);environment.reset();applyEnvironment();updateUI();},
 lights(){if(!driving())return;car.lights.cycle();updateUI();},
 signal(side){if(!driving())return;car.lights.signal(side);updateUI();},
 hazards(){if(!driving())return;car.lights.hazards();updateUI();}
};
ui=createUI(actions);
function resize(){if(!renderer||!camera)return;width=canvas.clientWidth||innerWidth;height=canvas.clientHeight||innerHeight;
 dpr=Math.min(devicePixelRatio||1,touch?1.38:1.75,Math.sqrt((touch?1200000:2200000)/(width*height)))*scale;
 renderer.setPixelRatio(dpr);renderer.setSize(width,height,false);camera.aspect=width/height;camera.updateProjectionMatrix();}
function placeCamera(dt,input,p){
 const portrait=width/height<.79,head=Math.atan2(-p.forward.x,-p.forward.z),speed=Math.hypot(p.velocity.x,p.velocity.z);
 if(!started){yaw=-2.37+(reduced?0:Math.sin(realTime*.095)*.12);pitch=.168+(!reduced?.015*Math.cos(realTime*.08):0);}
 else if(!paused&&view!=='hood'&&view!=='cockpit'){
  if(input.lookX||input.lookY){yaw-=input.lookX*(touch?.0061:.00425);pitch=clamp(pitch+input.lookY*(touch?.0046:.0037),.015,1.30);manual=3.0;}
  else manual=Math.max(0,manual-dt);
  if(view==='chase'&&manual<=0&&speed>.55){yaw=ae(yaw,head,2.1,dt);pitch=damp(pitch,.252,.32,dt);}
  zoom=clamp(zoom+(input.zoom||0)*.061,.61,1.64);
 }
 if(started&&view==='cockpit'){
  const c=model.cockpitFrame();
  if(!paused&&(input.lookX||input.lookY)){headYaw=clamp(headYaw-input.lookX*(touch?.0061:.00425),-1.22,1.22);headPitch=clamp(headPitch-input.lookY*(touch?.0044:.0036),-.38,.40);headHold=1.6;}
  else if(!paused){headHold=Math.max(0,headHold-dt);if(!headHold){headYaw=damp(headYaw,0,2.4,dt);headPitch=damp(headPitch,0,2.4,dt);}}
  camera.position.copy(c.eye);camera.up.copy(c.up);
  look.copy(c.forward).applyAxisAngle(c.up,headYaw);camRight.crossVectors(look,c.up).normalize();look.applyAxisAngle(camRight,headPitch);
  aim.copy(c.eye).add(look);const fov=portrait?69:COCKPIT_VIEW.fov;if(camera.near!==.025||camera.fov!==fov){camera.near=.025;camera.fov=fov;camera.updateProjectionMatrix();}camera.lookAt(aim);snap=false;return;
 }
 if(camera.near!==.065){camera.near=.065;camera.updateProjectionMatrix();}
 if(started&&view==='hood'){
   const f=p.forward,u=p.up;const px=p.x+f.x*.82+u.x*1.055,py=p.y+f.y*.82+u.y*1.055,pz=p.z+f.z*.82+u.z*1.055;
   camera.position.set(px,Math.max(py,world.height(px,pz)+.145),pz);
   aim.set(px+f.x*13+u.x*.15,py+f.y*13+u.y*.15,pz+f.z*13+u.z*.15);camup.set(u.x,u.y,u.z);
   if(camup.lengthSq()<.5)camup.copy(WUP);camera.up.copy(camup);if(camera.fov!==65){camera.fov=65;camera.updateProjectionMatrix();}camera.lookAt(aim);snap=false;return;
 }
 camera.up.copy(WUP);
 const examining=started&&view==='inspect';
 const fv=examining?(portrait?59:43):!started?(portrait?52:41):portrait?61:53.8;
 if(Math.abs(camera.fov-fv)>.015){camera.fov=damp(camera.fov,fv,6,dt);camera.updateProjectionMatrix();}
 const targetD=examining?((portrait?6.65:4.85)*zoom):!started?(portrait?Math.max(7.5,4.35/(2*Math.tan(fv*Math.PI/360)*camera.aspect*.92)):6.55):(portrait?6.6:6.65)*zoom;
 if(snap)camDist=targetD;else camDist=damp(camDist,targetD,4,dt);
 const eye=started?.80:portrait?.30:.73;
 // Translate the orbit in the same interpolated vehicle frame as the mesh.
 // Only orbit/zoom and look intent are filtered: filtering world translation twice
 // made the car pull away from the viewer on gas and spring back on lift-off.
 if(started&&!snap){chaseTranslation.set(p.x,p.y,p.z).sub(chasePrevious);camera.position.add(chaseTranslation);focus.add(chaseTranslation);}
 chasePrevious.set(p.x,p.y,p.z);
 const off=examining?.72:0;const intended=intent.set(p.x+p.forward.x*off,p.y+(examining?.66:eye)+p.forward.y*off,p.z+p.forward.z*off);
 if(snap||!started)focus.copy(intended);else focus.lerp(intended,1-Math.exp(-14*dt));
 camRight.set(Math.cos(yaw),0,-Math.sin(yaw));aim.copy(focus);
 if(!started&&!portrait)aim.addScaledVector(camRight,-Math.min(1.93,Math.max(.85,camera.aspect*.97)));
 const cc=Math.cos(pitch);desired.set(aim.x+Math.sin(yaw)*camDist*cc,aim.y+Math.sin(pitch)*camDist,aim.z+Math.cos(yaw)*camDist*cc);
 desired.y=Math.max(world.height(desired.x,desired.z)+.24,desired.y);
 // Keep the eye on this side of a wall. It may orbit a damaged car at rest.
 const dx=desired.x-aim.x,dy=desired.y-aim.y,dz=desired.z-aim.z;
 for(let j=2;j<=26;j++){const f=j/26,xx=aim.x+dx*f,yy=aim.y+dy*f,zz=aim.z+dz*f;
   if(world.contact(xx,yy,zz,.21)||yy<world.height(xx,zz)+.18){const g=Math.max(.16,(j-1)/26);desired.set(aim.x+dx*g,aim.y+dy*g,aim.z+dz*g);break;}}
 if(snap||!started)camera.position.copy(desired);else camera.position.lerp(desired,1-Math.exp(-12*dt));
 camera.position.y=Math.max(camera.position.y,world.height(camera.position.x,camera.position.z)+.21);camera.lookAt(aim);snap=false;
}
function driveTick(dt){
 const drive=driving();if(drive){const v=car.pose().velocity;lastInput=pedals.update(dt,rawInput,car.gear.forwardSpeed,car.gear.gear,Math.hypot(v.x,v.z));}
 fleet.step(dt,drive?lastInput:zero,drive);
}
function frame(ms){
 if(failed)return;const wall=prev?Math.max(.0001,(ms-prev)/1000):1/60,elapsed=Math.min(wall,.24);prev=ms;
 const dt=Math.min(.085,elapsed);realTime+=dt;fleetAge+=dt;const input=ui.sample()||zero;
 rawInput.steer=input.steer||0;rawInput.throttle=input.throttle||0;rawInput.brake=input.brake||0;rawInput.handbrake=input.handbrake||0;
 const t0=performance.now();let it=0;
 if(can()){
  it=frameClock.advance(wall,slow?.25:1,driveTick);
  // Sun/sky automation follows actual simulated time, not abandoned catch-up demand.
  environment.step(it*CONTROL_DT);applyEnvironment();
 }
 const t1=performance.now();poses.length=0;
 for(const e of fleet.entries){
  const c=e.car,d=e.display,m=e.model;
  const p=e.sleeping?(e.wasSleeping?d.pose():d.sync()):can()?d.sample(frameClock.alpha):d.pose();
  poses.push(p);e.reference.update(p,e===fleet.active&&wire&&!physicsDebug?.active&&(tele?.frontCrushCm||0)>1.5);
  if(!e.sleeping&&e.wasSleeping)e.parkedVisibility.set(false);
  if(!paused&&(!e.sleeping||!e.wasSleeping)){m.update(dt);if(e.sleeping)e.parkedVisibility.set(true);}
  else if(!paused&&e.sleeping&&(c.lights.state.turn!=='off'||c.lights.state.hazard))m.lightsView.update(0);
  e.wasSleeping=e.sleeping;
  if(started&&!paused){const hit=c.sim.lastImpact;if(hit?.serial&&hit.serial!==e.seenHit){
    e.seenHit=hit.serial;if(e===fleet.active&&!flight.active)snd.hit(hit,clamp(((hit.x-p.x)*p.right.x+(hit.z-p.z)*p.right.z)/1.2,-.7,.7));e.witness.hit(hit);}
    if(!e.sleeping)e.witness.update(dt*(slow?.25:1),c);}
 }
 if(wire)physicsDebug?.refresh(ms);
 if(flight.active)flight.update(dt,input);else if(display&&(!paused||snap))placeCamera(dt,input,display.pose());
 if(!paused)site.update(!started?0:dt,flight.active?camera.position:display?.pose(),poses);
 if((uiTime+=dt)>.077||!frames){updateUI(false);uiTime=0;
  if(car&&!flight.active)snd.update(tele,lastInput,car,driving(),slow,view);}
 const t2=performance.now();const gpuMs=budget.adaptive?gpuTimer.start():null;renderer.render(scene,camera);if(budget.adaptive)gpuTimer.end();
 timing.frameMs=wall*1000;timing.physicsMs=t1-t0;timing.modelMs=t2-t1;timing.drawMs=performance.now()-t2;timing.steps=it;timing.materialSubsteps=it*(STRUCTURE_HZ/CONTROL_RATE);
 frames++;calls=renderer.info.render.calls;tris=renderer.info.render.triangles;
 if(started&&!paused&&budget.sample(gpuMs,wall*1000)){scale=budget.scale;resize();}
 frameMeter?.sample(wall*1000,timing.physicsMs,timing.modelMs,it,scale,can()&&!document.hidden);
 requestAnimationFrame(frame);
}
try{
 renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance',alpha:false});renderer.outputColorSpace=T.SRGBColorSpace;
 renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=.98;
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
 camera=new T.PerspectiveCamera(49,1,.065,380);scene=new T.Scene();scene.background=new T.Color(0xd2d8d1);resize();
 site=createFacility(scene,world,renderer,touch);gpuTimer=createGpuTimer(renderer);
 flight=createSpectator({camera,scene,world,canvas,canInput:()=>!!ui?.flightAllowed()&&can()});
 fleet=createFleet({world,maxCars,createEntry,disposeEntry,onActive,beforeStep:e=>e.display.beforeStep(),onReset:resetEntry});
 const preview=fleet.spawn(carConfig,initialSpawn);if(!preview)throw Error('Initial sandbox spawn unavailable');
 // Only the welcome preview is pre-settled. Subsequent spawns do not advance
 // the other cars and do not reset map objects.
 for(let i=0;i<70;i++)fleet.step(1/120,{brake:.68},true);
 preview.display.sync();preview.model.update(0);applyEnvironment();ready=true;updateUI();window.addEventListener('resize',resize);
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();failed=true;paused=true;snd.setActive(false);ui.showError('Graphics context lost. Reload to restore the track.');});
 document.addEventListener('visibilitychange',()=>{prev=0;frameClock.reset();if(document.hidden&&started&&!paused){paused=true;snd.setActive(false);updateUI();}});
 if(new URLSearchParams(location.search).has('inspect'))Object.defineProperty(window,'__s4',{value:Object.freeze({debug:()=>({...physicsDebug?.inspect()??{active:false,solidHidden:!model?.group.visible},cosmeticWitnessVisible:!!witness?.visible}),state:()=>{const common={...state(),frames,calls,tris,dpr,quality:scale,fleetPhysics:fleet.stats(),flight:flight.state(),spawnPose:flight.spawnPose(),localFrameMeter:frameMeter?.value??null,pixelBudget:{adaptive:budget.adaptive,gpuMs:budget.gpuMs,timer:gpuTimer.supported},timing:{...timing,clock:{...frameClock.metrics}},resources:{...renderer.info.memory,programs:renderer.info.programs?.length??null},cameraEye:{x:camera.position.x,y:camera.position.y,z:camera.position.z},cameraForward:camera.getWorldDirection(new T.Vector3()).toArray()};if(!car)return common;return {...common,...car.telemetry(),x:car.pose().x,y:car.pose().y,z:car.pose().z,carForward:{...car.pose().forward},lights:structuredClone(car.lights.state),physicsClock:car.clock,displayClock:display.clock,interpolationAlpha:display.alpha,displayPose:{x:display.pose().x,y:display.pose().y,z:display.pose().z},driveTorque:car.gear.driveTorque,physicalSteerRack:car.gear.steerRack,partContacts:car.contacts.stats(),wheelDrive:car.gear.wheels.map(w=>({id:w.key,torque:w.axleTorque,pressureKPa:w.pressureKPa,surface:w.surface})),paintHex:model.paintHex??null,cameraForward:camera.getWorldDirection(new T.Vector3()).toArray(),steerRack:display.view.gear.steerRack,steeringWheelRadians:model.steeringWheelRadians,cockpit:model.cockpitState(),glassView:model.glassView?.stats(),lampView:model.lightsView?.stats(),cameraEye:{x:camera.position.x,y:camera.position.y,z:camera.position.z},headYaw,headPitch,gravityMps2:car.sim.gravity,sky:site.skyState(),rigs:world.rigs.map(b=>({angle:b.angle,hits:b.hits,impulse:b.impulse})),frames,calls,tris,yaw,pitch,dpr,quality:scale,inputs:{...lastInput},rawInputs:{...rawInput},pedalMode:pedals.mode,audio:snd.inspect(),guards:car.sim.stats().guardHits,impact:{...car.sim.lastImpact},W:width,H:height};}})});
 requestAnimationFrame(frame);
}catch(e){console.error(e);ui.showError('WebGL 2 is unavailable. Enable graphics acceleration or try another browser.');}
