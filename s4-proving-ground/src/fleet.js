import {createVehicle} from './vehicle.js';
import {createWorld} from './world.js';
import {STRUCTURE_STEP as H} from './structure.js';
import {normalizeGarage} from './garage-spec.js';
import {boxesOverlap,trafficBounds,trafficCounters,createTrafficSkin,prepareTrafficSkin,solveTrafficPair} from './fleet-contacts.js';

const NEUTRAL=Object.freeze({steer:0,throttle:0,brake:0,handbrake:0,reverse:false});
export const FLEET_LIMIT=4;
const HALF_W=1.09,HALF_L=2.36,HEADROOM=1.54,HALF_CLEAR=.035;
const finite=Number.isFinite,abs=Math.abs;
function asPose(world,at){
 if(!at||!finite(at.x)||!finite(at.z)||(at.yaw!=null&&!finite(at.yaw)))return null;
 const x=at.x,z=at.z,yaw=at.yaw??0,c=Math.cos(yaw),s=Math.sin(yaw);
 // Height is terrain, NOT the altitude of the observer. Check the four tyre
 // contact patches as well as the centre when the ground is not level.
 let y=world.height?.(x,z)??0;
 if(world.height)for(const ox of [-.80,.80])for(const oz of [-1.40,1.40])y=Math.max(y,world.height(x+ox*c+oz*s,z-ox*s+oz*c));
 if(!finite(y))return null;
 return {x,z,y:y+.002,yaw};
}
function allowedBounds(world){
 const b={x0:-Infinity,x1:Infinity,z0:-Infinity,z1:Infinity};
 for(const o of world.boxes||[])if(o.type==='perimeter'){
  if(o.w>o.d){if(o.z<0)b.z0=Math.max(b.z0,o.maxZ);else b.z1=Math.min(b.z1,o.minZ);}
  else if(o.x<0)b.x0=Math.max(b.x0,o.maxX);else b.x1=Math.min(b.x1,o.minX);
 }
 return b;
}
function boxHits(p,c,s,q,X,Z,hx,hz){
 const dx=q.x-p.x,dz=q.z-p.z,ac=abs(c),as=abs(s);
 return abs(dx)<=hx+X&&abs(dz)<=hz+Z&&
  abs(c*dx-s*dz)<=HALF_W+ac*hx+as*hz&&abs(s*dx+c*dz)<=HALF_L+as*hx+ac*hz;
}
function roundHits(p,c,s,q,r,base,top){
 if(top<p.y||base>p.y+HEADROOM)return false;const dx=q.x-p.x,dz=q.z-p.z;
 const u=Math.max(0,abs(c*dx-s*dz)-HALF_W),v=Math.max(0,abs(s*dx+c*dz)-HALF_L);
 return u*u+v*v<=r*r;
}
function overlapsVehicle(p,c,s,e){
 // Group extents in the candidate's own frame: door, bumper and wheel groups
 // use their actual (possibly detached) positions, not a forever-reserved bay.
 for(const g of e.car.contacts.groups){
  if(g.pane&&e.car.glass.panes[g.pane].open)continue;
  let u0=Infinity,u1=-Infinity,v0=Infinity,v1=-Infinity,y0=Infinity,y1=-Infinity;
  for(const a of g.points){const n=a.n,r=(n.tyreObstacleContact?n.tyreRadius:n.radius)+HALF_CLEAR;
   const dx=n.x-p.x,dz=n.z-p.z,u=c*dx-s*dz,v=s*dx+c*dz;
   u0=Math.min(u0,u-r);u1=Math.max(u1,u+r);v0=Math.min(v0,v-r);v1=Math.max(v1,v+r);
   y0=Math.min(y0,n.y-r);y1=Math.max(y1,n.y+r);
  }
  if(u0<=HALF_W&&u1>=-HALF_W&&v0<=HALF_L&&v1>=-HALF_L&&y0<=p.y+HEADROOM&&y1>=p.y-.04)return true;
 }
 return false;
}
function inUse(world,bounds,entries,p,ignoreId){
 const c=Math.cos(p.yaw),s=Math.sin(p.yaw),X=abs(c)*HALF_W+abs(s)*HALF_L,Z=abs(s)*HALF_W+abs(c)*HALF_L;
 if(p.x-X<bounds.x0||p.x+X>bounds.x1||p.z-Z<bounds.z0||p.z+Z>bounds.z1)return true;
 for(const q of world.boxes||[]){
  if(q.maxY<p.y||q.minY>p.y+HEADROOM)continue;
  if(boxHits(p,c,s,q,X,Z,q.w*.5+HALF_CLEAR,q.d*.5+HALF_CLEAR))return true;
 }
 const pole=world.pole;if(pole&&roundHits(p,c,s,pole,pole.r+HALF_CLEAR,0,pole.h))return true;
 for(const r of world.rigs||[])if(roundHits(p,c,s,r,r.r+HALF_CLEAR,r.y-r.r,r.y+r.r))return true;
 for(const e of entries)if(e.id!==ignoreId&&overlapsVehicle(p,c,s,e))return true;
 return false;
}
function sleepCandidate(e){
 const car=e.car,p=car.pose(),v=p.velocity,sim=car.sim;
 // Only a four-wheel-supported, upright, connected car can park. A dangling
 // door, loose wheel, open glass, slow leak or one airborne instant at zero
 // vertical speed must NEVER be mistaken for a stationary car.
 if(p.up.y<.995||v.x*v.x+v.z*v.z>.0016||abs(v.y)>.05||car.glass.serial)return 0;
 for(const w of car.gear.wheels){
  if(!w.grounded||w.detached||w.punctured||w.brokenCordCount||abs(w.omega)>.35||w.roadLoad<100||
     w.mechanical.hoseBroken||w.mechanical.shaftBroken||w.mechanical.tieBroken||w.members.some(q=>q.broken))return 0;
 }
 const m=car.gear.mechanical;if(m&&(m.coolantL<5.995||m.leakLps>1e-8||m.temperatureC>105))return 0;
 let yielded=0,fatigue=0,fretting=0;
 for(const b of sim.beams){if(b.broken||abs(b.plastic)>.24*b.original)return 0;if(b.yielded)yielded++;fatigue+=b.damage;}
 if(yielded>sim.beams.length*.09)return 0;
 for(const q of sim.folds){if(q.broken||abs(q.plastic)>.032)return 0;if(q.yielded)yielded++;}
 // A torn bay and a slowly yielding angular material spring are not a settled
 // shell, even if every axial beam happens to show the same rest length.
 const torsion=sim.bodyTorsion?.bars||[];
 for(const q of torsion){if(q.broken)return 0;if(abs(q.plastic)>1.5e-5)yielded++;}

 for(const q of sim.sockets){if(q.off)return 0;fretting+=q.fretting;}
 const kind=yielded?2:1,begin=e.quiet===0||kind!==e.quietKind;
 if(begin){e.quiet=0;e.quietKind=kind;e.fatigue=fatigue;e.fretting=fretting;}
 else if(abs(fatigue-e.fatigue)>1e-6||abs(fretting-e.fretting)>1e-4)return 0;
 if(kind===1){
  // The completely unbroken assembly has no free masses; rubber-mounted
  // exhaust oscillation and tyre elasticity must not prevent parking a
  // level car. Still reject fast material, actual chassis travel or roll.
  for(const n of sim.nodes)if(n.vx*n.vx+n.vy*n.vy+n.vz*n.vz>1)return 0;
  if(begin){e.qx=p.x;e.qy=p.y;e.qz=p.z;}
  if((p.x-e.qx)**2+(p.y-e.qy)**2+(p.z-e.qz)**2>.00025)return 0;
  return 1;
 }
 let j=0;const xyz=e.parkPositions??=new Float64Array(3*sim.nodes.length);
 for(const n of sim.nodes){
  const v2=n.vx*n.vx+n.vy*n.vy+n.vz*n.vz;
  if(v2>(n.part!=='exhaust'?.0225:1))return 0;
  if(begin){xyz[j]=n.x;xyz[j+1]=n.y;xyz[j+2]=n.z;}
  else if((n.x-xyz[j])**2+(n.y-xyz[j+1])**2+(n.z-xyz[j+2])**2>.000144)return 0;
  j+=3;
 }
 if(kind===2){ // Store each irreversible rest length; a balanced pair of
  // creeping hinges must not cancel in a whole-car damage total.
  const rests=e.parkRests??=new Float64Array(sim.beams.length+sim.folds.length+torsion.length);let i=0;
  for(const b of sim.beams){if(begin)rests[i]=b.rest;else if(abs(b.rest-rests[i])>.000015)return 0;i++;}
  for(const q of sim.folds){if(begin)rests[i]=q.rest;else if(abs(q.rest-rests[i])>.000015)return 0;i++;}
  // Angular rest values are in radians, not metres. 15 microradians imply
  // ~12 µm across a 0.8 m lever, comparable to the independent length gate.
  for(const q of torsion){if(begin)rests[i]=q.rest;else if(abs(q.rest-rests[i])>.000015)return 0;i++;}
 }
 return kind;
}
function movingRigNear(e,world,h){
 for(const r of world.rigs||[]){if(!r.omega)continue;
  const R=r.r+.12+h*(r.length||1)*abs(r.omega),b=e.bounds;
  if(r.x+R>=b.x0&&r.x-R<=b.x1&&r.y+R>=b.y0&&r.y-R<=b.y1&&r.z+R>=b.z0&&r.z-R<=b.z1)return true;
 }
 return false;
}
function wake(e){if(!e)return; e.sleeping=false;e.quiet=0;e.quietClock=0;}

