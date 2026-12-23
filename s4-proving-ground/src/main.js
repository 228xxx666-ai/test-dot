import * as T from 'three';
import {createWorld,BAYS} from './world.js';
import {createFacility} from './facility.js';
import {createVehicle} from './vehicle.js';
import {createSedan} from './sedan.js';
import {createUI} from './ui.js';
import {createSound} from './sound.js';
import {createWitness} from './witness.js';
const clamp=T.MathUtils.clamp;
const ae=(a,b,k,dt)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*(1-Math.exp(-k*dt));
const damp=(a,b,k,dt)=>T.MathUtils.damp(a,b,k,dt);
const canvas=document.getElementById('game'),touch=matchMedia('(pointer:coarse)').matches||navigator.maxTouchPoints>0,reduced=matchMedia('(prefers-reduced-motion:reduce)').matches;
const snd=createSound(),world=createWorld(),zero={steer:0,brake:0,throttle:0,handbrake:0,reverse:false};
let renderer,scene,camera,car,model,site,witness,ui,tele,ready=false,started=false,paused=false,failed=false,wire=false,slow=false,reverse=false,view='chase',scenario=0;
let width=1,height=1,dpr=1,scale=1,frames=0,acc=0,prev=0,yaw=-2.51,pitch=.21,zoom=1,manual=0,realTime=0,uiTime=0,watch=0,watchT=0,seenHit=0,seenParts=0;
let snap=true,calls=0,tris=0,camDist=7,warm=false,lastInput={...zero};
const focus=new T.Vector3(),desired=new T.Vector3(),aim=new T.Vector3(),camup=new T.Vector3(0,1,0),look=new T.Vector3(),camRight=new T.Vector3(),WUP=new T.Vector3(0,1,0);
function state(){return {...(tele||{}),ready,started,paused,wire,slow,scenario,camera:view,muted:snd.muted,reverse};}
function updateUI(){if(car)tele=car.telemetry();ui?.update(state());}
function can(){return ready&&started&&!paused&&!failed;}
function reset(say=true){
 if(!car)return;const b=BAYS[scenario];car.reset({x:b.x,z:b.z,y:.002,yaw:b.yaw});
 // Settle normal suspension sag through actual forces, not pose constraints.
 for(let i=0;i<70;i++)car.step(1/120,{brake:.68});acc=0;reverse=false;seenHit=car.sim.lastImpact?.serial||0;seenParts=0;
 witness?.clear();site?.resetCones();tele=car.telemetry();yaw=started?b.yaw-.22:-2.34;pitch=started?.242:.157;manual=0;snap=true;
 model?.setWire(wire);model?.update(0);updateUI();if(say)ui.toast('Исправный S4 на стартовой отметке');
}
const actions={
 start(){if(!ready||failed)return;started=true;paused=false;snd.ready();yaw=-.22;pitch=.246;snap=true;manual=.55;acc=0;updateUI();},
 pause(){if(!started||failed)return;paused=!paused;acc=0;if(!paused)snd.ready();updateUI();},
 reset(){if(can())reset(true);},
 reverse(){if(!can())return;const s=car.telemetry();if(Math.abs(s.signedSpeed)>1.22){ui.toast('Сначала останови машину');return;}
   reverse=!reverse;ui.toast(reverse?'Включён задний ход':'Включён передний ход');updateUI();},
 camera(){if(!can())return;view=view==='chase'?'hood':'chase';manual=0;snap=true;updateUI();},
 slow(){if(!can())return;slow=!slow;ui.toast(slow?'Замедление ×0,25':'Обычная скорость');updateUI();},
 wire(){if(!can())return;wire=!wire;model.setWire(wire);ui.toast(wire?'Узлы, связи и их деформация':'Обшивка кузова');updateUI();},
 mute(){snd.toggle();updateUI();},
 scenario(i){if(!ready||failed)return;scenario=clamp(Math.round(i),0,2);view='chase';reset(false);ui.toast(BAYS[scenario].subtitle);}
};
ui=createUI(actions);
function resize(){if(!renderer||!camera)return;width=canvas.clientWidth||innerWidth;height=canvas.clientHeight||innerHeight;
 dpr=Math.min(devicePixelRatio||1,touch?1.38:1.75,Math.sqrt((touch?1200000:2200000)/(width*height)))*scale;
 renderer.setPixelRatio(dpr);renderer.setSize(width,height,false);camera.aspect=width/height;camera.updateProjectionMatrix();}
