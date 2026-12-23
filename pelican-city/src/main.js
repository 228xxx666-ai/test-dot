import * as T from 'three';
import {createCity} from './city.js';
import {createLife} from './life.js';
import {createHero} from './hero.js';
import {createUI} from './ui.js';
import {createSim,clamp,smooth,angleEase,angleDiff,cameraFraction} from './sim.js';
import {addAtmosphere,createContacts,createBeacon,createEffects} from './atmosphere.js';
import {createAudio} from './audio.js';

const canvas=document.querySelector('#game');
const coarse=matchMedia('(pointer:coarse)').matches||navigator.maxTouchPoints>0;
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const audio=createAudio();
let sim,ui,renderer,started=false,paused=false,lost=false,ready=false,focusMode='intro',manualTimer=0;
let yaw=.1,elev=.26,distance=coarse?6.8:7.8,camZoom=1;
function allow(){return ready&&started&&!paused&&!lost;}
const actions={
 start(){if(!ready||lost)return;if(!started){started=true;focusMode='ride';manualTimer=.1;}paused=false;audio.ready();uiNow();},
 pause(){if(!started||lost)return;paused=!paused;uiNow();},
 mount(){if(!allow())return;const what=sim.toggle();
   if(what==='walk'){focusMode='foot';ui.toast('Велосипед подождёт здесь');}
   else if(what==='ride'){focusMode='ride';ui.toast('В седле!');}
   else if(what==='far'){ui.toast('Подойди к велосипеду: '+Math.ceil(sim.distBike())+' м');}
   else ui.toast('Здесь тесно. Отъедь немного');uiNow();},
 bell(){if(!allow())return;sim.s.ring=.95;audio.bell();ui.toast(sim.s.riding?'Дзинь-дзинь!':'Привет, порт!');},
 reset(){if(!ready||!started)return;const finished=sim.s.finished;sim.reset();beacon.set(stops[sim.s.delivered]);manualTimer=0;focusMode='ride';ui.toast(finished?'Новый рейс открыток':'Ты снова у велосипеда');uiNow();},
 mute(){const m=audio.toggle();ui?.toast(m?'Звук выключен':'Звук включён');uiNow();},
 zoom(amount){camZoom=clamp(camZoom+amount*.07,.66,1.55);}
};
let scene,camera,city,stops=[],life,hero,sky,beacon,effects,contacts,prevTime=0,time=0,uiTime=0,fpsWatch=0,fpsSum=0;
let focusX=0,focusZ=25,quality=1,dpr=1,w=0,h=0,lastDraw=0,lastTris=0,frameCount=0;
const baseCamera=new T.Vector3(),aim=new T.Vector3(),want=new T.Vector3();
ui=createUI(actions);

