/**
 * Deterministic simulation bench. Same car, structure and wheel solver as the browser.
 * No renderer, image-based damage metric or scripted crash animation.
 * node tests/bench.mjs [--only=idle,drive,turn,bump,impact,course,engine,tyre,clock,longrun] [--json] [--report]
 */
import {createVehicle} from '../src/vehicle.js';
import {createWorld} from '../src/world.js';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const DT=1/120, zero={steer:0,throttle:0,brake:0,handbrake:0,reverse:false};
const args=process.argv.slice(2),only=args.find(s=>s.startsWith('--only='))?.slice(7).split(','),
  has=s=>!only||only.includes(s), res={}, checks=[], calls={ticks:0};
const round=(n,p=3)=>Number.isFinite(n)?Number(n.toFixed(p)):null;
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const v3=(x=0,y=0,z=0)=>({x,y,z}), mag=a=>Math.hypot(a.x,a.y,a.z);
const hspeed=p=>Math.hypot(p.vx,p.vz), elapsed=(t0,t1)=>Math.max(0,t1-t0);
function check(label,pass,value=''){checks.push({label,pass:!!pass,...(value!==''?{value}: {})});}
function flat(height=null){
  if(!height){const up={x:0,y:1,z:0};return {height:()=>0,normal:()=>up,contact:()=>null,grip:()=>1};}
  return {height,normal:(x,z)=>{
    const e=.01,dx=(height(x+e,z)-height(x-e,z))/(2*e),dz=(height(x,z+e)-height(x,z-e))/(2*e),n=Math.hypot(dx,1,dz);
    return {x:-dx/n,y:1/n,z:-dz/n};
  },contact:()=>null,grip:()=>1};
}
function newCar(world=flat(),opt={}){return createVehicle({world,x:0,y:0,z:0,yaw:0,...opt});}
function step(c,input=zero){c.step(DT,input);calls.ticks++;}
function run(c,t,input=zero,cb=null){
  for(let i=0,N=Math.round(t/DT);i<N;i++){step(c,input);if(cb)cb((i+1)*DT,c);}
}
function stat(c){
  let x=0,y=0,z=0,vx=0,vy=0,vz=0,m=0,kin=0,finite=true;
  for(const n of c.sim.nodes){const w=n.mass;m+=w;x+=n.x*w;y+=n.y*w;z+=n.z*w;vx+=n.vx*w;vy+=n.vy*w;vz+=n.vz*w;
    kin+=w*(n.vx*n.vx+n.vy*n.vy+n.vz*n.vz)*.5;
    if(!(w>0)||!Number.isFinite(n.x+n.y+n.z+n.vx+n.vy+n.vz))finite=false;}
  return {x:x/m,y:y/m,z:z/m,vx:vx/m,vy:vy/m,vz:vz/m,mass:m,kin,finite};
}
const wheels=c=>c.gear.wheels;
function dam(c){
 const beams=c.sim.beams;
 const b=beams.filter(b=>b.broken).length;
 const diffs=beams.map(b=>Math.abs(b.rest-b.original));
 const names=Object.entries(c.sim.parts).filter(([k,p])=>p.detached).map(([k])=>k);
 for(const w of wheels(c)) if(w.detached&&!names.includes('wheel'+w.key))names.push('wheel'+w.key);
 return {broken:b,restChanged:diffs.filter(d=>d>.001).length,restSum:diffs.reduce((a,b)=>a+b,0),
         restMax:Math.max(...diffs,0),detached:names,guards:c.sim.stats?.().guardHits??0};
}
function info(c){const n=c.sim.nodes,b=c.sim.beams,s=stat(c);
 return {massKg:round(s.mass,2),nodeCount:n.length,beamCount:b.length,parts:Object.keys(c.sim.parts).length,
         wheelCount:wheels(c).length,socketCount:(c.sim.sockets||[]).length,foldCount:(c.sim.folds||[]).length,treadMasses:wheels(c).reduce((a,w)=>a+w.tread.flat().length,0),tyreBeltLinks:c.gear.tyreLinkCount,internalHz:c.sim.hz,breakableBodyGroups:Object.values(c.sim.parts).filter(p=>p.mounts.length>0).length,positiveMass:n.every(n=>n.mass>0),
         seatCount:b.filter(b=>b.kind==='seat').length,finiteBeamIndices:b.every(b=>Number.isInteger(b.a)&&Number.isInteger(b.b)&&b.a>=0&&b.a<n.length&&b.b>=0&&b.b<n.length&&b.a!==b.b),
         minMass:round(Math.min(...n.map(n=>n.mass)),4),maxMass:round(Math.max(...n.map(n=>n.mass)),2)};
}
function settle(c,seconds=3){run(c,seconds,{...zero,brake:1});return stat(c);}
function toSpeed(c,target,seconds=20,throttle=1,onStep){
 const a=stat(c);let last=a,d=0;
 for(let i=0,N=Math.round(seconds/DT);i<N;i++){
   step(c,{...zero,throttle});
   const q=stat(c);d+=dist(q,last);last=q;
   if(onStep)onStep(q,i*DT);
   if(hspeed(q)*3.6>=target)return {reached:true,t:(i+1)*DT,d,q};
   if(!q.finite)break;
 }
 return {reached:false,t:seconds,d,q:last};
}
function forceStop(c,maxTime=12){
 let distance=0,q=stat(c),last=q;
 for(let i=0;i<maxTime/DT;i++){step(c,{...zero,brake:1});q=stat(c);distance+=dist(q,last);last=q;
   if(hspeed(q)*3.6<=1)return {time:(i+1)*DT,distance,stopped:true,q};if(!q.finite)break;}
 return {time:maxTime,distance,stopped:false,q};
}
function bodyLocal(c,point){
 const p=c.pose(), d={x:point.x-p.x,y:point.y-p.y,z:point.z-p.z};
 const dot=a=>a.x*d.x+a.y*d.y+a.z*d.z;
 return v3(dot(p.right),dot(p.up),dot(p.forward));
}
function centroid(c,idx){let p=v3(),m=0;for(const i of idx){const n=c.sim.nodes[i];p.x+=n.x*n.mass;p.y+=n.y*n.mass;p.z+=n.z*n.mass;m+=n.mass;}
 return v3(p.x/m,p.y/m,p.z/m);}
