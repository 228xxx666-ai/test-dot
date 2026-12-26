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
// Two distinct physical controls: a natural full-width crash (whether a piece
// happens to tear off depends on the modeled crush paths) and a known released
// sheet falling on its own car. Keep collision identity checks at every tick,
// including the original critical post-impact fixture and real glass damage.
function compareTraversal(instance,ticks,proof){
 const ref=instance(),fast=instance(),alreadyCulled=ref.contacts.broadphaseStats().cullSlots,keys=fast.sim.nodes.map(n=>Object.keys(n).join());
 for(const g of ref.contacts.groups)g.blocks.length=0; // original, exhaustive candidate traversal (all interfaces still live)
 const nodeFields=['x','y','z','vx','vy','vz'],beamFields=['rest','damage','plastic','peakStrain','broken','yielded'];
 for(let t=0;t<ticks;t++){
  ref.step(1/120);fast.step(1/120);
  assert.deepEqual(fast.contacts.stats(),ref.contacts.stats(),`contacts at ${t}`);
  assert.deepEqual(fast.glass.summary(),ref.glass.summary(),`glass at ${t}`);
  for(let i=0;i<fast.sim.nodes.length;i++){const a=fast.sim.nodes[i],b=ref.sim.nodes[i];
   assert.equal(Object.keys(a).join(),keys[i],'first wall/floor contact must not add hot point fields');
   for(const k of nodeFields)assert.equal(a[k],b[k],`tick ${t}, node ${i}, ${k}`);
  }
  for(let i=0;i<fast.sim.beams.length;i++)for(const k of beamFields)assert.equal(fast.sim.beams[i][k],ref.sim.beams[i][k],`tick ${t}, beam ${i}, ${k}`);
 }
 proof(fast);
 const b=fast.contacts.broadphaseStats();assert.ok(b.cullSlots>b.possibleFaceSlots*.10,JSON.stringify(b));
 assert.equal(ref.contacts.broadphaseStats().cullSlots,alreadyCulled);
 assert.deepEqual(fast.contacts.stats(),ref.contacts.stats());
 assert.deepEqual(fast.glass.summary(),ref.glass.summary());
 assert.equal(fast.sim.stats().guardHits,0);assert.equal(ref.sim.stats().guardHits,0);
 fast.reset();assert.deepEqual(fast.contacts.broadphaseStats(),{possibleFaceSlots:0,cullSlots:0});
}

const wallImpact=speed=>()=>{const c=createVehicle({x:0,z:.12,y:.002});
 for(let i=0;i<70;i++)c.step(1/120,{brake:.68});
 for(const n of c.sim.nodes)n.vz-=speed;
 return c;
};

test('post-impact broad phase rejects only impossible faces and keeps exact impulses, pane failures and motion',()=>{
 // The R6 fixture and full-width impact impulse are unmodified. At 16 m/s
 // R8 did release its rear glass; the more rigid R9 cell need not do so.
 compareTraversal(wallImpact(16),190,fast=>{
  assert.ok(fast.sim.stats().broken>0);
  assert.ok(fast.contacts.stats().attachedImpulses>0);
  assert.ok(fast.glass.summary().serial>0,'exact pane failure, not equal healthy windows');
 });
});

test('adjacent 17 m/s natural crash exercises material contacts and preserves the same exhaustive traversal',()=>{
 compareTraversal(wallImpact(17),190,fast=>{
  assert.ok(fast.sim.stats().broken>0);
  assert.ok(fast.contacts.stats().attachedImpulses>0);
  assert.ok(fast.glass.summary().serial>0);
 });
});

test('released physical panel really collides; exhaustive and optimized traversal also agree for loose masses',()=>{
 const instance=()=>{const flat={height:()=>0,normal:()=>({x:0,y:1,z:0}),contact:()=>null},c=createVehicle({world:flat,z:0});
  for(let i=0;i<120;i++)c.step(1/120);
  const p=c.sim.parts.hood;
  // Explicit fixture-only removal of the actual finite material fasteners,
  // then the same local roof drop as the physical loose-panel acceptance.
  for(const m of p.mounts)c.sim.breakBeam(m);
  assert.ok(p.detached&&p.mounts.every(m=>c.sim.beams[m].broken));
  for(const id of p.nodes){const n=c.sim.nodes[id];n.z+=1.55;n.y+=.99;n.vy=-.12;}
  c.contacts.reset();return c;
 };
 compareTraversal(instance,156,fast=>{
  assert.ok(fast.contacts.stats().looseImpulses>0,'a detached collision must actually occur');
  assert.ok(fast.contacts.stats().pairs['chassis/hood']>30,'real nonzero impulse between falling hood and roof');
  const p=fast.sim.parts.hood,N=fast.sim.nodes,y=p.nodes.reduce((v,id)=>v+N[id].mass*N[id].y,0)/p.mass;
  assert.ok(y>1.2,'hood stayed above roof; not an empty/collapsed material skin');
 });
});
