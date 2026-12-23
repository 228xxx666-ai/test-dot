import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createVehicle} from '../src/vehicle.js';
import {resolvePartContact} from '../src/part-contacts.js';
import {roofDrop,airborne,course} from './part-contact-rig.mjs';
const near=(x,y,e=1e-8)=>Math.abs(x-y)<e;
const mass=(m,x,y,z,vx,vy,vz)=>({x,y,z,vx,vy,vz,mass:m,invMass:1/m});
test('contact shares an opposing impulse across the three actual panel masses; no hidden chassis reaction',()=>{
 const p=mass(3,.25,.01,.5,2,-5,0),a=mass(8,0,0,0,0,0,0),b=mass(1,1,0,0,0,0,0),c=mass(4,0,0,1,0,0,0),ns=[p,a,b,c],mom=k=>ns.reduce((s,n)=>s+n.mass*n[k],0),
  e=()=>ns.reduce((s,n)=>s+.5*n.mass*(n.vx*n.vx+n.vy*n.vy+n.vz*n.vz),0),E=e(),h={wa:.25,wb:.25,wc:.5,nx:0,ny:1,nz:0,depth:.001};
 const j=resolvePartContact(p,a,b,c,h,1/240);
 assert.ok(j>0);assert.ok(near(mom('vx'),6)&&near(mom('vy'),-15)&&near(mom('vz'),0));assert.ok(e()<E);
 assert.ok(near(a.mass*a.vy,-.25*j)&&near(b.mass*b.vy,-.25*j)&&near(c.mass*c.vy,-.5*j));
 assert.ok(p.vy> -5&&p.vx<2);assert.equal(resolvePartContact(p,a,b,c,h,1/240),0);
});
test('a loose physical hood lands on its own car’s roof, while the control falls through; reset clears the contact history',()=>{
 const on=roofDrop(true),off=roofDrop(false);assert.ok(on.height>1.2&&off.height<.16&&on.height-off.height>1);
 assert.ok(on.pairs['chassis/hood']>30&&on.looseImpulses>0);assert.equal(on.guards,0);assert.equal(off.guards,0);
 const car=createVehicle();for(let i=0;i<180;i++)car.step(1/120,{brake:.6});
 assert.equal(car.contacts.stats().impulses,0,'intended assembly clearances do not generate fake damage');
 car.reset({x:25,y:10,z:-19,yaw:2.1});assert.equal(car.contacts.stats().updates,0);assert.deepEqual(car.contacts.stats().pairs,{});
 car.step(1/120);assert.equal(car.contacts.stats().impulses,0);assert.equal(car.sim.stats().guardHits,0);
});
test('one free body panel actually hits another in mid-air and transfers momentum to it',()=>{
 const on=airborne(9,true),off=airborne(9,false);
 assert.ok(on.pairs['hood/lampFL']>5&&on.looseImpulses>0);assert.equal(on.attachedImpulses,0);
 assert.ok(on.lampVy>off.lampVy+3);assert.ok(on.hoodVy<off.hoodVy-.4);
 assert.ok(on.separation>off.separation+.4);assert.equal(on.guards,0);
});
test('game-start sedan drives into its own barrier and exchanges impulses both before and after tear-off',()=>{
 const r=course();assert.ok(r.frontCrushCm>15);assert.equal(r.guards,0);
 assert.ok(r.attachedImpulses>0&&r.looseImpulses>0);assert.ok(r.triangles>=120);
 assert.ok(Object.entries(r.pairs).filter(([k,j])=>j>2&&!k.includes('chassis')&&!k.includes('tyre')&&!k.includes('glass')).length>=2);
});
test('closed side glass stops a loose part, while the same open aperture does not act like an invisible wall',()=>{
 function shot(open){const world={height:()=>-300,normal:()=>({x:0,y:1,z:0}),contact:()=>null},car=createVehicle({world,y:10,z:0});
  for(const name of ['doorFL','lampFL','mirrorL'])for(const m of car.sim.parts[name].mounts)car.sim.breakBeam(m);
  const nodes=name=>car.sim.parts[name].nodes.map(i=>car.sim.nodes[i]),door=nodes('doorFL'),lamp=nodes('lampFL'),avg=(g,k)=>g.reduce((s,n)=>s+n[k]/g.length,0);
  for(const n of door)n.x+=5;const opening=[2,3,4,5].map(i=>door[i]);
  const dx=avg(opening,'x')-avg(lamp,'x')-.45,dy=avg(opening,'y')-avg(lamp,'y'),dz=avg(opening,'z')-avg(lamp,'z');
  for(const n of lamp){n.x+=dx;n.y+=dy;n.z+=dz;n.vx=4.5;}const pane=car.glass.panes.FL;
  // Controlled comparison: change only the existing pane's open/cleared state.
  pane.open=open;if(open)pane.stage=3;car.contacts.reset();for(let i=0;i<165;i++)car.step(1/960);
  return {impulse:car.contacts.stats().pairs['doorFL/lampFL']||0,lamp:avg(lamp,'vx'),door:avg(door,'vx')};}
 const on=shot(false),off=shot(true);assert.ok(on.impulse>3&&on.lamp<2&&on.door>.1);assert.equal(off.impulse,0);assert.ok(near(off.lamp,4.5,1e-4));
});
