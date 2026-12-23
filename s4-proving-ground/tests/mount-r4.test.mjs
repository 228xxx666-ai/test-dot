import {test} from 'node:test';
import assert from 'node:assert/strict';
import {inspect} from './mount-r4.bench.mjs';
import {createStructure} from '../src/structure.js';
import {createWorld} from '../src/world.js';

test('closed rear shell and door-mounted mirrors: measured idle, corrugations and rear impact',async t=>{
 const m=await inspect();const band=(x,a,b,what)=>assert.ok(Number.isFinite(x)&&x>=a&&x<=b,`${what}: ${x}, expected ${a}..${b}`);
 await t.test('independent markers stay within their parent panel at rest and on the ripple lane',()=>{
  assert.ok(m.rough.peakTerrainM>=.065&&m.rough.frames>80);
  for(const name of ['mirror','quarter','trunk']){
   band(m.idle[name].peakMm,0,8,'parked '+name);
   band(m.rough[name].p95Mm,0,name==='quarter'?5:10,'ripple p95 '+name);
   band(m.rough[name].peakMm,0,name==='mirror'?21:18,'ripple maximum '+name);
  }
  for(const w of [m.idle,m.rough]){assert.deepEqual(w.detached,[]);assert.equal(w.torn,0);assert.equal(w.guard,0);}
 });
 await t.test('low-speed rear tap seats the panels without breaking their fasteners',()=>{
  assert.equal(m.roll.guard,0);for(const q of [m.roll.trunk,m.roll.quarterL,m.roll.quarterR]){assert.equal(q.torn,0);assert.equal(q.free,false);}
  band(Math.abs(m.roll.residualRailMm),0,15,'low-speed rail');band(Math.abs(m.roll.residualLidMm),0,15,'low-speed boot');
 });
 await t.test('a square 42 km/h rear blow leaves a permanently shortened rail AND boot lid, not rubber or loose props',()=>{
  const c=m.crash;assert.equal(c.guard,0);assert.equal(c.mirrorsTorn,0);
  band(c.residualRailMm,75,850,'rear rail');band(c.residualLidMm,50,820,'boot lid');assert.ok(c.residualLidMm>=.48*c.peakLidMm);
  for(const q of [c.trunk,c.quarterL,c.quarterR]){assert.equal(q.free,false);assert.ok(q.plasticPanelMm>12,'no measurable permanent panel strain');}
  assert.ok(c.trunk.foldMm>10,'no permanent signed sheet crease');
 });
});
test('a snagged mirror breaks away locally as one housing; the far mirror and both doors survive',()=>{
 // A controlled sideswipe along the actual right edge of Barrier 01. Real box
 // contacts include its side/edge, not just its front plane. Run only through
 // this obstruction; farther along the same trajectory is a separate sensor.
 for(const speed of [10,20,45]){
  const s=createStructure({gravity:0,vz:-speed/3.6,z:0,x:7.218}),w=createWorld(),contact=w.contact,hits=new Set();
  w.contact=(x,y,z,r,node)=>{const h=contact(x,y,z,r);if(h)hits.add(node.part);return h;};
  for(let f=0;f<Math.round(4.85/(speed/3.6)*120);f++)s.step(1/120,w);
  const l=s.parts.mirrorL,ns=l.nodes.map(i=>s.nodes[i]);assert.deepEqual([...hits],['mirrorL']);
  assert.equal(l.free,speed!==10);assert.ok(l.mounts.every(i=>s.beams[i].broken===(speed!==10)));
  assert.ok(s.beams.filter(b=>b.part==='mirrorL'&&b.kind==='panel').every(b=>!b.broken));
  const span=Math.max(...ns.flatMap(a=>ns.map(b=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z))));assert.ok(span<.27,'shell stretched into a tether '+span);
  assert.equal(s.parts.mirrorR.tornMounts,0);assert.equal(s.parts.doorFL.tornMounts,0);assert.equal(s.parts.doorFR.tornMounts,0);assert.equal(s.stats().guardHits,0);
 }
});
test('a mirror remains attached to its own separated door, not a world-space target',()=>{
 const s=createStructure({gravity:0}),p=s.parts.doorFL,m=s.parts.mirrorL,w={height:()=>-100};for(const j of p.mounts)s.breakBeam(j);
 for(let i=0;i<60;i++)s.step(1/120,w,()=>{for(const id of p.nodes)s.applyForce(id,s.nodes[id].mass*18,0,0);});
 assert.equal(p.detached,true);assert.equal(m.detached,true);assert.equal(m.free,false);assert.equal(m.tornMounts,0);
 for(const a of s.sockets.filter(q=>q.part==='mirrorL')){assert.equal(a.off,false);const e=Math.hypot(...['x','y','z'].map(k=>a.node[k]-a.base.reduce((v,n,i)=>v+a.w[i]*n[k],0)));assert.ok(e<.005,'mirror separated from accelerated parent: '+e);}
 assert.equal(s.stats().guardHits,0);
});