if(has('idle')){
 const c=newCar(),model=info(c);res.model=model;
 settle(c,3);const a=stat(c);let drift=0,rms=0,maxY=0,finite=true;
 run(c,2,{...zero,brake:1},(_,c)=>{const s=stat(c);drift=Math.max(drift,dist(s,a));rms=Math.max(rms,Math.sqrt(2*s.kin/s.mass));maxY=Math.max(maxY,Math.abs(s.y-a.y));finite&&=s.finite;});
 const s=stat(c),w=wheels(c),load=w.map(w=>w.load??0),damage=dam(c);
 res.idle={...damage,driftM:round(drift,5),verticalDriftM:round(maxY,5),maxRmsNodeSpeed:round(rms,4),comHeightM:round(s.y,3),
   loadsN:load.map(n=>round(n,0)),loadFraction:round(load.reduce((a,b)=>a+b,0)/(s.mass*9.81),3),
   wheelTravelM:w.map(w=>round(w.compression)),treadDeflectionM:w.map(w=>round(w.deflection)),finite};
 check('Положительные массы и корректные связи',model.positiveMass&&model.finiteBeamIndices);
 check('Машина в покое не распадается и не уползает более чем на 15 см',finite&&drift<.15&&damage.broken===0&&damage.detached.length===0,res.idle.driftM);
 check('Четыре нагруженных колеса несут вес машины (±20%)',load.length===4&&load.every(l=>l>10)&&Math.abs(res.idle.loadFraction-1)<.20,res.idle.loadFraction);
}
if(has('drive')){
 const c=newCar();settle(c);const a=stat(c),acc=toSpeed(c,50,18),accDmg=dam(c),maxV=hspeed(acc.q)*3.6;
 const stop=forceStop(c),after=dam(c);
 const rev=newCar();settle(rev);const r0=stat(rev);run(rev,3,{...zero,throttle:.75,reverse:true});const r1=stat(rev);
 res.drive={reached50:acc.reached,t50:round(acc.t),distanceTo50M:round(acc.d,2),kmhBeforeBraking:round(maxV,2),
   xDriftM:round(acc.q.x-a.x,3),stopTo1:stop.stopped,brakingM:round(stop.distance,2),brakingS:round(stop.time,3),
   rpmAtStop:round(c.gear.rpm,0),detached:after.detached,broken:after.broken,guards:after.guards,
   accelerationBroken:accDmg.broken,reverseZMetres:round(r1.z-r0.z),reverseFinalKmh:round(r1.vz*3.6,2)};
 check('Разгон до 50 км/ч на горизонтали, без разрушения автомобиля',acc.reached&&accDmg.broken===0&&accDmg.detached.length===0,res.drive.t50);
 check('Торможение с достигнутой скорости до 1 км/ч',acc.reached&&stop.stopped&&stop.q.finite&&after.broken===0,res.drive.brakingM);
 check('Задний ход действительно едет в +Z',r1.z-r0.z>1&&r1.vz>.2,res.drive.reverseZMetres);
}
if(has('turn')){
 res.turn=[];
 for(const sign of [-1,1]){
  const c=newCar();settle(c);const acc=toSpeed(c,30,12),prev={forward:{...c.pose().forward}},a=stat(c),before=dam(c);
  let minUp=1;run(c,1.8,{...zero,throttle:.28,steer:sign*.40},(_,c)=>{minUp=Math.min(minUp,c.pose().up.y);});
  const end=c.pose(),q=stat(c),d=dam(c),signedYaw=Math.atan2(prev.forward.z*end.forward.x-prev.forward.x*end.forward.z,prev.forward.x*end.forward.x+prev.forward.z*end.forward.z)*180/Math.PI;
  res.turn.push({steer:sign*.4,actualEntryKmh:round(hspeed(acc.q)*3.6,2),deltaX:round(q.x-a.x,3),yawDeg:round(signedYaw,2),maxRollPitchDeg:round(Math.acos(Math.max(-1,Math.min(1,minUp)))*180/Math.PI,2),broken:d.broken-before.broken,finite:q.finite});
 }
 const [l,r]=res.turn;check('Оба знака руля дают противоположное боковое смещение без поломки',l.deltaX<-.3&&r.deltaX>.3&&l.yawDeg*r.yawDeg<0&&l.broken+r.broken===0&&l.finite&&r.finite,[l.deltaX,r.deltaX]);
}
if(has('bump')){
 const height=(x,z)=>{const u=(z+.15)/1.8,v=(x-.75)/.48;return Math.abs(u)<1&&Math.abs(v)<1?.075*(.5+.5*Math.cos(Math.PI*u))*(.5+.5*Math.cos(Math.PI*v)):0;};
 const c=newCar(flat(height),{z:15});settle(c);
 const w=wheels(c),base=w.map(w=>w.compression||0);let peakRight=0,peakLeft=0,diff=0,hitHeight=0,contactN=0,crestReached=false;
 const s=stat(c);let travelPeak=0,minUp=1;
 for(let i=0;i<14/DT;i++){
   step(c,{...zero,throttle:.57});
   const q=stat(c);if(!q.finite)break;
   const abs=w.map((w,i)=>w.compression-base[i]);
   const wc=w.map(w=>c.sim.nodes[w.hub]);const hw=wc.map(n=>height(n.x,n.z));hitHeight=Math.max(hitHeight,...hw);
   if(q.z<6&&q.z>-5){const r=w.findIndex(w=>w.front&&c.sim.nodes[w.hub].rx>0),l=w.findIndex(w=>w.front&&c.sim.nodes[w.hub].rx<0);
     if(r>=0&&l>=0){peakRight=Math.max(peakRight,abs[r]);peakLeft=Math.max(peakLeft,abs[l]);diff=Math.max(diff,Math.abs(abs[r]-abs[l]));}
     contactN=Math.max(contactN,...w.map(w=>w.load));travelPeak=Math.max(travelPeak,...abs.map(Math.abs));minUp=Math.min(minUp,c.pose().up.y);}
   if(q.z< -4){crestReached=true;break;}
 }
 res.bump={crestReached,heightUnderWheelM:round(hitHeight,4),peakRightFrontAdditionalM:round(peakRight,4),peakLeftFrontAdditionalM:round(peakLeft,4),
   peakDifferenceFrontM:round(diff,4),maxWheelLoadN:round(contactN,0),maxTravelDeviationM:round(travelPeak,4),broken:dam(c).broken,comHeightBeforeM:round(s.y)};
 check('Самостоятельное прохождение одностороннего выступа даёт различный ход колёс',crestReached&&hitHeight>.025&&diff>.003&&dam(c).broken===0,res.bump.peakDifferenceFrontM);
}
if(has('impact')){
 function impact(target,offset=false){
   const world=flat(),bar={active:false,faceZ:0,capX:0,hits:0};let beforeKmh=0,firstHitKmh=null;
   // Same rigid unilateral fixture at three entry speeds. Place it clear of the
   // exterior AFTER speed has been reached; it stays motionless for the collision.
   // The car gets to speed under its own power, including tire spin and spring preload.
   world.contact=(x,y,z,r)=>{
     if(!bar.active||y-r>2.8||z-r>bar.faceZ||x-r>bar.capX)return null;
     const dx=Math.max(0,x-bar.capX),dz=Math.max(0,z-bar.faceZ),d=Math.hypot(dx,dz);
     if(d>=r)return null;
     if(firstHitKmh===null)firstHitKmh=beforeKmh;
     bar.hits++;
     if(d>1e-8)return {nx:dx/d,ny:0,nz:dz/d,depth:r-d,type:'fixture'};
     return bar.faceZ-z<bar.capX-x?{nx:0,ny:0,nz:1,depth:r+bar.faceZ-z,type:'fixture'}:
       {nx:1,ny:0,nz:0,depth:r+bar.capX-x,type:'fixture'};
   };
   const c=newCar(world,{yaw:offset?.22:0});settle(c);
   const acc=toSpeed(c,target,25),baseline=dam(c);let q=acc.q;
   // Distance between mass centres of two physical cross-sections, invariant to
   // rigid rotation/translation. Nose = front rail to the front of the cabin;
   // cell = front to back of the passenger-cell floor. We do not include bumper debris.
   const rings=[-2.015,-.68,.96].map(z=>c.sim.parts.chassis.nodes.filter(i=>Math.abs(c.sim.nodes[i].rz-z)<1e-5));
   if(rings.some(a=>a.length<3))throw Error('Chassis measuring stations no longer match the reference model');
   const length=(a,b)=>{const u=centroid(c,rings[a]),v=centroid(c,rings[b]);return Math.hypot(u.x-v.x,u.y-v.y,u.z-v.z);};
   const noseBefore=length(0,1),cabinBefore=length(1,2);
   bar.faceZ=Math.min(...c.sim.nodes.map(n=>n.z-(n.radius??0)))-.26;
   bar.capX=offset?q.x+.06:1e6;bar.active=true;
   const breaks=new Map();let minSpeed=hspeed(q),maxSpeed=0,snapshot15=null;
   let maxMotion=0,motionPart=null,finite=true;
   for(let i=0,N=Math.round(2.5/DT);i<N;i++){
     beforeKmh=hspeed(q)*3.6;step(c,zero);q=stat(c);finite&&=q.finite;minSpeed=Math.min(minSpeed,hspeed(q));maxSpeed=Math.max(maxSpeed,hspeed(q));
     if(i===18)snapshot15=dam(c);
     for(const [name,part] of Object.entries(c.sim.parts)){
       if(!part.detached||!part.nodes.length)continue;
       const local=bodyLocal(c,centroid(c,part.nodes));
       if(!breaks.has(name))breaks.set(name,local);
       else{const a=breaks.get(name),d=Math.hypot(local.x-a.x,local.y-a.y,local.z-a.z);
         if(d>maxMotion){maxMotion=d;motionPart=name;}}
     }
   }
   const end=dam(c),maxRelativeRest=c.sim.beams.reduce((m,b)=>Math.max(m,Math.abs(b.rest/b.original-1)),0);
   return {type:offset?'offset':'full',targetKmh:target,targetReached:acc.reached,entryKmh:round(firstHitKmh,2),hits:bar.hits,
      broken:end.broken-baseline.broken,changedRest1mm:end.restChanged,plasticMetres:round(end.restSum-baseline.restSum,4),maxBeamSetM:round(end.restMax,5),
      frontRailShorteningM:round(noseBefore-length(0,1),4),cabinFloorShorteningM:round(cabinBefore-length(1,2),4),maxBeamSetFraction:round(maxRelativeRest,4),detached:end.detached,movingDetachedPart:motionPart,maxPartTravelInCabinFrameM:round(maxMotion,4),
      kgAtEnd:round(q.mass,3),finite,guards:end.guards,brokenAt150ms:snapshot15?.broken??0};
 }
 res.impact=[impact(12),impact(30),impact(55),impact(65,true)];
 const [a,b,c,o]=res.impact;
 check('Удары действительно произошли с достигнутых мотором скоростей',res.impact.every(r=>r.targetReached&&r.entryKmh!==null&&r.finite),res.impact.map(s=>s.entryKmh));
 check('Сильный прямой удар даёт больший остаточный след, чем слабый',c.plasticMetres>a.plasticMetres+.1&&c.broken>=a.broken,[a.plasticMetres,c.plasticMetres]);
 check('Сильный или смещённый удар отделяет физическую деталь; она движется независимо',
    res.impact.some(r=>r.detached.length>0&&r.maxPartTravelInCabinFrameM>.02),res.impact.map(r=>r.detached.length));
 check('В этих ударах нет NaN/Inf и аварийного ограничения скорости узлов',res.impact.every(r=>r.finite&&r.guards===0));
}
if(has('course')){
 const world=createWorld();let n=0,fst=null,before=0;const hit=world.contact.bind(world);
 world.contact=(...a)=>{const r=hit(...a);if(r?.type==='impact'){n++;if(fst===null)fst=before;}return r;};
 const c=newCar(world,{x:world.bays[0].x,y:.002,z:world.bays[0].z,yaw:world.bays[0].yaw});
 // Exactly the same initial physical settle as reset() in src/main.js. Gas is then held until contact.
 run(c,70/120,{...zero,brake:.68});const start=stat(c);let last=start,sec=0,peak=0,secondsAfterContact=0;
 for(;sec<20;sec+=DT){before=hspeed(last)*3.6;peak=Math.max(peak,before);step(c,{...zero,throttle:fst===null?1:0});last=stat(c);
    if(fst!==null){secondsAfterContact+=DT;if(secondsAfterContact>=2.0)break;}if(!last.finite)break;}
 const d=dam(c);res.course={entryKmh:round(fst,2),peakKmh:round(peak,2),distanceM:round(dist(last,start),2),timeS:round(sec,2),wallContactQueries:n,
   broken:d.broken,changedRest1mm:d.restChanged,detached:d.detached,finite:last.finite,guards:d.guards};
 check('На сцене «Барьер» достаточно удерживать газ: машина достигает стены и мнётся',fst!==null&&d.restSum>.01&&last.finite,res.course.entryKmh);
}
if(has('engine')){
 const c=newCar(),p=c.sim.parts.engine;settle(c);
 if(p?.mounts?.length){
   // A subsystem-isolation test, not called a naturally occurring crash.
   for(const i of p.mounts)c.sim.breakBeam(i);
   const a=stat(c);let peakTorque=0;
   run(c,1.3,{...zero,throttle:1},()=>{peakTorque=Math.max(peakTorque,Math.abs(c.gear.driveTorque||0));});
   const q=stat(c);res.engine={fixture:'disconnect all engine mounts',mountBeams:p.mounts.length,engineDetached:p.detached,
      peakDriveTorqueNm:round(peakTorque,2),comMovementM:round(dist(a,q),4),guards:dam(c).guards};
   check('После преднамеренного отсоединения мотора нет тяги на ведущих колёсах',p.detached&&peakTorque<.1,res.engine.peakDriveTorqueNm);
 }else check('Присутствуют физические опоры двигателя',false);
}
if(has('tyre')){
 const car=newCar();settle(car);
 const front=wheels(car).find(w=>w.key==='FL'),next=wheels(car).find(w=>w.key==='FR');
 const before={kPa:front.pressureKPa,oppositeKPa:next.pressureKPa,hub:front.center.y,def:front.deflection};
 // Deliberate valve loss: a direct mechanism check, not a claim that any given crash punctures it.
 car.gear.punctureWheel('FL');run(car,3,{...zero,brake:1});
 res.tyre={fromKPa:round(before.kPa,1),toKPa:round(front.pressureKPa,1),oppositeKPa:round(next.pressureKPa,1),
   beforeDeflectionM:round(before.def,4),afterDeflectionM:round(front.deflection,4),hubSinkM:round(before.hub-front.center.y,4)};
 check('Выпуск воздуха из одной шины снижает её давление и высоту ступицы, но не спускает соседнюю',front.punctured&&front.pressureKPa<before.kPa*.32&&next.pressureKPa>before.oppositeKPa*.8&&res.tyre.hubSinkM>.007,res.tyre.hubSinkM);
}
// Document the speed envelope rather than claiming the fictional car can reach
// a real-world brochure top speed. Same motor and nonscripted tyre model; only
// the length of the level, collision-free test surface differs from the game.
if(has('longrun')){
 const car=newCar(flat(),{y:.002,yaw:.04});run(car,70/120,{...zero,brake:.68});run(car,1.3,{...zero,brake:.68});
 let peak=0;const tail=[],samples={};for(let i=1;i<=60/DT;i++){step(car,{...zero,throttle:1});if(i%120!==0)continue;const q=stat(car),k=hspeed(q)*3.6;
  if(!q.finite)throw Error('Nonfinite constant-throttle run');peak=Math.max(peak,k);if(i*DT>=50)tail.push(k);if(i%1200===0)samples[i/120]=round(k,2);}
 res.longrun={seconds:60,entrySurface:'flat',terminalMeanKmh:round(tail.reduce((a,b)=>a+b)/tail.length,2),last10sRangeKmh:round(Math.max(...tail)-Math.min(...tail),3),peakKmh:round(peak,2),samples,gear:car.gear.gear,rpm:round(car.gear.rpm,0),guards:dam(car).guards,broken:dam(car).broken};
}
if(has('clock')){
 const repeat=dt=>{const car=newCar();for(let i=0;i<5/dt;i++){const settling=i<2/dt;car.step(dt,{...zero,throttle:settling?0:1,brake:settling?1:0});calls.ticks++;}return car;};
 const a=repeat(1/120),b=repeat(1/30);
 const error=Math.max(...a.sim.nodes.map((n,i)=>{const p=b.sim.nodes[i];return Math.hypot(n.x-p.x,n.y-p.y,n.z-p.z);}));
 res.clock={innerHz:a.sim.hz,ticks120:a.sim.stats().step,ticks30:b.sim.stats().step,maxNodeDiscrepancyM:round(error,10)};
 check('При одинаковых командах разбиение на 30 или 120 внешних шагов в секунду не меняет движение',res.clock.ticks120===res.clock.ticks30&&error<1e-7,res.clock.maxNodeDiscrepancyM);
}
const fileHashes={};
for(const name of ['structure','running-gear','vehicle','world'])fileHashes[name+'.js']=createHash('sha256').update(await readFile(new URL('../src/'+name+'.js',import.meta.url))).digest('hex');
function report(r,c){
 const lines=['# Проверка S4 / Полигон','','**Отдельные проверки:** [плавность изображения, сцепление и торможение на четырёх покрытиях](ROAD-TESTS.md); [локальная реакция шести окон и соответствие схеме повреждений](GLASS-TESTS.md); [швы, капот, бампер и момент отрыва](SHELL-TESTS.md).','','Это измерения **в собственной симуляции S4**, не сертификация автомобиля и не сравнение результатов с BeamNG.drive. Проверяется та же физическая модель, что вызывается в браузере, но без отрисовки. Все числа ниже вычисляет `node tests/bench.mjs --report`, а не HUD.','','## Как устроен стенд','',
 'Входной шаг 1/120 с; внутренний шаг задаёт решатель. Если не сказано иначе, новая машина сначала 3 с стоит на плоской горизонтальной дороге с нажатым тормозом. Скорость — горизонтальный модуль скорости общего центра масс узлов, не скорость вращения одного колеса. Траектория торможения интегрируется по этому центру масс.',''];
 if(r.model)lines.push('## Машина и покой','',`Фактическая сумма масс: **${r.model.massKg} кг**; узлы с положительной массой: ${r.model.nodeCount} (точек протектора: ${r.model.treadMasses}). Структурные связи кузова и креплений: ${r.model.beamCount}, из них односторонние контактные опоры: ${r.model.seatCount}; отдельно связи лент шин: ${r.model.tyreBeltLinks}. Поперечные опоры креплений и направляющие: ${r.model.socketCount}; физические четырёхточечные складки: ${r.model.foldCount}. Кузовные группы с собственными разрушаемыми креплениями: ${r.model.breakableBodyGroups}; колёса: ${r.model.wheelCount}. Массы отдельных узлов: ${r.model.minMass}–${r.model.maxMass} кг.`,'',
 `За следующие 2 с на тормозе горизонтальный дрейф не превысил ${r.idle.driftM} м, вертикальный — ${r.idle.verticalDriftM} м. Высота центра масс: ${r.idle.comHeightM} м. Реакции четырёх колёс в конце интервала (Н): **${r.idle.loadsN.join(' / ')}**; сумма составляет ${r.idle.loadFraction} от веса машины. Обрывы: ${r.idle.broken}.`,'');
 if(r.drive)lines.push('## Езда','',`Полный газ, плоская дорога: 0–50 км/ч ${r.drive.reached50?'за '+r.drive.t50+' с, пройдено '+r.drive.distanceTo50M+' м':'не достигнуты за 18 с'}. Затем полный тормоз: ${r.drive.kmhBeforeBraking} → ${r.drive.stopTo1?'≤1 км/ч':'не достигнута остановка за 12 с'}, путь **${r.drive.brakingM} м**, время ${r.drive.brakingS} с. Поломки на разгоне и торможении: ${r.drive.broken}. При отдельном заезде задним ходом за 3 с (газ 75%) смещение назад — ${r.drive.reverseZMetres} м.`,'');
 if(r.turn)lines.push('Симметричная проверка руля: разгон до 30 км/ч, затем 1,8 с при 28% газа и 40% руля. Смещение поперёк начальной оси, изменение направления:','',...r.turn.map(a=>`- ${a.steer<0?'Влево':'Вправо'}: x = ${a.deltaX} м, угол = ${a.yawDeg}°, обрывов ${a.broken}.`),'');
 if(r.bump)lines.push('## Односторонняя неровность','',`Правый след наезжает на гладкий отдельно заданный выступ высотой 7,5 см (контрольный профиль, не вся дорожка из игры). Максимальная высота под центром колеса — ${r.bump.heightUnderWheelM} м. Максимальная разность дополнительных ходов передних подвесок в один момент: **${r.bump.peakDifferenceFrontM} м**; максимальная реакция одного колеса — ${r.bump.maxWheelLoadN} Н. Обрывов: ${r.bump.broken}.`,'');
 if(r.impact){
   const names=r=>r.length?r.join(', '):'—';
   lines.push('## Сопоставимые удары','',
   'Машина разгоняется сама. После достижения заданной скорости стенд ставит неподвижную вертикальную грань на 26 см перед ближайшим узлом; пересечения в момент включения нет. Газ отпускается. Скорость указывается для последнего шага перед первым контактом. В смещённом варианте угол машины к нормали — 0,22 рад, край стенда захватывает лишь часть её ширины. Реакцию считаем 2,5 с.','','| Вариант | Вход, км/ч | Балок с остатком >1 мм | Σ остатка, м | Укорочение носовой секции, см | Обрывов | Отделившиеся группы |','|---|---:|---:|---:|---:|---:|---|',
   ...r.impact.map(a=>`| ${a.type==='full'?'Прямой':'Смещённый'} | ${a.entryKmh??'нет контакта'} | ${a.changedRest1mm} | ${a.plasticMetres} | ${round(a.frontRailShorteningM*100,1)} | ${a.broken} | ${names(a.detached)} |`),'',
   'Σ остатка — сумма абсолютных изменений ненагруженной длины балок. Это **не** укорочение носа машины и **не** смещение одной детали. Укорочение носовой секции считается отдельно: разность расстояний между физическими поперечинами передней части силового каркаса и начала салона до удара и в конце окна наблюдения. В список отделения входят также детали, утратившие связь с шасси вместе с родительской панелью. Один удар не обязан отделять всё.',
   ...r.impact.filter(a=>a.movingDetachedPart).map(a=>`- ${a.entryKmh} км/ч: центр масс отделившейся группы \`${a.movingDetachedPart}\` после отрыва сместился ещё на ${a.maxPartTravelInCabinFrameM} м в системе координат салона.`),'');
 }
 if(r.course)lines.push('## Как это повторить в игре','',`В сцене «Барьер» есть неподвижный бетонный блок. Стенд начинает в штатной позиции с теми же 70 подготовительными шагами (тормоз 68%), что и игровой старт. При немедленном полном газе стенд зафиксировал первый контакт примерно при ${r.course.entryKmh??'н/д'} км/ч. Через две секунды после удара: ${r.course.broken} обрывов, ${r.course.changedRest1mm} связей с остатком >1 мм. Отделившиеся группы: ${r.course.detached.join(', ')||'нет'}.`,'');
 if(r.engine)lines.push('Отдельная проверка моторного тракта: намеренно разомкнули связи опор двигателя в стенде (не выдаётся за результат аварии), дали полный газ на 1,3 с. Максимальный момент от привода: '+r.engine.peakDriveTorqueNm+' Н·м.','');
 if(r.tyre)lines.push('## Отдельная проверка шины','',`После трёх секунд покоя намеренно открывается утечка в передней левой шине. За следующие три секунды её избыточное давление изменилось с ${r.tyre.fromKPa} до ${r.tyre.toKPa} кПа; передняя правая осталась при ${r.tyre.oppositeKPa} кПа. Максимальная радиальная деформация протектора слева: ${round(1000*r.tyre.beforeDeflectionM,1)} → ${round(1000*r.tyre.afterDeflectionM,1)} мм; ступица опустилась на ${round(1000*r.tyre.hubSinkM,1)} мм. Это стендовая проверка пневматической модели, а не утверждение, что шина прокалывается при каждом ударе.`,'');
 if(r.longrun)lines.push('## Полный газ на длинной прямой','',`На искусственной бесконечной ровной сухой дороге, с полным газом в течение ${r.longrun.seconds} с: через 10 с — ${r.longrun.samples[10]} км/ч, через 30 с — ${r.longrun.samples[30]} км/ч, через 60 с — ${r.longrun.samples[60]} км/ч; среднее за отметки 50–60 с — **${r.longrun.terminalMeanKmh} км/ч** (размах ${r.longrun.last10sRangeKmh} км/ч). В конце — ${r.longrun.gear}-я передача, ${r.longrun.rpm} об/мин, обрывов ${r.longrun.broken}, аварийных ограничений скорости узлов ${r.longrun.guards}. Обычная площадка короче. Это наблюдавшаяся скорость на отметке времени, не доказанная предельная скорость модели и не паспорт реального автомобиля.`, '');
 if(r.clock)lines.push('## Физические часы','',`Те же пять секунд (2 с покоя, затем 3 с газа) поданы кадрами по 1/30 и 1/120 с. Внутренний шаг — 1/${r.clock.innerHz} с, выполнено ${r.clock.ticks30}/${r.clock.ticks120} подшагов. Наибольшее расхождение координат любого узла: ${r.clock.maxNodeDiscrepancyM} м. Это проверка разбиения времени, не замер кадров в секунду на телефоне.`,'');
 lines.push('## Результаты проверок','',...c.map(a=>'- '+(a.pass?'✓':'✗')+' '+a.label),'','Эти режимы не проверяют производительность на всех телефонах или точность воспроизведения реального краш-теста; численная устойчивость в проверенных прогонах не гарантирует её во всех возможных комбинациях нагрузок.');
 lines.push('','**Проверенная версия физики** (SHA‑256 файлов):','',...Object.entries(fileHashes).map(([k,v])=>'- `src/'+k+'`: `'+v+'`'));
 return lines.join('\n')+'\n';
}
if(args.includes('--report')){
 if(only)throw Error('Use full benchmark (no --only) to write the validation file');
 await writeFile(new URL('../docs/VALIDATION.md',import.meta.url),report(res,checks));
}
const result={fixedEntryHz:1/DT,steps:calls.ticks,fileHashes,results:res,checks};
console.log(JSON.stringify(result,null,args.includes('--json')?0:2));
if(checks.some(x=>!x.pass))process.exitCode=1;
