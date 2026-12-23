import {test} from 'node:test';import assert from 'node:assert/strict';
import {createStructure} from '../src/structure.js';import {foldEnergy} from '../src/r5-energy.js';import {pullFixture} from './r5-structure-fixture.mjs';
const sky={height:()=>-200};
test('structural paths are finite: no opposite-side pillar diagonal through the passenger compartment, and no null-mass skeleton',()=>{
 const s=createStructure(),z=new Set(s.beams.filter(b=>b.kind==='skeleton').map(b=>b.zone));for(const k of ['bumperReinforcement','crashBox','rail','subframe','wheelhouse','firewall','sill','pillar','roof','floor','tunnel','bootFloor','rearRail'])assert.ok(z.has(k),k);
 for(const m of s.beams.filter(b=>b.kind==='skeleton')){assert.ok(m._cy>0&&m._ruptureC>m._cy&&m._ruptureC<1&&m.breakStrain>m.yieldStrain&&m.breakStrain<1,m.zone);const a=s.nodes[m.a],b=s.nodes[m.b];assert.ok(a.mass>0&&b.mass>0);if((a.tag==='roof')!==(b.tag==='roof'))assert.equal(Math.sign(a.rx),Math.sign(b.rx),'no bar through occupants');}
 assert.equal(s.sections.rings.length,11);assert.ok(s.sections.tunnel.length>=5);assert.equal(s.sections.cowl.length,2);
});
test('the bumper foam uses signed thickness and only stores compression energy, with no second set of masses',()=>{
 const s=createStructure({gravity:0}),Q=s.folds.filter(f=>f.foam);assert.equal(Q.length,20);
 for(const q of Q){const [A,B,C,W]=[q.a,q.b,q.c,q.w].map(i=>s.nodes[i]);const d=(a,b)=>[a.x-b.x,a.y-b.y,a.z-b.z],u=d(C,A),v=d(W,A),n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],v0=[B.x,B.y,B.z],L=Math.hypot(...n);for(let i=0;i<3;i++)n[i]*=Math.sign(q.original)/L;
  for(const [x,expected] of [[.012,0],[-.012,.5*q.k*.012**2]]){B.x=v0[0]+x*n[0];B.y=v0[1]+x*n[1];B.z=v0[2]+x*n[2];assert.ok(Math.abs(foldEnergy(s,q)-expected)<1e-6,'objective unilateral potential');} [B.x,B.y,B.z]=v0;
 }
});
test('a slowly loaded physical fixture sheds either bumper or optical unit in stages; the opposite unit and doors retain their feet',()=>{
 for(const [p,far] of [['frontBumper','rearBumper'],['rearBumper','frontBumper'],['lampFL','lampRL'],['lampRL','lampFL']]){const s=createStructure({gravity:0}),q=pullFixture(s,p),part=s.parts[p];q.on=true;
  for(let i=0;i<500&&!part.free;i++)s.step(1/960,sky,()=>q.apply(1/960));assert.ok(q.sawPartial&&part.free,p);assert.equal(s.parts[far].tornMounts,0);assert.equal(s.parts.doorRL.tornMounts,0);assert.equal(s.stats().guardHits,0);assert.ok(q.peakN>60&&q.workJ>0,p);
  assert.ok(part.mounts.every(i=>s.beams[i].broken&&s.beams[i].breakReason));const momentum=s.nodes.reduce((v,n)=>[v[0]+n.mass*n.vx,v[1]+n.mass*n.vy,v[2]+n.mass*n.vz],[0,0,0]);assert.ok(Math.hypot(...momentum)<1e-6);
 }
});