export function createFleet({world=createWorld(),maxCars=FLEET_LIMIT,createEntry,disposeEntry,onActive,beforeStep,onReset}={}){
 const entries=[],limit=Math.max(1,Math.trunc(maxCars)||FLEET_LIMIT),bounds=allowedBounds(world),stats=trafficCounters(),tmp={},hit={};
 const awake=[],pairA=[],pairB=[];
 let active=null,nextId=1,reason='',carry=0,steps=0,nearPass=0;
 function lookup(id){return entries.find(e=>e.id===id)??null;}
 function placement(at,ignoreId=null){
  if(ignoreId===null&&entries.length>=limit)return {reason:'limit'};
  const p=asPose(world,at);if(!p)return {reason:'invalid'};
  if(inUse(world,bounds,entries,p,ignoreId))return {reason:'blocked'};
  return {p};
 }
 function canSpawn(at,ignoreId=null){return !!placement(at,ignoreId).p;}
 function select(id){
  const next=lookup(id);if(!next){reason='missing';return null;}
  reason='';wake(next);if(next===active)return next;
  const old=active;active=next;onActive?.(next,old);return next;
 }
 function cycle(direction=1){if(!entries.length)return null;
  const at=entries.indexOf(active),dir=direction<0?-1:1;
  return select(entries[(at+dir+entries.length)%entries.length].id);
 }
 function spawn(config,at,options={}){
  let r=placement(at);
  if(options.nearby&&r.reason==='blocked'){
   // Only requested outside observer mode. A camera spawn never silently
   // relocates a car, or places it on top of a wall/building/other vehicle.
   const c=Math.cos(at.yaw||0),s=Math.sin(at.yaw||0);
   for(const [u,v] of [[3,0],[-3,0],[0,5.25],[0,-5.25],[6,0],[-6,0],[3,5.25],[-3,5.25]]){
    r=placement({...at,x:at.x+u*c+v*s,z:at.z-u*s+v*c});if(r.p)break;
   }
  }
  if(!r.p){reason=r.reason;return null;}reason='';
  config=normalizeGarage(config);const car=createVehicle({...r.p,world,config,manageWorld:false});
  const e={id:nextId++,config,car,spawnAt:{...r.p},sleeping:false,quiet:0,quietClock:0,sleepGravity:car.sim.gravity,skin:null,bounds:{},nearStamp:-1};
  trafficBounds(car,0,e.bounds);entries.push(e);
  try{createEntry?.(e);}catch(err){entries.pop();disposeEntry?.(e);throw err;}
  if(options.activate!==false||!active)select(e.id);
  return e;
 }
 function remove(id=active?.id){
  const i=entries.findIndex(e=>e.id===id);if(i<0){reason='missing';return false;}
  const old=entries[i];entries.splice(i,1);awake.length=pairA.length=pairB.length=0;reason='';
  if(active===old){active=entries[Math.min(i,entries.length-1)]??null;wake(active);onActive?.(active,old);}
  disposeEntry?.(old);old.skin=null;return true;
 }
 function reset(id=active?.id,at){
  const e=lookup(id);if(!e){reason='missing';return false;}
  const r=placement(at??e.spawnAt,id);if(!r.p){reason=r.reason;return false;}
  e.car.reset(r.p);e.spawnAt={...r.p};wake(e);trafficBounds(e.car,0,e.bounds);reason='';onReset?.(e);return true;
 }
 function wakeAll(){for(const e of entries)wake(e);}
 function tick(n,input,drive){
  const dt=n*H;awake.length=pairA.length=pairB.length=0;
  if(active&&drive&&active.sleeping)wake(active);
  for(const e of entries){
   if(e.sleeping){const v=e.car.pose().velocity;
    if(e.sleepGravity!==e.car.sim.gravity||v.x*v.x+v.y*v.y+v.z*v.z>.025||movingRigNear(e,world,dt)||
       e.car.gear.mechanical.leakLps>1e-8||e.car.gear.mechanical.temperatureC>105)wake(e);
   }
   if(entries.length>1&&!e.sleeping)trafficBounds(e.car,dt,e.bounds);
  }
  for(let i=0;i<entries.length;i++)for(let j=i+1;j<entries.length;j++){
   const a=entries[i],b=entries[j];if(a.sleeping&&b.sleeping||!boxesOverlap(a.bounds,b.bounds))continue;
   if(a.sleeping)wake(a);if(b.sleeping)wake(b);pairA.push(a);pairB.push(b);
  }
  for(const e of entries){
   if(e.sleeping){e.car.lights.step(dt);e.car.gear.stepParked(dt);continue;}
   awake.push(e);beforeStep?.(e);
  }
  if(awake.length===1){const e=awake[0];e.car.step(dt,e===active&&drive?input:NEUTRAL,true);}
  else{
   for(const e of awake)e.car.prepareInput(e===active&&drive?input:NEUTRAL);
   for(let k=0;k<n;k++){
    world.advance?.(H);
    // Speculative impulses are short (two material steps); no car is a
    // kinematic obstacle while its counterpart integrates a whole frame.
    if(pairA.length&&(k%2===0)){nearPass++;const h=Math.min(n-k,2)*H;
     for(let j=0;j<pairA.length;j++){
      const a=pairA[j],b=pairB[j];
      if(a.nearStamp!==nearPass){a.skin??=createTrafficSkin(a.car);prepareTrafficSkin(a.skin,h);a.nearStamp=nearPass;}
      if(b.nearStamp!==nearPass){b.skin??=createTrafficSkin(b.car);prepareTrafficSkin(b.skin,h);b.nearStamp=nearPass;}
      solveTrafficPair(a.skin,b.skin,h,stats,tmp,hit);
     }
    }
    for(const e of awake)e.car.integrate(H,false);
   }
   for(const e of awake)e.car.finishTick();
  }
  steps+=n;
  for(const e of awake){
   if(drive&&e===active){e.quiet=e.quietClock=0;continue;}
   e.quietClock+=dt;if(e.quietClock+.000001<.10)continue;
   const dur=e.quietClock;e.quietClock=0;
   const kind=sleepCandidate(e);if(!kind){e.quiet=0;continue;}
   if((e.quiet+=dur)<(kind===2?2.8:.9))continue;
   e.sleeping=true;e.sleepGravity=e.car.sim.gravity;trafficBounds(e.car,0,e.bounds);
  }
 }
 function step(dt,input=NEUTRAL,drive=true){
  if(!finite(dt)||dt<=0)return;carry+=Math.min(.25,dt);
  let n=Math.floor((carry+1e-11)/H);carry=Math.max(0,carry-n*H);
  while(n>0){const count=Math.min(8,n);tick(count,input,!!drive);n-=count;}
 }
 function statsView(){return {...stats,steps,seconds:steps*H,cars:entries.length,sleeping:entries.filter(e=>e.sleeping).length};}
 return {entries,world,limit,canSpawn,spawn,select,cycle,reset,remove,wakeAll,step,stats:statsView,lookup,
  get active(){return active;},get reason(){return reason;}};
}
