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
