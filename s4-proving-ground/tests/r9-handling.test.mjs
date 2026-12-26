import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createVehicle} from '../src/vehicle.js';
import {inspectCorner} from './r9-handling.mjs';

// A virtual-work check on the whole suspension, not just the two primary
// pins. Perturb the actual material mount as well as a loaded unsprung hub.
test('all suspension pins conserve internal force and angular momentum about a deformed mount',()=>{
 const car=createVehicle({x:4,y:3,z:-8,yaw:.58}),s=car.sim,g=car.gear;
 const w=g.wheels[0],h=w.center,n=s.nodes[w.lower],t=s.nodes[w.fore];
 n.x-=.012;n.z+=.017;t.y+=.013;
 h.x+=.025;h.y-=.031;h.z+=.012;h.vx=1.3;h.vy=-.28;h.vz=.61;
 w.hardware.updateFrame();const base=s.nodes.map(n=>[n.fx,n.fy,n.fz]);w.hardware.suspension(1/960);
 const force=[0,0,0],moment=[0,0,0];let magnitude=0;
 for(const a of s.nodes){const prev=base[a.id],x=a.x-h.x,y=a.y-h.y,z=a.z-h.z,
   fx=a.fx-prev[0],fy=a.fy-prev[1],fz=a.fz-prev[2];
  force[0]+=fx;force[1]+=fy;force[2]+=fz;
  moment[0]+=y*fz-z*fy;moment[1]+=z*fx-x*fz;moment[2]+=x*fy-y*fx;magnitude+=Math.hypot(fx,fy,fz);}
 assert.ok(magnitude>8000,'test must actually load the material pins');
 assert.ok(Math.hypot(...force)<1e-8,`phantom force N: ${force}`);
 assert.ok(Math.hypot(...moment)<1e-8,`phantom moment N m: ${moment}`);
});

test('55 km/h: real pedal and rack turn the car either way on four loaded tyres without tripping on flat dry asphalt',async()=>{
 for(const [id,sign] of [['ordinary',1],['mirror',-1]]){
  const a=await inspectCorner(undefined,id);assert.ok(a.entryKmh>=55&&a.entryKmh<56);
  assert.ok(a.peakRackDeg>6&&sign*a.yawDeg>35&&a.peakLateralTyreG>.65,'still steers and grips');
  assert.ok(a.maxRollDeg>1&&a.maxRollDeg<12,`body roll ${a.maxRollDeg}`);
  assert.equal(a.minSupport,4);assert.ok(Math.min(...a.loadsMinN)>200);assert.equal(a.longestSideLightS,0);
  assert.ok(a.capUsage<=1.00001);assert.equal(a.guard,0);assert.equal(a.tyresLost,0);assert.equal(a.brokenBeams,0);
 }
});

test('a 65 km/h steering reversal on flat ground is not a trip; an actual one-sided ramp can still roll the same car',async()=>{
 const road=await inspectCorner(undefined,'reverse65');assert.ok(road.entryKmh>=65&&road.peakRackDeg>9);
 assert.ok(road.maxRollDeg<18&&road.minSupport>=3&&road.peakLateralTyreG>.56);assert.equal(road.rolled,false);
 assert.equal(road.tyresLost,0);assert.equal(road.brokenBeams,0);assert.equal(road.guard,0);
 const ramp=await inspectCorner(undefined,'tripHigh');assert.equal(ramp.rolled,true);assert.ok(ramp.maxRollDeg>110&&ramp.minSupport<2);
 assert.equal(ramp.peakRackDeg,0);assert.ok(ramp.longestSideLightS>.20);assert.equal(ramp.guard,0);
});

test('a real cut through a pin receiver removes its load path without damaging the distant axle',()=>{
 const car=createVehicle({y:4}),s=car.sim,fl=car.gear.wheels[0];car.step(1/120,{});
 const member=fl.members[0],receiver=member.inner.id;let cut=0;
 for(let i=0;i<s.beams.length;i++){const b=s.beams[i];if(b.a===receiver||b.b===receiver){s.breakBeam(i);cut++;}}
 assert.ok(cut>1);car.step(1/120,{});
 assert.notEqual(s.materialIslandByNode[member.anchor],s.materialIslandByNode[receiver]);
 assert.ok(member.broken);assert.equal(member.force,0);assert.equal(member.reason,'crossmember separated');
 assert.ok(car.gear.wheels.slice(2).every(w=>w.members.every(m=>!m.broken)));
});
