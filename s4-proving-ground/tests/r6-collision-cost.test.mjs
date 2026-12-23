import test from 'node:test';import assert from 'node:assert/strict';
import {createVehicle} from '../src/vehicle.js';import {createPresentation} from '../src/presentation.js';
test('the display wraps all masses without making physical masses prototypes; dynamic changes remain visible',()=>{
 const c=createVehicle(),v=createPresentation(c),a=c.sim.nodes,b=v.view.sim.nodes;
 assert.equal(new Set(b.map(n=>Object.getPrototypeOf(n))).size,1,'one shared display shape, not 462 source prototypes');
 for(let i=0;i<a.length;i++){assert.notEqual(Object.getPrototypeOf(b[i]),a[i]);assert.equal(b[i].part,a[i].part);}
 const i=23,x=a[i].x;v.beforeStep();a[i].x+=2;v.sample(.25);assert.equal(b[i].x,x+.5);assert.equal(a[i].x,x+2);
 a[i].vx=11.125;a[i].grounded=true;assert.equal(b[i].vx,11.125);assert.equal(b[i].grounded,true);
 assert.equal(v.view.gear.wheels[0].links[0].broken,false);c.gear.wheels[0].links[0].broken=true;assert.equal(v.view.gear.wheels[0].links[0].broken,true);
 c.sim.newReadOnlyDiagnostic=917;assert.equal(v.view.sim.newReadOnlyDiagnostic,917);
});
test('post-impact broad phase rejects only impossible faces and keeps exact impulses, pane failures and motion',()=>{
 const instance=()=>{const c=createVehicle({x:0,z:.12,y:.002});
  for(let i=0;i<70;i++)c.step(1/120,{brake:.68});
  // A deterministic full-width impact for CI; the two-minute soak uses ordinary pedals instead.
  for(const n of c.sim.nodes)n.vz-=16;
  return c;};
 const ref=instance(),fast=instance(),alreadyCulled=ref.contacts.broadphaseStats().cullSlots,keys=fast.sim.nodes.map(n=>Object.keys(n).join());
 for(const g of ref.contacts.groups)g.blocks.length=0; // original, exhaustive candidate traversal (all interfaces still live)
 for(let i=0;i<190;i++){ref.step(1/120);fast.step(1/120);}
 assert.ok(fast.sim.stats().broken>0);assert.ok(fast.contacts.stats().looseImpulses>0);
 const b=fast.contacts.broadphaseStats();assert.ok(b.cullSlots>b.possibleFaceSlots*.10,JSON.stringify(b));
 assert.equal(ref.contacts.broadphaseStats().cullSlots,alreadyCulled);
 assert.deepEqual(fast.contacts.stats(),ref.contacts.stats());
 assert.deepEqual(fast.glass.summary(),ref.glass.summary());
 for(let i=0;i<fast.sim.nodes.length;i++){const a=fast.sim.nodes[i],b=ref.sim.nodes[i];
   assert.equal(Object.keys(a).join(),keys[i],'first wall/floor contact must not add hot point fields');
   for(const k of ['x','y','z','vx','vy','vz'])assert.equal(a[k],b[k]);
 }
 fast.reset();assert.deepEqual(fast.contacts.broadphaseStats(),{possibleFaceSlots:0,cullSlots:0});
});
