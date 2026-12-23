import {test} from 'node:test';import assert from 'node:assert/strict';import * as T from 'three';
import {COCKPIT_VIEW,STEERING_RATIO} from '../src/cockpit.js';import {createVehicle} from '../src/vehicle.js';import {createSedan} from '../src/sedan.js';
const make=()=>{const v=createVehicle({x:0,z:0}),s=new T.Scene(),m=createSedan(s,v);return {v,s,m}};
const near=(a,b,tol=1e-5)=>assert.ok(Math.abs(a-b)<tol,`${a} should be ${b} ± ${tol}`);
test('The hands would see the actual steering mesh rotate with the physical rack, not instant key intent',()=>{
 const {v,m}=make(),ring=m.group.getObjectByName('steering rim / physical rack');assert.ok(ring);near(ring.rotation.z,0);const pos=ring.parent.position.clone();
 v.controls.steer=1;m.update(0);near(ring.rotation.z,0); // mere input is not the rack
 for(let i=0;i<30;i++)v.step(1/120,{steer:1,brake:.6});m.update(1/60);assert.ok(v.gear.steerRack>.10);
 near(ring.rotation.z,-STEERING_RATIO*v.gear.steerRack);near(m.steeringWheelRadians,ring.rotation.z);assert.ok(ring.rotation.z<-.9);assert.ok(pos.distanceTo(ring.parent.position)<1e-9);
 for(let i=0;i<90;i++)v.step(1/120,{steer:-1,brake:.6});m.update();assert.ok(m.steeringWheelRadians>1);near(ring.rotation.z,-STEERING_RATIO*v.gear.steerRack);m.dispose();
});
test('Tachometer and speed pointer rotate around their respective real dashboard spindles',()=>{
 const {v,m}=make();v.reset({x:-32,z:45,y:.002});const a=m.group.getObjectByName('road speed needle'),r=m.group.getObjectByName('tachometer needle'),beforeA=a.rotation.z,beforeR=r.rotation.z;
 for(let i=0;i<275;i++)v.step(1/120,{throttle:.82});m.update();const st=m.cockpitState();assert.ok(v.gear.speedKmh>12&&st.rpm>1650);
 near(st.speedKmh,Math.abs(v.gear.speedKmh));near(st.rpm,v.gear.rpm);near(a.rotation.z,st.speedNeedleRads);near(r.rotation.z,st.tachNeedleRads);assert.ok(a.rotation.z<beforeA-.18&&r.rotation.z<beforeR-.35);m.dispose();
});
test('Seat frame rotates and translates with the actual cabin, even when viewing the wireframe',()=>{
 const {v,m}=make(),at=()=>m.cockpitFrame(),E=at().eye.clone();near(E.x,COCKPIT_VIEW.eye[0]);near(E.y,COCKPIT_VIEW.eye[1]);
 const d=at().forward.clone();assert.ok(d.z<-.96&&d.y<-.12);
 const ang=.91,off=new T.Vector3(8,1.3,-4);for(const n of v.sim.nodes){const x=n.x,z=n.z;n.x=Math.cos(ang)*x+Math.sin(ang)*z+off.x;n.y+=off.y;n.z=-Math.sin(ang)*x+Math.cos(ang)*z+off.z;}
 m.setWire(true);m.update();const Q=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),ang);assert.ok(at().eye.distanceTo(E.applyQuaternion(Q).add(off))<1e-5);assert.ok(at().forward.distanceTo(d.applyQuaternion(Q))<1e-5);m.dispose();
});
test('Both shoulders of the road are visible from the left-hand seat above the rim; six panes have no second intact film',()=>{
 const {m}=make();m.group.updateMatrixWorld(true);const cockpit=m.group.getObjectByName('passenger-cell local cabin'),eye=m.cockpitFrame().eye;assert.ok(eye.x<-.30&&eye.y>1.10&&eye.y<1.23);
 const ray=new T.Raycaster();ray.near=.025;ray.far=4;for(const dx of [-.30,-.10,.10,.30]){ray.set(eye,new T.Vector3(dx,-.045,-1).normalize());const hits=ray.intersectObject(cockpit,true);assert.equal(hits.length,0,'road slit is not occluded by dash / rim');}
 assert.equal(m.group.children.some(o=>o.name==='live node skin / glass'),false);assert.deepEqual(Object.keys(m.glassView.stats().panes).sort(),['FL','FR','RL','RR','front','rear']);m.dispose();
});
