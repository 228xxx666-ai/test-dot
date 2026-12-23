import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld,stationStart} from '../src/world.js';
import {createVehicle} from '../src/vehicle.js';
import {createPedals} from '../src/pedals.js';
import {createGlazingRigs} from '../src/glass-rig.js';
const h=1/120,whole={front:0,rear:0,FL:0,FR:0,RL:0,RR:0};
for(const throttle of [.70,1]){
 for(const [lane,label,id,finalStage] of [[0,'windshield','front',1],[1,'right-front side light','FR',3]]){
  test(`playable ${label} rig: powered ${Math.round(throttle*100)}% pedal, whole-car exit, only its own pane damaged`,()=>{
   const world=createWorld(),spawn={...stationStart(3,1,0,lane),y:.002},c=createVehicle({...spawn,world}),pedals=createPedals();
   for(let j=0;j<70;j++)c.step(h,{brake:.68});assert.equal(c.glass.serial,0);
   const b=world.rigs[lane];let contactSpeed=0,maxTheta=0,steps=0;
   // Production input -> D selection -> motor/tyres -> real station collider.
   // Observe through the FULL drive-through, not only the first event.
   while(c.pose().z>b.pz-8&&steps++<1200){const v=c.pose().velocity;
    c.step(h,pedals.update(h,{throttle},c.gear.forwardSpeed,c.gear.gear,Math.hypot(v.x,v.z)));
    if(b.hits&&!contactSpeed)contactSpeed=c.telemetry().kmh;maxTheta=Math.max(maxTheta,b.angle);
   }
   assert.ok(c.pose().z<=b.pz-8,'rear of moving vehicle cleared stationary rig');
   assert.ok(contactSpeed>8&&b.hits>0&&b.impulse>0,'closing contact must exchange momentum');
   assert.ok(b.retracted&&maxTheta>.7&&world.rigs[1-lane].hits===0,'right passive arm swung away');
   assert.deepEqual(c.glass.summary().stages,{...whole,[id]:finalStage});
   assert.ok(c.glass.events.every(e=>e.pane===id));assert.equal(c.glass.panes[id].open,lane===1);
   assert.equal(c.sim.stats().guardHits,0);
   c.reset(spawn);assert.equal(c.glass.serial,0);assert.deepEqual(c.glass.summary().stages,whole);
   assert.ok(world.rigs.every(a=>a.angle===0&&a.omega===0&&a.hits===0&&!a.retracted));
  });
 }
}
test(' over-centre heads stay cocked without collision, release on a physical impulse without any glass state, and re-arm',()=>{
 const r=createGlazingRigs();
 for(let i=0;i<2000;i++)r.advance(1/960);assert.ok(r.heads.every(b=>b.angle===0&&!b.retracted));
 // No vehicle or glass object exists in this rig-only test. A non-rendering
 // sphere makes the same impulse interface as a dynamic contact point.
 for(const b of r.heads){const c=r.contact(b.x,b.y,b.z+b.r+.010,.030);assert.ok(c&&c.invMassN>0&&c.normalSpeed===0);c.react(12);}
 for(let i=0;i<960;i++)r.advance(1/960);
 assert.ok(r.heads.every(b=>b.retracted&&b.angle>.70&&b.impulse===12));
 r.reset();assert.ok(r.heads.every(b=>Math.abs(b.x-b.px)<1e-8&&Math.abs(b.z-b.pz)<1e-8&&b.hits===0&&!b.retracted));
});
