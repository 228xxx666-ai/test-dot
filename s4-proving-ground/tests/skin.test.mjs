import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createVehicle} from '../src/vehicle.js';
import {createSedan} from '../src/sedan.js';

function setup() {
  const scene=new THREE.Scene();
  const vehicle=createVehicle({x:0,z:0});
  const sedan=createSedan(scene,vehicle);
  return {scene,vehicle,sedan};
}
function sample(sedan) {
  return sedan.group.children
    .filter(o=>o.isMesh&&o.name.startsWith('live node skin / '))
    .map(o=>[o.geometry.attributes.position.array,o.geometry.attributes.position.array.slice()]);
}
test('A disconnected hood follows its own physics cage, leaving other visible geometry fixed',()=>{
  const {scene,vehicle,sedan}=setup();
  const {sim}=vehicle;
  const before=sample(sedan),hood=sim.parts.hood;
  for(const i of hood.mounts)sim.breakBeam(i);
  assert.equal(hood.detached,true,'the physical mounts, not the renderer, determine detachment');
  for(const i of hood.nodes)sim.nodes[i].x+=2;
  sedan.update(1/60);
  let translated=0,unmoved=0;
  for(const [newPos,oldPos] of before)for(let i=0;i<newPos.length;i+=3) {
    const dx=newPos[i]-oldPos[i],dy=newPos[i+1]-oldPos[i+1],dz=newPos[i+2]-oldPos[i+2];
    assert.ok(Math.abs(dy)+Math.abs(dz)<1e-5,'pure lateral translation');
    if(Math.abs(dx-2)<1e-5)translated++;
    else if(Math.abs(dx)<1e-5)unmoved++;
    else assert.fail('a render vertex blended the detached hood with a different simulated part');
  }
  assert.ok(translated>150,'a whole detailed panel, not one marker');
  assert.ok(unmoved>1000,'surrounding body did not follow the panel');
  sedan.dispose();assert.equal(scene.children.length,0);
});
test('Locally buckling one hood mass produces graded, nonrigid skin deformation',()=>{
  const {vehicle,sedan}=setup(),before=sample(sedan),hood=vehicle.sim.parts.hood;
  vehicle.sim.nodes[hood.nodes[0]].z+=.4;
  sedan.update(1/60);
  const counts=[0,0,0];
  for(const [newPos,oldPos] of before)for(let i=0;i<newPos.length;i+=3){
    const d=Math.hypot(newPos[i]-oldPos[i],newPos[i+1]-oldPos[i+1],newPos[i+2]-oldPos[i+2]);
    assert.ok(Number.isFinite(d));
    if(d>.03)counts[0]++;if(d>.15)counts[1]++;if(d>.32)counts[2]++;
  }
  assert.ok(counts[0]>counts[1]&&counts[1]>counts[2]&&counts[2]>0,counts.join(','));
  sedan.dispose();
});
test('Physical pneumatic tread displacement affects only that tyre skin',()=>{
  const {vehicle,sedan}=setup(),wheel=vehicle.gear.wheels[0];
  const tyres=sedan.group.children.filter(o=>o.isMesh&&o.name.startsWith('live pneumatic casing '));
  assert.equal(tyres.length,4);
  const snapshots=tyres.map(o=>o.geometry.attributes.position.array.slice());
  vehicle.sim.nodes[wheel.tread[0][0]].y+=.035;
  sedan.update(1/60);
  for(let j=0;j<4;j++) {
    const next=tyres[j].geometry.attributes.position.array,prev=snapshots[j];let changed=0,still=0;
    for(let i=0;i<next.length;i+=3){
      const d=Math.hypot(next[i]-prev[i],next[i+1]-prev[i+1],next[i+2]-prev[i+2]);
      assert.ok(Number.isFinite(d));if(d>.001)changed++;else still++;
    }
    if(j===0)assert.ok(changed>0&&still>changed);
    else assert.equal(changed,0);
  }
  sedan.dispose();
});

test('Parking brake / reverse propulsion are not the red service brake; actual reverse gear lights its own pair',()=>{
 const {sedan,vehicle}=setup(),mat=n=>sedan.group.children.find(m=>m.name==='live node skin / '+n).material;
 const red=mat('brake'),white=mat('reverse');vehicle.controls.brake=0;vehicle.controls.handbrake=0;vehicle.gear.gear=1;vehicle.lights?.step(0);sedan.update();
 const redIdle=red.emissiveIntensity,whiteIdle=white.emissiveIntensity;
 vehicle.controls.handbrake=1;vehicle.lights?.step(0);sedan.update();assert.equal(red.emissiveIntensity,redIdle);assert.equal(white.emissiveIntensity,whiteIdle);
 vehicle.controls.handbrake=0;vehicle.gear.gear=-1;vehicle.controls.throttle=1;vehicle.lights?.step(0);sedan.update();assert.equal(red.emissiveIntensity,redIdle);assert.ok(white.emissiveIntensity>whiteIdle+.4);
 vehicle.controls.brake=.75;vehicle.lights?.step(0);sedan.update();assert.ok(red.emissiveIntensity>redIdle+.55);assert.ok(white.emissiveIntensity>whiteIdle+.4);
 vehicle.controls.brake=0;vehicle.gear.gear=1;vehicle.lights?.step(0);sedan.update();assert.equal(red.emissiveIntensity,redIdle);assert.equal(white.emissiveIntensity,whiteIdle);sedan.dispose();
});
test('No visible bridge across a completely severed region of the bumper skin',()=>{
 const {sedan,vehicle}=setup(),s=vehicle.sim,ids=new Set(s.parts.frontBumper.nodes.filter(i=>s.nodes[i].rx>.17)),g=sedan.group.children.find(o=>o.name==='live node skin / paint').geometry;
 const old=g.attributes.position.array.slice(),face=g.index.array.slice(),p=g.attributes.position.array;
 s.beams.forEach((b,j)=>{if(s.nodes[b.a].part==='frontBumper'&&s.nodes[b.b].part==='frontBumper'&&ids.has(b.a)!==ids.has(b.b))s.breakBeam(j);});
 for(const i of ids)s.nodes[i].x+=8;sedan.update();let travelled=0,dropped=0;const actual=g.index.array;
 for(let k=0;k<actual.length;k+=3){if(actual[k]===actual[k+1]&&face[k]!==face[k+1]){dropped++;continue;}
  for(let j=0;j<3;j++){const i=actual[k+j],q=actual[k+(j+1)%3];if(p[i*3]-old[i*3]>7.9)travelled++;
   const d=(a,u,v)=>Math.hypot(a[3*u]-a[3*v],a[3*u+1]-a[3*v+1],a[3*u+2]-a[3*v+2]);assert.ok(d(p,i,q)<=.111+2.55*d(old,i,q),'stretched bridge');}}
 assert.ok(travelled>100);assert.ok(dropped>2);sedan.dispose();
});
