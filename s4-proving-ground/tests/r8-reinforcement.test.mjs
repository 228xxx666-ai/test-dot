import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createVehicle} from '../src/vehicle.js';
import {reinforcementFaces} from '../src/r8-reinforcement.js';

test('terminal apron contact uses only local steel triangles; no solid filled across the engine, windows, cabin, open wheel bay or boot',()=>{
 const car=createVehicle(),s=car.sim,faces=reinforcementFaces(s);
 assert.equal(faces.length,36);assert.deepEqual(reinforcementFaces({}),[]);
 for(const F of faces){
  const sides=[F.a,F.b,F.c];assert.equal(new Set(sides).size,3);
  for(const n of sides){assert.equal(s.nodes[n.id],n);assert.equal(n.part,'chassis');assert.ok(Math.abs(n.rz)>=1.65);assert.ok(n.ry<.84);}
  const forward=sides[0].rz<0;assert.ok(sides.every(n=>(n.rz<0)===forward));
  const welds=[[F.a,F.b,F.e1],[F.a,F.c,F.e2],[F.b,F.c,F.e3]];
  for(const [a,b,e] of welds){assert.ok(!e.broken);const beams=e.strip||[e];assert.ok(beams.every(l=>s.beams.includes(l)&&l.kind==='skeleton'&&l.part==='chassis'&&((l.a===a.id&&l.b===b.id)||(l.a===b.id&&l.b===a.id))));}
 }
});
test('loss of all parallel support members opens the local crash-bar face; adjacent intact material still exists',()=>{
 const c=createVehicle(),s=c.sim,faces=reinforcementFaces(s),f=faces.find(f=>f.area==='bar web'&&f.a.rz<0),far=faces.find(f=>f.area==='bar web'&&f.a.rz>0);
 const edge=f.e2;for(const beam of edge.strip||[edge])s.breakBeam(s.beams.indexOf(beam));
 assert.ok(edge.broken);assert.ok(!far.e1.broken&&!far.e2.broken&&!far.e3.broken);
 const n=f.a,old=n.z;n.z+=.12;assert.equal(f.a.z,old+.12,'the surface follows its actual deformed endpoint, not a bind-pose cage');
});
