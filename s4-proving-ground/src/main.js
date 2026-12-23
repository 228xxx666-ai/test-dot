import {createEnvironment} from './environment.js';
import {COCKPIT_VIEW} from './cockpit.js';
import {createPresentation} from './presentation.js';
import {createPedals} from './pedals.js';
import {createReference} from './reference.js';
import * as T from 'three';
import {createWorld,BAYS,RUNUPS,FREE_LANES,stationStart} from './world.js';
import {createFacility} from './facility.js';
import {createVehicle} from './vehicle.js';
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
let renderer,scene,camera,car,display,model,site,witness,reference,ui,tele,physicsDebug,ready=false,started=false,paused=false,failed=false,wire=false,slow=false,view='chase',scenario=0,runup=1,padIndex=0,glassTest=0,skystamp=0,headYaw=0,headPitch=0,headHold=0;
let width=1,height=1,dpr=1,scale=1,frames=0,acc=0,prev=0,yaw=-2.51,pitch=.21,zoom=1,manual=0,realTime=0,uiTime=0,watch=0,watchT=0,seenHit=0,seenParts=0;
let snap=true,calls=0,tris=0,camDist=7,lastInput={...zero},rawInput={steer:0,throttle:0,brake:0,handbrake:0};
let carConfig=normalizeGarage(readGaragePreference());
const focus=new T.Vector3(),desired=new T.Vector3(),aim=new T.Vector3(),camup=new T.Vector3(0,1,0),look=new T.Vector3(),camRight=new T.Vector3(),intent=new T.Vector3(),WUP=new T.Vector3(0,1,0);
function state(){return {...(tele||{}),ready,started,paused,wire,slow,scenario,runup,padIndex,glassTest,dusk:environment.dusk,environment:{...environment.state},camera:view,garage:{...carConfig},muted:snd.muted,reverse:(car?.gear.gear??1)<0,pedalMode:pedals.mode};}
function updateUI(){if(car)tele=car.telemetry();ui?.update(state());}
function can(){return ready&&started&&!paused&&!failed;}
function applyEnvironment(){if(!site||!car||skystamp===environment.revision)return;skystamp=environment.revision;
  car.sim.gravity=9.81*environment.state.gravity;site.setEnvironment(environment.state);}
