import test from 'node:test';
import assert from 'node:assert/strict';
import {createPedals,pedalSpec} from '../src/pedals.js';
import {createVehicle} from '../src/vehicle.js';

const h=1/120;
const raw=(a,b,extra)=>({throttle:a,brake:b,...extra});
const flat={height:()=>0,grip:()=>1};
const noInput=raw(0,0);
function model(){
  const v=createVehicle({world:flat,x:0,z:0}),p=createPedals();
  function run(seconds,input){
    const changes=[],startV=v.gear.forwardSpeed,startZ=v.pose().z;
    let stopTime=null,stopDist=null;
    for(let i=0;i<Math.round(seconds/h);i++){
      const vel=v.pose().velocity,vf=v.gear.forwardSpeed,before=v.gear.gear<0?-1:1;
      const speed=Math.hypot(vel.x,vel.z);
      const c=p.update(h,input,vf,v.gear.gear,speed);
      if(Math.abs(startV)>.5&&stopTime===null&&speed<pedalSpec.stopEnter){stopTime=i*h;stopDist=Math.abs(v.pose().z-startZ);}
      if(c.throttle>0&&input.throttle===0)assert.equal(c.reverse,true,'second pedal only powers R');
      if(c.throttle>0&&input.brake===0)assert.equal(c.reverse,false,'first pedal only powers D');
      v.step(h,c);
      const after=v.gear.gear<0?-1:1;
      if(before!==after)changes.push({from:before,to:after,vf,speed,t:i*h});
    }
    return {startV,startZ,endV:v.gear.forwardSpeed,endZ:v.pose().z,changes,stopTime,stopDist};
  }
  return {v,p,run};
}

test('analogue gas/steer/handbrake are preserved; single opposed pedal is a service brake at speed',()=>{
  const p=createPedals();
  let c=p.update(h,raw(.47,0,{steer:-.58,handbrake:.31}),4.4,2);
  assert.deepEqual(c,{throttle:.47,brake:0,steer:-.58,handbrake:.31,reverse:false});assert.equal(p.mode,'drive');
  for(let i=0;i<100;i++){c=p.update(h,raw(0,.66),6.1,2);assert.equal(c.brake,.66);assert.equal(c.throttle,0);assert.equal(c.reverse,false);}
  p.reset();for(let i=0;i<100;i++){c=p.update(h,raw(.52,0),-4.9,-1);assert.equal(c.brake,.52);assert.equal(c.throttle,0);assert.equal(c.reverse,true);}
});

test('hold through a stop, never require a second tap; do not shift on a brief brake tap or during a skid',()=>{
  const p=createPedals();let c;
  const tick=(n,active,speed,gear,groundSpeed)=>{for(let i=0;i<n;i++)c=p.update(h,active,speed,gear,groundSpeed);return c;};
  tick(16,raw(0,1),.03,1);assert.equal(c.reverse,false);tick(1,noInput,0,1);
  tick(21,raw(0,1),.075,1);assert.equal(c.reverse,false,'release reset stationary dwell');
  tick(1,raw(0,1),.07,1,1.3);tick(24,raw(0,1),.03,1,.04);
  assert.equal(c.reverse,false,'lateral slide reset dwell');tick(14,raw(0,1),.22,1,.22);
  assert.equal(c.reverse,false,'engagement waits until display reads zero');
  tick(1,raw(0,.68),.039,1,.041);assert.equal(c.reverse,true);assert.equal(c.throttle,.68);assert.equal(c.brake,0);
  tick(4,raw(0,.68),-.26,-1);assert.equal(c.reverse,true);assert.equal(c.throttle,.68);
  tick(1,noInput,-.11,-1);assert.equal(c.reverse,true);assert.equal(c.throttle,0);assert.equal(c.brake,0);
});

test('conflicting pedals override torque without direction changes in either gear; suspension bounce cannot change gear',()=>{
  for(const g of [1,-1]){
    const p=createPedals();for(let i=0;i<190;i++){
      const c=p.update(h,raw(.79,.34,{handbrake:.15}),i<60?g*2.7:Math.cos(i)*.08,g);
      assert.equal(c.throttle,0);assert.equal(c.reverse,g<0);assert.equal(c.brake,g<0?.79:.34);
      assert.equal(c.handbrake,.15);
    }
    assert.equal(p.update(h,noInput,0,g).throttle,0);
    for(let i=0;i<90;i++)assert.equal(p.update(h,noInput,Math.sin(i)*.18,g).reverse,g<0);
  }
  // An absurd resume interval does not complete the entire dwell in one update.
  const p=createPedals();assert.equal(p.update(39,raw(0,1),0,1).reverse,false);
  assert.equal(p.update(h,raw(0,1),NaN,1).reverse,false);
});

test('full physical cycle: accelerate in D, hold second pedal through braking and R, hold gas back through D',()=>{
  const {v,run}=model();run(1.7,noInput);const a=run(7,raw(1,0));
  assert.ok(a.endV>11&&a.changes.length===0);assert.ok(v.gear.gear>=2);
  const b=run(6.7,raw(0,1));assert.ok(b.endV< -7);
  assert.equal(b.changes.length,1);assert.equal(b.changes[0].to,-1);
  assert.ok(b.changes[0].speed<=pedalSpec.engageMax+.002);
  assert.ok(b.stopTime>1.0&&b.stopTime<3.1);assert.ok(b.stopDist>6&&b.stopDist<22);
  const c=run(7.7,raw(1,0));assert.ok(c.endV>8);
  assert.equal(c.changes.length,1);assert.equal(c.changes[0].to,1);
  assert.ok(c.changes[0].speed<=pedalSpec.engageMax+.002);
  assert.equal(v.sim.stats().guardHits,0);assert.equal(v.sim.stats().broken,0);
});

test('parking at partial pedal: one shift each direction; holding both, then releasing, leaves the car at rest',()=>{
  const {v,run}=model();run(1,noInput);
  const a=run(1.7,raw(.26,0));assert.ok(a.endV>.20&&a.endV<1.3);
  const b=run(2.4,raw(0,.36));assert.ok(b.endV<-.4);assert.deepEqual(b.changes.map(c=>c.to),[-1]);
  const c=run(2.7,raw(.33,0));assert.ok(c.endV>.35);assert.deepEqual(c.changes.map(c=>c.to),[1]);
  for(const s of [...b.changes,...c.changes])assert.ok(s.speed<=pedalSpec.engageMax+.002);
  const d=run(2.8,raw(.6,.45));assert.equal(d.changes.length,0);assert.ok(Math.abs(d.endV)<.13);
  const e=run(2,noInput);assert.equal(e.changes.length,0);assert.ok(Math.abs(e.endV)<.10&&Math.abs(e.endZ-e.startZ)<.13);
  assert.equal(v.sim.stats().guardHits,0);assert.equal(v.sim.stats().broken,0);
});
