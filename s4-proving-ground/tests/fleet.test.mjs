import test from 'node:test';
import assert from 'node:assert/strict';
import {createFleet,FLEET_LIMIT} from '../src/fleet.js';
import {createVehicle} from '../src/vehicle.js';
import {createWorld} from '../src/world.js';
import {createTrafficSkin,prepareTrafficSkin,solveTrafficPair,trafficCounters} from '../src/fleet-contacts.js';

const dt=1/120,H=1/960;
const pose=(x,z,yaw=0)=>({x,z,yaw});
const run=(f,n,i={},drive=true)=>{for(let k=0;k<n;k++)f.step(dt,i,drive);};
function near(a,b,tol=1e-8){assert.ok(Math.abs(a-b)<=tol,`${a} vs ${b} (±${tol})`);}
function sumP(car){const v=[0,0,0];for(const n of car.sim.nodes){v[0]+=n.mass*n.vx;v[1]+=n.mass*n.vy;v[2]+=n.mass*n.vz;}return v;}

test('observer drop uses its exact horizontal location + yaw, rejects occupied areas, perimeter, pole, buildings and rig; follows real terrain',()=>{
 const world=createWorld(),f=createFleet({world}),at={...pose(-38,61,.8),y:84};
 const a=f.spawn({drive:'rwd',color:'moss'},at);assert.ok(a);near(a.spawnAt.x,at.x);near(a.spawnAt.z,at.z);
 near(a.car.pose().y,.002);near(a.car.pose().forward.x,-Math.sin(.8));near(a.car.pose().forward.z,-Math.cos(.8));
 assert.equal(f.canSpawn(at),false);assert.equal(f.spawn({},at),null);assert.equal(f.reason,'blocked');
 assert.equal(f.canSpawn(at,a.id),true);assert.equal(f.reason,'blocked','preview must not change reason or state');
 const origins=[pose(0,-3.5),pose(75,4),pose(-19,-74),pose(44.37,37),pose(109,86),pose(118,86),pose(0,110)];
 for(const origin of origins)assert.equal(f.canSpawn(origin),false,JSON.stringify(origin));assert.ok(!f.canSpawn({x:NaN,z:1}));
 const hill=f.spawn({drive:'awd'},pose(30,-23));assert.ok(hill);assert.ok(hill.spawnAt.y>1.1);near(hill.car.pose().x,30);near(hill.car.pose().z,-23);
 const next=f.spawn({},at,{nearby:true});assert.ok(next);assert.ok(Math.hypot(next.spawnAt.x-at.x,next.spawnAt.z-at.z)>=2.9);
 const four=f.spawn({},pose(26,69));assert.ok(four);assert.equal(f.entries.length,FLEET_LIMIT);
 assert.equal(f.spawn({},pose(13,6)),null);assert.equal(f.reason,'limit');assert.ok(f.canSpawn(hill.spawnAt,hill.id));
});
test('switch/remove/repair address stable IDs; nonselected configuration, impulses, damage, clocks and light state are not reset',()=>{
 const events=[],w=createWorld();let propResets=0;const actual=w.resetProps;w.resetProps=()=>{propResets++;actual();};
 const f=createFleet({world:w,createEntry:e=>events.push(['create',e.id]),disposeEntry:e=>events.push(['dispose',e.id]),onActive:(e,o)=>events.push(['select',e?.id,o?.id]),onReset:e=>events.push(['repair',e.id])});
 const a=f.spawn({drive:'fwd',engine:'touring',color:'lagoon'},pose(-34,65));
 const b=f.spawn({drive:'rwd',engine:'sport',color:'vermilion'},pose(-29,65));
 const c=f.spawn({drive:'awd',engine:'turbo',tyres:'drift',color:'pearl'},pose(-24,65),{activate:false});
 assert.ok(a&&b&&c&&a.car!==b.car);assert.equal(f.active,b);assert.equal(c.car.gear.config.tyres,'drift');assert.equal(b.car.gear.config.drive,'rwd');
 run(f,4,{throttle:.4});b.car.sim.breakBeam(0);b.car.lights.setMode('high');const t=b.car.clock,z=b.car.pose().z,ori=b.car.sim.nodes[0];
 assert.equal(f.cycle(),c);assert.equal(f.select(a.id),a);assert.equal(b.car.sim.nodes[0],ori);assert.ok(b.car.sim.beams[0].broken);
 assert.equal(b.car.clock,t);near(b.car.pose().z,z);assert.equal(b.car.lights.state.mode,'high');
 assert.equal(f.reset(b.id,a.spawnAt),false);assert.equal(f.reason,'blocked');assert.equal(b.car.clock,t);assert.equal(b.car.sim.beams[0].broken,true);
 c.car.sim.breakBeam(0);assert.ok(f.reset(b.id,pose(-28,58,.28)));assert.equal(b.car.sim.beams[0].broken,false);assert.equal(c.car.sim.beams[0].broken,true);assert.equal(b.config.engine,'sport');
 assert.equal(propResets,0);assert.equal(f.remove(c.id),true);assert.equal(f.active,a);assert.equal(f.remove(a.id),true);assert.equal(f.active,b);assert.equal(f.remove(b.id),true);assert.equal(f.active,null);assert.equal(f.entries.length,0);
 assert.equal(f.remove(b.id),false);assert.equal(f.select(99),null);assert.ok(f.spawn({},pose(8,50)).id>c.id);
 assert.deepEqual(events.filter(x=>x[0]==='dispose').map(x=>x[1]),[c.id,a.id,b.id]);
 const stranded=events.findIndex(x=>x[0]==='select'&&x[1]===undefined);assert.ok(stranded>=0&&events[stranded+1][0]==='dispose');
 const solo=createVehicle({world:w});solo.reset({});assert.equal(propResets,1,'legacy standalone reset still includes world props');
});
test('one shared environment microstep per 1/960 s with zero, one or several live cars; car-only reset cannot rewind a moving test rig',()=>{
 const w=createWorld(),reference=createWorld();let count=0;const adv=w.advance;w.advance=h=>{near(h,H);count++;adv(h);};
 const f=createFleet({world:w});w.rigs[0].omega=reference.rigs[0].omega=.2;
 run(f,6);const a=f.spawn({},pose(-34,65));run(f,8);const b=f.spawn({},pose(-20,60));run(f,7);assert.equal(f.stats().steps,168);
 const angle=w.rigs[0].angle;assert.ok(angle>0);f.reset(a.id);assert.equal(w.rigs[0].angle,angle);
 f.remove(b.id);run(f,4);f.remove(a.id);run(f,5);assert.equal(count,30*8);
 for(let i=0;i<count;i++)reference.advance(H);near(w.rigs[0].angle,reference.rigs[0].angle,1e-13);
});
test('single-car integration is identical to standalone, including a real barrier crash, glass transitions and each point and member',()=>{
 const f=createFleet(),a=f.spawn({drive:'rwd',engine:'turbo'},pose(0,5.5,.04)),s=createVehicle({world:createWorld(),...a.spawnAt,config:a.config});
 for(let k=0;k<200;k++){if(k===75){a.car.sim.setVelocity(.2,0,-15);s.sim.setVelocity(.2,0,-15);}
  const ctl=k<75?{brake:.68}:{steer:.13};f.step(dt,ctl);s.step(dt,ctl);}
 const lhs=a.car,rhs=s;assert.equal(lhs.clock,rhs.clock);assert.equal(lhs.sim.lastImpact.serial,rhs.sim.lastImpact.serial);assert.ok(lhs.sim.stats().yielded>0);
 for(let i=0;i<lhs.sim.nodes.length;i++){const u=lhs.sim.nodes[i],v=rhs.sim.nodes[i];for(const k of ['x','y','z','vx','vy','vz'])assert.equal(u[k],v[k]);}
 for(let i=0;i<lhs.sim.beams.length;i++){assert.equal(lhs.sim.beams[i].broken,rhs.sim.beams[i].broken);assert.equal(lhs.sim.beams[i].rest,rhs.sim.beams[i].rest);}
 assert.deepEqual(lhs.glass.summary(),rhs.glass.summary());assert.deepEqual(lhs.sim.lastImpact,rhs.sim.lastImpact);
});
test('park after sustained four-wheel rest; hazard clock still runs. Moving/airborne unselected car keeps velocity, suspension, gravity and damage; spectator leaves pedals neutral',()=>{
 const f=createFleet(),a=f.spawn({drive:'fwd'},pose(-35,58)),b=f.spawn({drive:'rwd'},pose(-22,58));
 a.car.lights.hazards();run(f,300,{});assert.ok(a.sleeping);const t=a.car.clock,phase=a.car.lights.state.phase;
 run(f,42);assert.equal(a.car.clock,t);assert.notEqual(a.car.lights.state.phase,phase);
 f.select(a.id);assert.equal(a.sleeping,false);a.car.sim.setVelocity(0,0,-8);f.select(b.id);const start=a.car.pose().z;run(f,24,{throttle:1},false);
 assert.ok(a.car.pose().z<start-.8);assert.ok(!a.sleeping);assert.equal(a.car.controls.throttle,0);assert.equal(b.car.controls.throttle,0);
 a.car.sim.breakBeam(0);for(const n of a.car.sim.nodes)n.y+=4;a.car.sim.setVelocity(0,1.2,0);const y=a.car.pose().y;
 run(f,80,{},false);assert.ok(!a.sleeping);assert.ok(a.car.pose().y<y-.45);assert.ok(a.car.sim.beams[0].broken);
 f.select(a.id);assert.ok(a.car.sim.beams[0].broken);assert.equal(a.config.drive,'fwd');assert.equal(b.config.drive,'rwd');
});
test('inter-car impulses are local and conserve all three components of combined momentum, including a grazing offset strike',()=>{
 const a=createVehicle({x:-.3,z:4.52,y:.002}),b=createVehicle({x:0,z:0,y:.002});
 a.sim.setVelocity(1,0,-9);const initialA=sumP(a),initialB=sumP(b);const s=createTrafficSkin(a),t=createTrafficSkin(b),stats=trafficCounters();prepareTrafficSkin(s,2*H);prepareTrafficSkin(t,2*H);solveTrafficPair(s,t,2*H,stats);
 assert.ok(stats.impulses>0);assert.ok(stats.normalImpulseNs>1);const afterA=sumP(a),afterB=sumP(b);
 for(let i=0;i<3;i++)near(initialA[i]+initialB[i],afterA[i]+afterB[i],1e-8);
 assert.ok(afterA[2]>initialA[2]&&afterB[2]<initialB[2]);assert.ok(stats.contactLossJ>0);
 const moved=b.sim.nodes.filter(n=>n.vx||n.vy||n.vz);assert.ok(moved.length>0&&moved.length<b.sim.nodes.length/4);assert.ok(moved.every(n=>n.rz>1.9),'reaction belongs to contacted rear material, not whole vehicle');
});
test('a moving sedan wakes and dents a parked sedan; no tunnelling through the other vehicle and no numerical guards',()=>{
 const f=createFleet(),a=f.spawn({drive:'awd'},pose(-32,20)),b=f.spawn({drive:'rwd'},pose(-32,12));f.select(a.id);run(f,285);assert.ok(b.sleeping);
 const z=b.car.pose().z;a.car.sim.setVelocity(0,0,-12);run(f,25);assert.ok(b.sleeping,'do not wake an idling car globally when another starts driving');
 run(f,90);assert.ok(!b.sleeping&&f.stats().normalImpulseNs>1500);assert.ok(b.car.pose().z<z-.65);assert.ok(a.car.pose().z>b.car.pose().z+2);
 assert.ok(a.car.sim.stats().yielded>0&&b.car.sim.stats().yielded>0);assert.equal(a.car.sim.stats().guardHits+b.car.sim.stats().guardHits,0);
 assert.ok(a.car.sim.lastImpact.serial>0&&b.car.sim.lastImpact.serial>0);
});
test('a genuinely dented but connected parked car sleeps only after all material and plasticity settle; heat still changes, changed gravity wakes it without repairing it',()=>{
 const f=createFleet(),a=f.spawn({},pose(0,-.18));run(f,110);a.car.sim.setVelocity(0,0,-2.4);run(f,50);run(f,730,{brake:1});
 const prior=a.car.sim.stats();assert.ok(prior.yielded>0);assert.equal(prior.broken,0);assert.equal(a.car.gear.mechanical.leakLps,0);
 const b=f.spawn({},pose(-36,44));assert.equal(f.active,b);run(f,200);assert.ok(!a.sleeping,'lightly creased geometry needs a full 2.8 s stable window');
 for(let i=0;i<1800&&!a.sleeping;i++)f.step(dt,{});assert.ok(a.sleeping);const t=a.car.clock,temp=a.car.gear.mechanical.temperatureC;
 run(f,90);assert.equal(a.car.clock,t);assert.notEqual(a.car.gear.mechanical.temperatureC,temp);
 a.car.sim.gravity*=.75;f.step(dt,{});assert.ok(!a.sleeping);assert.ok(a.car.clock>t);assert.equal(a.car.sim.stats().yielded,prior.yielded);
});
test('the same fleet directs throttle only to the selected build and its actual FWD/RWD/AWD axle split survives switching',()=>{
 const f=createFleet(),drives=['fwd','rwd','awd'],es=drives.map((drive,i)=>f.spawn({drive,engine:'sport'},pose(-40+i*7,72)));
 run(f,90,{},false);
 for(let k=0;k<es.length;k++){
  const e=es[k];f.select(e.id);const start=e.car.pose().z,J=[0,0,0,0];
  for(let t=0;t<80;t++){f.step(dt,{throttle:1});
   for(let j=0;j<4;j++)J[j]+=e.car.gear.wheels[j].axleTorque*dt;
   for(const other of es)if(other!==e)assert.equal(other.car.controls.throttle,0);}
  const total=J.reduce((s,j)=>s+j,0);assert.ok(total>50);near((J[0]+J[1])/total,[1,0,.45][k],1e-8);
  assert.ok(e.car.pose().z<start-.15);assert.equal(e.car.gear.config.drive,drives[k]);
 }
});