function placeCamera(dt,input,p){
 const portrait=width/height<.79,head=Math.atan2(-p.forward.x,-p.forward.z),speed=Math.hypot(p.velocity.x,p.velocity.z);
 if(!started){yaw=-2.37+(reduced?0:Math.sin(realTime*.095)*.12);pitch=.168+(!reduced?.015*Math.cos(realTime*.08):0);}
 else if(!paused&&view==='chase'){
  if(input.lookX||input.lookY){yaw-=input.lookX*(touch?.0061:.00425);pitch=clamp(pitch+input.lookY*(touch?.0046:.0037),.015,1.30);manual=3.0;}
  else manual=Math.max(0,manual-dt);
  if(manual<=0&&speed>.55){yaw=ae(yaw,head,2.1,dt);pitch=damp(pitch,.252,.32,dt);}
  zoom=clamp(zoom+(input.zoom||0)*.061,.61,1.64);
 }
 if(started&&view==='hood'){
   const f=p.forward,u=p.up;const px=p.x+f.x*.82+u.x*1.055,py=p.y+f.y*.82+u.y*1.055,pz=p.z+f.z*.82+u.z*1.055;
   camera.position.set(px,Math.max(py,world.height(px,pz)+.145),pz);
   aim.set(px+f.x*13+u.x*.15,py+f.y*13+u.y*.15,pz+f.z*13+u.z*.15);camup.set(u.x,u.y,u.z);
   if(camup.lengthSq()<.5)camup.copy(WUP);camera.up.copy(camup);camera.fov=65;camera.updateProjectionMatrix();camera.lookAt(aim);snap=false;return;
 }
 camera.up.copy(WUP);
 const fv=!started?(portrait?52:41):portrait?64:57+Math.min(4.5,speed*.18);
 if(Math.abs(camera.fov-fv)>.015){camera.fov=damp(camera.fov,fv,6,dt);camera.updateProjectionMatrix();}
 const targetD=!started?(portrait?Math.max(7.5,4.35/(2*Math.tan(fv*Math.PI/360)*camera.aspect*.92)):6.55):(portrait?7.4:7.7)*zoom+Math.min(1.55,speed*.06);
 if(snap)camDist=targetD;else camDist=damp(camDist,targetD,4,dt);
 const eye=started?.80:portrait?.30:.73;
 const intended=new T.Vector3(p.x,p.y+eye,p.z);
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
const names={frontBumper:'передний бампер',rearBumper:'задний бампер',engine:'двигатель',hood:'капот',trunk:'крышка багажника',lampFR:'правая фара',lampFL:'левая фара',lampRL:'левый задний фонарь',lampRR:'правый задний фонарь',mirrorR:'правое зеркало',mirrorL:'левое зеркало',doorFL:'левая передняя дверь',doorFR:'правая передняя дверь',doorRL:'левая задняя дверь',doorRR:'правая задняя дверь',fenderFL:'левое переднее крыло',fenderFR:'правое переднее крыло',fenderRL:'левое заднее крыло',fenderRR:'правое заднее крыло',glassFront:'лобовое стекло',glassRear:'заднее стекло',wheelFL:'левое переднее колесо',wheelFR:'правое переднее колесо',wheelRL:'левое заднее колесо',wheelRR:'правое заднее колесо'};
function frame(ms){
 if(failed)return;const elapsed=prev?clamp((ms-prev)/1000,.0001,.24):1/60;prev=ms;
 const dt=Math.min(.085,elapsed);realTime+=dt;const input=ui.sample()||{...zero};lastInput={steer:input.steer||0,throttle:input.throttle||0,brake:input.brake||0,handbrake:input.handbrake||0,reverse};
 if(can()){acc+=Math.min(.075,elapsed)*(slow?.25:1);let it=0;while(acc>=1/120&&it<10){car.step(1/120,lastInput);acc-=1/120;it++;}}
 const p=car.pose();if(!paused){model.update(dt);site.update(!started?0:dt,p);
  if(started){const hit=car.sim.lastImpact;if(hit?.serial&&hit.serial!==seenHit){seenHit=hit.serial;snd.hit(hit.speed);witness.hit(hit);}witness.update(dt*(slow?.25:1),car);}}
 placeCamera(dt,input,p);
 if((uiTime+=dt)>.077||!frames){
  updateUI();uiTime=0;snd.update(tele.rpm,input.throttle||0,tele.kmh,can(),slow);
  if(tele.detached>seenParts){const name=tele.detachedNames.at(-1),v=names[name];ui.toast(v?'Отделилась деталь: '+v:'Отделилось деталей: '+tele.detached);seenParts=tele.detached;}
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
 site=createFacility(scene,world,renderer,touch);car=createVehicle({world,...BAYS[0]});model=createSedan(scene,car);witness=createWitness(scene,world);
 reset(false);ready=true;updateUI();window.addEventListener('resize',resize);
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();failed=true;paused=true;snd.update(0,0,0,false,false);ui.showError('Графический контекст остановлен. Обнови страницу, чтобы восстановить полигон.');});
 document.addEventListener('visibilitychange',()=>{prev=acc=0;if(document.hidden&&started&&!paused){paused=true;snd.update(0,0,0,false,false);updateUI();}});
 if(new URLSearchParams(location.search).has('inspect'))Object.defineProperty(window,'__s4',{value:Object.freeze({state:()=>({...car.telemetry(),...state(),x:car.pose().x,y:car.pose().y,z:car.pose().z,physicsClock:car.clock,frames,calls,tris,yaw,pitch,dpr,quality:scale,inputs:{...lastInput},guards:car.sim.stats().guardHits,impact:{...car.sim.lastImpact},W:width,H:height})})});
 requestAnimationFrame(frame);
}catch(e){console.error(e);ui.showError('Не удалось запустить 3D. Открой игру в браузере с WebGL 2 и аппаратным ускорением.');}