function showPhysicalFrame(value){
 wire=!!value;model.setWire(wire,false);witness?.setVisible(!wire);
 if(wire&&!physicsDebug)physicsDebug=createPhysicsDebug(scene,car,model);
 physicsDebug?.set(wire);
}
function reset(say=true){
 if(!car)return;const b=stationStart(scenario,runup,padIndex,glassTest);car.reset({x:b.x,z:b.z,y:.002,yaw:b.yaw});
 // Settle normal suspension sag through actual forces, not pose constraints.
 for(let i=0;i<70;i++)car.step(1/120,{brake:.68});acc=0;lastInput={...pedals.reset()};Object.assign(rawInput,{steer:0,throttle:0,brake:0,handbrake:0});snd.reset();if(view==='inspect')view='chase';seenHit=car.sim.lastImpact?.serial||0;seenParts=0;
 display?.sync();headYaw=headPitch=headHold=0;witness?.clear();site?.resetCones();tele=car.telemetry();yaw=started?b.yaw-.22:-2.34;pitch=started?.242:.157;manual=0;snap=true;
 model?.setWire(wire,false);model?.update(0);updateUI();
}
// Garage drafts don't modify a live, potentially damaged car. Apply the full
// build atomically, set up its real driveline and respawn at the selected station.
function spawnBuild(config){
 carConfig=normalizeGarage(config??carConfig);car.gear.setConfig(carConfig);
 model.setPaint(garagePaintHex(carConfig.color));reset(false);
}
const actions={
 start(config){if(!ready||failed)return;spawnBuild(config);started=true;paused=false;snd.ready();snd.setActive(true);yaw=-.22;pitch=.246;snap=true;manual=.55;acc=0;updateUI();},
 respawn(config){if(!ready||!started||failed)return;paused=false;view='chase';spawnBuild(config);snd.ready();snd.setActive(true);updateUI();},
 pause(){if(!started||failed)return;paused=!paused;acc=0;if(!paused)snd.ready();snd.setActive(!paused);updateUI();},
 reset(){if(can())reset(true);},
 inspect(){if(!can())return;if(view==='inspect'){view='chase';manual=0;zoom=1;}else{
   const p=car.pose(),side=(Math.sin(yaw)*p.right.x+Math.cos(yaw)*p.right.z)>=0?1:-1;
   yaw=Math.atan2(-p.forward.x,-p.forward.z)+side*1.83;pitch=.21;zoom=1;manual=3;view='inspect';}
   snap=true;updateUI();},
 camera(){if(!can())return;view=view==='chase'?'cockpit':view==='cockpit'?'hood':'chase';if(view==='cockpit'&&wire){showPhysicalFrame(false);model.update(0);}headYaw=headPitch=headHold=manual=0;zoom=1;snap=true;updateUI();},
 slow(){if(!can())return;slow=!slow;updateUI();},
 wire(){if(!can())return;if(!wire&&view==='cockpit'){view='chase';snap=true;}showPhysicalFrame(!wire);updateUI();},
 mute(){snd.toggle();updateUI();},
 daylight(){if(!ready||failed)return;environment.bump();applyEnvironment();updateUI();},
 environment(patch){if(!ready||failed)return;environment.set(patch);applyEnvironment();updateUI();},
 environmentReset(){if(!ready||failed)return;environment.reset();applyEnvironment();updateUI();},
 lights(){if(!can())return;car.lights?.cycle();updateUI();},
 signal(side){if(!can())return;car.lights?.signal(side);updateUI();},
 hazards(){if(!can())return;car.lights?.hazards();updateUI();},
 runup(i){if(!ready||failed||scenario!==0)return;runup=clamp(Math.round(i),0,2);view='chase';reset(false);},
 pad(i){if(!ready||failed||scenario!==2)return;padIndex=clamp(Math.round(i),0,FREE_LANES.length-1);view='chase';reset(false);},
 glassTest(i){if(!ready||failed||scenario!==3)return;glassTest=clamp(Math.round(i),0,1);view='chase';reset(false);},
 scenario(i){if(!ready||failed)return;scenario=clamp(Math.round(i),0,BAYS.length-1);view='chase';reset(false);}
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
   if(camup.lengthSq()<.5)camup.copy(WUP);camera.up.copy(camup);camera.fov=65;camera.updateProjectionMatrix();camera.lookAt(aim);snap=false;return;
 }
 camera.up.copy(WUP);
 const examining=started&&view==='inspect';
 const fv=examining?(portrait?59:43):!started?(portrait?52:41):portrait?61:53.8+Math.min(4.0,speed*.16);
 if(Math.abs(camera.fov-fv)>.015){camera.fov=damp(camera.fov,fv,6,dt);camera.updateProjectionMatrix();}
 const targetD=examining?((portrait?6.65:4.85)*zoom):!started?(portrait?Math.max(7.5,4.35/(2*Math.tan(fv*Math.PI/360)*camera.aspect*.92)):6.55):(portrait?6.6:6.65)*zoom+Math.min(.95,speed*.038);
 if(snap)camDist=targetD;else camDist=damp(camDist,targetD,4,dt);
 const eye=started?.80:portrait?.30:.73;
 const off=examining?.72:0,lead=started&&!examining?.052:0;const intended=intent.set(p.x+p.forward.x*off+p.velocity.x*lead,p.y+(examining?.66:eye)+p.forward.y*off,p.z+p.forward.z*off+p.velocity.z*lead);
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
function frame(ms){
 if(failed)return;const elapsed=prev?clamp((ms-prev)/1000,.0001,.24):1/60;prev=ms;
 const dt=Math.min(.085,elapsed);realTime+=dt;const input=ui.sample()||{...zero};rawInput={steer:input.steer||0,throttle:input.throttle||0,brake:input.brake||0,handbrake:input.handbrake||0};
 if(can()){environment.step(Math.min(.115,elapsed)*(slow?.25:1));applyEnvironment();acc+=Math.min(.115,elapsed)*(slow?.25:1);let it=0;while(acc>=1/120&&it<15){display.beforeStep();const v=car.pose().velocity;lastInput=pedals.update(1/120,rawInput,car.gear.forwardSpeed,car.gear.gear,Math.hypot(v.x,v.z));car.step(1/120,lastInput);acc-=1/120;it++;}}
 const p=can()?display.sample(acc*120):display.pose();reference.update(p,wire&&!physicsDebug?.active&&(tele?.frontCrushCm||0)>1.5);if(!paused){model.update(dt);site.update(!started?0:dt,p);
  if(started){const hit=car.sim.lastImpact;if(hit?.serial&&hit.serial!==seenHit){seenHit=hit.serial;snd.hit(hit,clamp(((hit.x-p.x)*p.right.x+(hit.z-p.z)*p.right.z)/1.2,-.7,.7));witness.hit(hit);}witness.update(dt*(slow?.25:1),car);}}
 if(wire)physicsDebug.refresh(ms);
 placeCamera(dt,input,p);
 if((uiTime+=dt)>.077||!frames){
  updateUI();uiTime=0;snd.update(tele,lastInput,car,can(),slow,view);

 }
 renderer.render(scene,camera);frames++;calls=renderer.info.render.calls;tris=renderer.info.render.triangles;
 if(frames>30){watch++;watchT+=elapsed;if(watch>=70){const avg=watchT/watch;const v=avg>.036?Math.max(.65,scale-.115):avg<.019?Math.min(1,scale+.04):scale;
    if(v!==scale){scale=v;resize();}watch=0;watchT=0;}}
 requestAnimationFrame(frame);
}
try{
 renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance',alpha:false});renderer.outputColorSpace=T.SRGBColorSpace;
 renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=.98;
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
 camera=new T.PerspectiveCamera(49,1,.065,380);scene=new T.Scene();scene.background=new T.Color(0xd2d8d1);resize();
 site=createFacility(scene,world,renderer,touch);car=createVehicle({world,...BAYS[0],config:carConfig});display=createPresentation(car);model=createSedan(scene,display.view);model.setPaint(garagePaintHex(carConfig.color));witness=createWitness(scene,world);reference=createReference(scene,display.view.sim);
 applyEnvironment();reset(false);ready=true;updateUI();window.addEventListener('resize',resize);
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();failed=true;paused=true;snd.setActive(false);ui.showError('Graphics context lost. Reload to restore the track.');});
 document.addEventListener('visibilitychange',()=>{prev=acc=0;if(document.hidden&&started&&!paused){paused=true;snd.setActive(false);updateUI();}});
 if(new URLSearchParams(location.search).has('inspect'))Object.defineProperty(window,'__s4',{value:Object.freeze({debug:()=>({...physicsDebug?.inspect()??{active:false,solidHidden:!model.group.visible},cosmeticWitnessVisible:witness.visible}),state:()=>({...state(),...car.telemetry(),x:car.pose().x,y:car.pose().y,z:car.pose().z,lights:structuredClone(car.lights.state),physicsClock:car.clock,displayClock:display.clock,interpolationAlpha:display.alpha,displayPose:{x:display.pose().x,y:display.pose().y,z:display.pose().z},driveTorque:car.gear.driveTorque,physicalSteerRack:car.gear.steerRack,partContacts:car.contacts.stats(),wheelDrive:car.gear.wheels.map(w=>({id:w.key,torque:w.axleTorque,pressureKPa:w.pressureKPa,surface:w.surface})),paintHex:model.paintHex??null,cameraForward:camera.getWorldDirection(new T.Vector3()).toArray(),steerRack:display.view.gear.steerRack,steeringWheelRadians:model.steeringWheelRadians,cockpit:model.cockpitState(),glassView:model.glassView?.stats(),lampView:model.lightsView?.stats(),cameraEye:{x:camera.position.x,y:camera.position.y,z:camera.position.z},headYaw,headPitch,gravityMps2:car.sim.gravity,sky:site.skyState(),rigs:world.rigs.map(b=>({angle:b.angle,hits:b.hits,impulse:b.impulse})),frames,calls,tris,yaw,pitch,dpr,quality:scale,inputs:{...lastInput},rawInputs:{...rawInput},pedalMode:pedals.mode,audio:snd.inspect(),guards:car.sim.stats().guardHits,impact:{...car.sim.lastImpact},W:width,H:height})})});
 requestAnimationFrame(frame);
}catch(e){console.error(e);ui.showError('WebGL 2 is unavailable. Enable graphics acceleration or try another browser.');}
