// The same pedal adapter and fleet.step used by the game. No test-only contact, forced sleep,
// teleport, reverse-velocity injection, or forward speed injection in the push/release regression.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createFleet} from '../src/fleet.js';
import {createPedals} from '../src/pedals.js';
const dt=1/120;
const sumP=c=>c.sim.nodes.reduce((v,n)=>v+n.mass*n.vz,0);
const coreNodes=c=>c.sim.nodes.filter(n=>n.part==='chassis'&&n.rz>=-.68&&n.rz<=.96);
const maxZ=ns=>ns.reduce((x,n)=>Math.max(x,n.z),-Infinity);
const minZ=ns=>ns.reduce((x,n)=>Math.min(x,n.z),Infinity);
test('real pedals push a sleeping car then reverse clear; an unrelated parked car stays physically asleep',()=>{
 const f=createFleet(),a=f.spawn({drive:'awd'},{x:0,z:4.83}),b=f.spawn({drive:'rwd'},{x:0,z:-.05}),
  far=f.spawn({drive:'awd'},{x:-33,z:40});assert.ok(a&&b&&far);f.select(a.id);
 for(let i=0;i<285;i++)f.step(dt,{});assert.ok(b.sleeping&&far.sleeping);
 const p=createPedals(),before=sumP(b.car),still=far.car.sim.stepIndex,ca=coreNodes(a.car),cb=coreNodes(b.car);
 let j=0,last=-1,first=-1,consecutive=0,longest=0,minGap=Infinity,minP=Infinity,wake=-1;
 for(let i=0;i<500;i++){
  const v=a.car.pose().velocity;
  f.step(dt,p.update(dt,i<240?{throttle:.22}:{brake:1},a.car.gear.forwardSpeed,a.car.gear.gear,Math.hypot(v.x,v.z)));
  const now=f.stats().impulses;if(now>j){if(first<0)first=i;last=i;consecutive++;longest=Math.max(longest,consecutive);}else consecutive=0;j=now;
  if(!b.sleeping&&wake===-1)wake=i;minGap=Math.min(minGap,minZ(ca)-maxZ(cb));minP=Math.min(minP,sumP(b.car));
  assert.ok(far.sleeping);assert.equal(far.car.sim.stepIndex,still);
 }
 assert.ok(first>80&&wake>60&&wake<=first,`delayed, physical wake: wake=${wake}, first impulse=${first}`);
 assert.ok(longest>=45,`substantial continuous pressure: ${longest} ticks`);
 assert.ok(minP<before-90,'target gains real forward linear momentum');
 assert.ok(minGap>.8,'central material cages never cross');
 assert.equal(a.car.gear.gear,-1);assert.ok(500-last>80,'not glued: plenty of reverse travel without a peer impulse');
 assert.ok(a.car.pose().z-b.car.pose().z>7,'visible spatial separation, not merely a missing solver report');
 assert.equal(a.car.sim.stats().guardHits+b.car.sim.stats().guardHits,0);
});
test('high closing speed deforms both cars without a central material-cage crossing or a nonfinite recovery',()=>{
 const f=createFleet(),a=f.spawn({drive:'awd'},{x:-32.1,z:21}),b=f.spawn({drive:'rwd'},{x:-32,z:12,yaw:Math.PI});
 f.select(a.id);for(let i=0;i<120;i++)f.step(dt,{});const ca=coreNodes(a.car),cb=coreNodes(b.car);
 a.car.sim.setVelocity(0,0,-12);b.car.sim.setVelocity(0,0,10);
 let minGap=Infinity,p0=sumP(b.car),minP=p0;
 for(let i=0;i<120;i++){f.step(dt,{});minGap=Math.min(minGap,minZ(ca)-maxZ(cb));minP=Math.min(minP,sumP(b.car));}
 assert.ok(f.stats().normalImpulseNs>2000&&p0-minP>2500);assert.ok(minGap>.4,`core material cage gap: ${minGap}`);
 for(const e of [a,b]){const s=e.car.sim.stats();assert.ok(s.plasticMetres>.1);assert.equal(s.guardHits,0);
    for(const n of e.car.sim.nodes)assert.ok(Number.isFinite(n.x+n.y+n.z+n.vx+n.vy+n.vz));}
});
