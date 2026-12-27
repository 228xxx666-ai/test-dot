import test from 'node:test';import assert from 'node:assert/strict';
import {level} from './r10-level.mjs';import {inspectSuspension} from './r10-suspension.mjs';import {inspectStructure} from './r9-structure-bench.mjs';
test('the 1350 kg assembled structure carries ±1200 Nm with roughly 50% more stiffness than the R9 sedan, returns freely after unloading',async()=>{
 const q=await inspectStructure(),r9=[5235,5239];assert.ok(Math.abs(q.rippleLane.inventoryKg-1350)<.1);
 q.rollCouples.forEach((v,i)=>{const ratio=v.stiffnessNmDeg/r9[i];assert.ok(ratio>1.45&&ratio<1.56,ratio);assert.ok(Math.abs(v.releasedTwistDeg)<.003,'finite free recovery');assert.equal(v.guard+v.yielded+v.broken,0)});
});
test('flat parking, acceleration, coast and braking do not cause hidden permanent set, broken mounts or spurious panel damage',async()=>{
 const r=await level();for(const [phase,x] of Object.entries(r)){assert.equal(x.plastMm,0,phase);assert.equal(x.broken+x.torn+x.guards,0,phase);}
 const a=r['5s'],b=r['12s'];assert.ok(Math.abs(b.bowMm[5])<4.4,'unloaded elastic bow at mid-floor');
 assert.ok(Math.abs(b.bowMm[5]-a.bowMm[5])<.12,'static sag is creeping under steady load');assert.ok(r.fullGas.speedKmh>25);
});
test('floor and wheels remain elastic on the ordinary rippled suspension lane; each wheel is free to move, without numerical guards or failed tyres',async()=>{
 for(const [gas,peak,avg,speed] of [[.35,125,43,20],[.60,96,36,32],[1,85,33,45]]){
  const q=await inspectSuspension(undefined,gas);assert.ok(q.n>200&&q.exitKmh>speed&&q.travelMm.max<peak&&q.travelMm.mean<avg,JSON.stringify(q));
  assert.ok(q.wheelTravelMm.every(x=>x>25)&&q.toeDeg.max<1,'tyres should track their own towers, not be locked');
  assert.equal(q.guard+q.broken+q.tyresLost,0);
 }
});

test('at the ordinary first Drive spawn the untouched sedan has a settled floor and no accumulating structural damage',async()=>{
 const r=await level(undefined,{x:0,z:53,y:.002});
 for(const t of ['1s','5s','12s']){const q=r[t];assert.equal(q.guards+q.broken+q.plast+q.torn,0);assert.equal(q.plastMm,0);assert.ok(Math.abs(q.bowMm[5])<4.6&&q.speedKmh<.12);}
});