function size(){
 if(!renderer)return;
 w=Math.max(1,canvas.clientWidth||innerWidth);h=Math.max(1,canvas.clientHeight||innerHeight);
 // Cap the long edge on high-density phones; HUD stays at native resolution.
 dpr=Math.min(devicePixelRatio||1,coarse?1.38:1.75,Math.sqrt((coarse?1270000:2500000)/(w*h)))*quality;
 renderer.setPixelRatio(dpr);renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
}
function uiNow(){
 if(!ui||!sim)return;
 const s=sim.s,t=stops[s.delivered],dx=t?t.x-s.x:0,dz=t?t.z-s.z:0;
 const relative=angleDiff(-Math.atan2(-dx,-dz),-yaw);
 ui.update({started,paused,riding:s.riding,nearBike:sim.nearBike(),speedKmh:Math.abs(s.speed)*3.6,
   delivered:s.delivered,total:stops.length,targetName:t?.name||'Свободная прогулка',targetDistance:Math.hypot(dx,dz),
   muted:audio.muted,finished:s.finished,heading:s.yaw,targetAngle:relative,clock:s.clock,modeHint:focusMode});
}
function letter(t,done){
 audio.letter(done);effects.burst(t.x,t.z);
 if(done){
   let best=0;try{best=Number(localStorage.getItem('pelican-port-best'))||0;
     if(!best||sim.s.clock<best)localStorage.setItem('pelican-port-best',String(sim.s.clock));}catch{}
   const total=Math.floor(sim.s.clock),str=Math.floor(total/60)+':'+String(total%60).padStart(2,'0');
   ui.toast('Рейс доставлен за '+str+'! Теперь можно просто кататься.');
 }else ui.toast(t.phrase||('Доставлено: '+t.name));
 beacon.set(stops[sim.s.delivered]);uiNow();
}
function positionCamera(dt,input){
 const s=sim.s,portrait=w/h<.79;
 if(!started){
   yaw=1.58+(reduced?0:Math.sin(time*.095)*.21);
   elev=portrait?.185:.205;
 }else if(!paused){
   const lx=input.lookX||0,ly=input.lookY||0;
   if(lx||ly){yaw-=lx*(coarse?.0063:.0048);elev=clamp(elev+ly*(coarse?.0042:.0038),.035,1.13);manualTimer=3.0;}
   else manualTimer=Math.max(0,manualTimer-dt);
   if(s.riding&&Math.abs(s.speed)>.32&&manualTimer<=0){yaw=angleEase(yaw,s.yaw,2.1,dt);elev=smooth(elev,.252,.32,dt);}
   if(input.zoom)actions.zoom(input.zoom);
 }
 const hBase=s.riding?1.38:1.06;
 let wantDistance;
 if(!started)wantDistance=portrait?6.4:6.35;
 else wantDistance=(s.riding?(portrait?7.25:7.35):5.3)*camZoom+Math.min(.95,Math.abs(s.speed)*.06);
 distance=smooth(distance,wantDistance,4.2,dt);
 focusX=smooth(focusX,s.x,13,dt);focusZ=smooth(focusZ,s.z,13,dt);
 const fov=!started?(portrait?56:48):portrait?64:58+Math.min(4.5,Math.abs(s.speed)*.25);
 const nextFov=smooth(camera.fov,fov,4,dt);if(Math.abs(nextFov-camera.fov)>.008){camera.fov=nextFov;camera.updateProjectionMatrix();}
 const behindX=Math.sin(yaw),behindZ=Math.cos(yaw),rightX=Math.cos(yaw),rightZ=-Math.sin(yaw);
 const offset=!started&&!portrait?-Math.min(2.4,(w/h)*1.13):0;
 // In portrait, focus lower on the menu's world layer to leave the card under the bird.
 const targetY=!started&&portrait?hBase-.57:hBase;
 const targetX=focusX+rightX*offset,targetZ=focusZ+rightZ*offset;
 aim.set(targetX,targetY,targetZ);
 want.set(targetX+behindX*distance*Math.cos(elev),Math.max(1.0,hBase+distance*Math.sin(elev)),targetZ+behindZ*distance*Math.cos(elev));
 const frac=cameraFraction(targetX,targetZ,want.x,want.z,city.obstacles);
 if(frac<1)want.lerpVectors(aim,want,frac);
 if(!frameCount||!started)camera.position.copy(want);else camera.position.lerp(want,1-Math.exp(-13*dt));
 const immediate=cameraFraction(targetX,targetZ,camera.position.x,camera.position.z,city.obstacles);
 if(immediate<.99)camera.position.lerpVectors(aim,camera.position,immediate);
 camera.lookAt(aim);
}
function debugState(){
 const {x,z,yaw:heroYaw,riding,speed,delivered,finished,bikeX,bikeZ,rideMetres,walkMetres}=sim.s;
 return {ready,started,paused,x,z,yaw:heroYaw,riding,speed,delivered,finished,bikeX,bikeZ,rideMetres,walkMetres,cameraYaw:yaw,cameraElev:elev,
   nearBike:sim.nearBike(),target:stops[delivered]&&{x:stops[delivered].x,z:stops[delivered].z,name:stops[delivered].name},
   total:stops.length,calls:lastDraw,triangles:lastTris,frames:frameCount,objects:scene.children.length,mobile:coarse,quality,dpr,gl:renderer.capabilities.isWebGL2?'WebGL2':'WebGL',size:[w,h]};
}
function animate(ms){
 if(lost)return;const real=prevTime?Math.min(.20,Math.max(.0005,(ms-prevTime)/1000)):1/60;prevTime=ms;
 const dt=Math.min(.09,real);if(!paused)time+=dt;
 const input=ui.sample()||{x:0,y:0};
 if(allow()){const count=Math.ceil(dt/(1/60));for(let i=0;i<count;i++)sim.step(input,dt/count,yaw,letter);}
 const s=sim.s;
 if(!paused){
   hero.bird.position.set(s.x,city.surfaceHeight?.(s.x,s.z)??0,s.z);hero.bird.rotation.y=s.yaw;
   hero.bike.position.set(s.bikeX,city.surfaceHeight?.(s.bikeX,s.bikeZ)??0,s.bikeZ);hero.bike.rotation.y=s.bikeYaw;
   const bank=s.riding&&!reduced?-s.steer*clamp(Math.abs(s.speed)*.021,0,.19):0;
   hero.bird.rotation.z=smooth(hero.bird.rotation.z,bank*.89,9,dt);
   hero.bike.rotation.z=smooth(hero.bike.rotation.z,s.riding?bank:-.064,8,dt);
   hero.update({dt,time,riding:s.riding,speed:s.speed,steer:s.steer,bell:s.ring,phase:s.phase});
   life.update(dt,time,{x:s.x,z:s.z,riding:s.riding,speed:s.speed,ring:s.ring});
   city.update?.(dt,time);sky.update(s.x,s.z,time);contacts.update(s,city.surfaceHeight);effects.update(dt);
 }
 positionCamera(dt,input);beacon.update(time,yaw);if((uiTime+=dt)>.065){uiNow();uiTime=0;}
 renderer.render(scene,camera);frameCount++;lastDraw=renderer.info.render.calls;lastTris=renderer.info.render.triangles;
 // Slow devices reduce rendering resolution, not game speed or control precision.
 if(frameCount>30){fpsWatch++;fpsSum+=real;if(fpsWatch>=80){const avg=fpsSum/fpsWatch;
   const next=avg>.039?Math.max(.65,quality-.13):avg<.020?Math.min(1,quality+.045):quality;
   if(next!==quality){quality=next;size();}fpsSum=0;fpsWatch=0;}}
 requestAnimationFrame(animate);
}
try{
 renderer=new T.WebGLRenderer({canvas,alpha:false,antialias:true,powerPreference:'high-performance'});
 renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.02;
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
 scene=new T.Scene();scene.background=new T.Color(0xe4d8c5);
 camera=new T.PerspectiveCamera(54,1,.085,350);
 sky=addAtmosphere(scene,renderer,coarse);city=createCity(scene);stops=city.stops;
 life=createLife(scene,city);hero=createHero();scene.add(hero.bike,hero.bird);sim=createSim(city.obstacles,stops,life.traffic);
 beacon=createBeacon(scene,city.surfaceHeight);beacon.set(stops[0]);contacts=createContacts(scene);effects=createEffects(scene);
 window.addEventListener('resize',size);size();
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();lost=true;paused=true;ui.showError('Графический контекст остановлен. Обнови страницу, чтобы вернуться в порт.');});
 document.addEventListener('visibilitychange',()=>{prevTime=0;if(document.hidden&&started&&!paused){paused=true;uiNow();}});
 ready=true;uiNow();
 if(new URLSearchParams(location.search).has('inspect'))Object.defineProperty(window,'__pelican',{value:Object.freeze({state:debugState,stops:()=>stops.map(({x,z,name})=>({x,z,name})),blocks:()=>city.obstacles.map(({minX,maxX,minZ,maxZ})=>({minX,maxX,minZ,maxZ}))})});
 requestAnimationFrame(animate);
}catch(e){console.error(e);ui.showError('Не удалось запустить 3D. Открой игру в браузере с WebGL 2 и включённым аппаратным ускорением.');}
