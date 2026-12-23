import test from 'node:test';
import assert from 'node:assert/strict';
import {Quaternion,Vector3} from 'three';
import {createStructure} from '../src/structure.js';
import {createVehicle} from '../src/vehicle.js';
import {createMountFrame} from '../src/mount-frame.js';
const pts=[[-.20,.04,.06],[.16,-.03,.12],[-.04,.18,-.07],[.15,.22,.07],[.02,-.05,-.12]];
test('local material frame: an inverted loose housing follows its own nodes, not a held car pose',()=>{
 const nodes=pts.map(([rx,ry,rz])=>({rx,ry,rz,x:rx,y:ry,z:rz})),frame=createMountFrame(nodes,[0,1,2,3,4]),q=new Quaternion();
 for(const angle of [2.91,Math.PI,4.7,.3]){
  const expected=new Quaternion().setFromAxisAngle(new Vector3(.3,-.56,.48).normalize(),angle);
  for(const p of nodes){const a=new Vector3(p.rx,p.ry,p.rz).applyQuaternion(expected);p.x=a.x+83;p.y=a.y-14;p.z=a.z+1;}
  frame.update(q);assert.ok(frame.observable);assert.ok(Math.abs(q.dot(expected))>1-1e-11);
 }
 const prev=q.clone();for(const n of nodes)n.x=n.y=n.z=18;
 frame.update(q);assert.equal(frame.observable,false);assert.ok(Math.abs(q.dot(prev))>1-1e-11);
});
test('one inverted skinny marker triangle cannot flip a well-supported five-knot housing',()=>{
 const rp=[[-.20,0,0],[.20,0,0],[.01,.001,0],[.05,.11,.08],[-.13,.14,-.07]];
 const nodes=rp.map(([rx,ry,rz])=>({rx,ry,rz,x:rx,y:ry,z:rz})),frame=createMountFrame(nodes,[0,1,2,3,4]),q=new Quaternion();
 nodes[2].y=-.001;
 frame.update(q);assert.ok(frame.observable);assert.ok(2*Math.acos(Math.abs(q.w))<.015);
});
test('orientation from a surviving line preserves only unobservable roll',()=>{
 const nodes=pts.map(([rx,ry,rz])=>({rx,ry,rz,x:0,y:rx,z:0})),frame=createMountFrame(nodes,[0,1,2,3,4]);
 const q=new Quaternion();frame.update(q);assert.equal(frame.observable,false);assert.ok(Math.abs(q.length()-1)<1e-10);
 const prev=q.clone();frame.update(q);assert.ok(Math.abs(q.dot(prev))>1-1e-10);
});
const air={height:()=>-100,contact:()=>null},ground={height:()=>0,contact:()=>null};
test('real exhaust mass budget and separate local supports; a single torn hanger is not complete detachment',()=>{
 const s=createStructure({gravity:0}),p=s.parts.exhaust;
 assert.ok(Math.abs(s.stats().mass-1234)<1e-8);assert.ok(Math.abs(p.mass-13)<1e-10);
 assert.ok(new Set(p.exhaustSupports.map(i=>s.beams[i].a)).size===4);
 assert.ok(p.exhaustFlex.every(i=>s.nodes[s.beams[i].b].part==='engine'));
 const original=s.beams[p.exhaustSupports[0]],lost=original._bolt;
 s.breakBeam(p.exhaustSupports[0]);assert.ok(lost.every(i=>s.beams[i].broken));
 assert.ok(p.exhaustSupports.some(i=>!s.beams[i].broken));assert.ok(!p.free);
});
test('fully torn exhaust inherits point momentum/rotation; finite world contact drags loose hardware',()=>{
 const s=createStructure({gravity:0}),p=s.parts.exhaust;
 for(const id of p.nodes){const n=s.nodes[id];n.vx=2+.4*n.rz;n.vz=4-.4*n.rx;}
 const before=p.nodes.map(i=>[s.nodes[i].vx,s.nodes[i].vz]);for(const i of p.mounts)s.breakBeam(i);
 assert.ok(p.free);assert.deepEqual(before,p.nodes.map(i=>[s.nodes[i].vx,s.nodes[i].vz]));
 const mean=()=>p.nodes.reduce((v,i)=>v+s.nodes[i].mass*Math.hypot(s.nodes[i].vx,s.nodes[i].vz),0)/p.mass;
 for(let j=0;j<15;j++)s.step(1/120,air);const initial=mean();s.gravity=9.81;
 for(let j=0;j<180;j++)s.step(1/120,ground);
 assert.ok(mean()<initial*.50);assert.ok(Math.min(...p.nodes.map(i=>s.nodes[i].y))>.009);assert.equal(s.stats().guardHits,0);
});
test('underfloor pipe is part of the production sedan, individually material-bounded, not fixed to world',()=>{
 const car=createVehicle(),p=car.sim.parts.exhaust;
 assert.ok(p.nodes.every(i=>car.sim.nodes[i].contact&&car.sim.nodes[i].invMass>0));
 assert.ok(!p.detached);for(let j=0;j<120;j++)car.step(1/120,{brake:.3});assert.ok(!p.detached);assert.equal(car.sim.stats().guardHits,0);
});
