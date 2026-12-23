import test from 'node:test';
import assert from 'node:assert/strict';
import {createVehicle} from '../src/vehicle.js';
import {checkBeam,faceEnabled,geometryGauges,createMountGauges,materialPoint,held,wheelRows,beltGauge} from '../src/r5-debug-data.js';
const almost=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<tol,`${a} ≠ ${b}`);
test('measurement frames do not mistake rigid world motion for a bent mount, roof or wheelbase',()=>{
 const car=createVehicle({x:8,z:-13,y:.73,yaw:1.07});const {sim}=car;
 const dim=geometryGauges(car);assert.ok(dim.length>=10);for(const d of dim)almost(d.deltaM,0);
 const g=createMountGauges(sim),base=g();assert.ok(base.some(q=>q.part==='engine'&&q.rotationDeg!==null));
 assert.ok(base.filter(q=>q.part==='exhaust').some(q=>q.receiver==='engine'));
 for(const q of base){if(q.displacementM!==null)almost(q.displacementM,0);if(q.rotationDeg!==null)almost(q.rotationDeg,0,1e-5);}
 // Here only the hood moves, around the centroid of its actual receiver feet.
 const feet=new Set(sim.parts.hood.mounts.map(i=>sim.beams[i].a)),centroid=[...feet].reduce((a,id)=>{const n=sim.nodes[id];a.x+=n.x/feet.size;a.z+=n.z/feet.size;return a;},{x:0,z:0});
 const d=.19,cs=Math.cos(d),sn=Math.sin(d);for(const id of sim.parts.hood.nodes){const n=sim.nodes[id],x=n.x-centroid.x,z=n.z-centroid.z;n.x=centroid.x+cs*x-sn*z+.057;n.z=centroid.z+sn*x+cs*z;}
 const hood=g().find(q=>q.part==='hood');almost(hood.displacementM,.057);almost(hood.rotationDeg,d*180/Math.PI,1e-7);
 const q=sim.sockets.find(q=>q.part==='hood'),a=materialPoint(q);assert.ok(Math.hypot(a.x-q.node.x,a.y-q.node.y,a.z-q.node.z)>.008);
 assert.equal(sim.nodes.some(held),false,'at rest ≠ pinned');assert.equal(held({invMass:0}),true);
});
test('individual broke-beam and mesh activity display agree with actual solver fields',()=>{
 const car=createVehicle(),s=car.sim;car.step(1/120,{});const id=s.beams.findIndex(b=>b.zone==='firewall'),b=s.beams[id];assert.ok(id>=0);const state=checkBeam(b,s);
 assert.equal(state.forceN,b.axialForceN);assert.equal(state.setM,b.rest-b.original);assert.equal(state.measured,true);
 s.breakBeam(id,'fixture-local-tear');const broken=checkBeam(b,s);assert.equal(broken.loss,'fixture-local-tear');assert.equal(broken.forceN,0);assert.equal(broken.broken,true);
 const f=car.contacts.faces.find(f=>f.g.name==='engine'&&f.e1&&!f.e1.broken);assert.ok(f&&faceEnabled(f,s));const i=s.beams.indexOf(f.e1);s.breakBeam(i,'fixture-edge');assert.equal(faceEnabled(f,s),false);
 for(const w of wheelRows(car.gear))assert.ok(Number.isFinite(w.loadN));car.gear.detachWheel('FL');assert.ok(!geometryGauges(car).some(g=>g.name==='База ступиц слева'));assert.ok(geometryGauges(car).some(g=>g.name==='База ступиц справа'));
});
test('enabling the diagnostic observers does not change one integrated mass or fracture during an impact',()=>{
 const loc={x:0,z:.15,y:0,yaw:0},a=createVehicle(loc),b=createVehicle(loc);for(const car of [a,b])car.sim.setVelocity(0,0,-13);
 b.physicsEnergyBaseline();for(let i=0;i<60;i++){const u={brake:i>40?.3:0};a.step(1/120,u);b.step(1/120,u);if(!(i%8)){
  b.physicsEnergy();geometryGauges(b);wheelRows(b.gear);b.contacts.faces.forEach(f=>faceEnabled(f,b.sim));}}
 let delta=0;for(let i=0;i<a.sim.nodes.length;i++){const p=a.sim.nodes[i],q=b.sim.nodes[i];for(const k of ['x','y','z','vx','vy','vz'])delta=Math.max(delta,Math.abs(p[k]-q[k]));}
 assert.equal(delta,0);assert.ok(a.sim.lastImpact.serial>0);assert.deepEqual(a.sim.beams.map(x=>x.broken),b.sim.beams.map(x=>x.broken));assert.ok(b.physicsEnergy().plasticJ>0);
});

test('tyre probe follows real permanent cord set and rupture, without confusing a broken ply with a puncture',()=>{
 const car=createVehicle({y:4}),w=car.gear.wheels[0],l=w.links[0],a=l.a,b=l.b,d=[b.x-a.x,b.y-a.y,b.z-a.z];
 const stretch=r=>{b.x=a.x+d[0]*r;b.y=a.y+d[1]*r;b.z=a.z+d[2]*r;car.gear.step(1/960,{},car.world);};
 const before=beltGauge(l);assert.equal(before.finite,true);assert.equal(before.broken,false);assert.equal(before.setM,0);
 stretch(1.25);const softened=beltGauge(l);assert.equal(softened.broken,false);assert.ok(softened.setM>0);assert.equal(softened.setM,l.rest-l.l);assert.ok(softened.forceN>0);
 stretch(1.65);const broken=beltGauge(l),row=wheelRows(car.gear)[0];assert.equal(broken.broken,true);assert.equal(broken.forceN,0);assert.equal(broken.reason,l.breakReason);assert.equal(broken.breakForceN,null);assert.ok(broken.peakTension>.54);assert.ok(row.brokenCordCount>0);assert.equal(row.punctured,false);assert.equal(row.tornShoulders,0);
 car.reset({y:4});assert.equal(beltGauge(l).broken,false);assert.equal(beltGauge(l).setM,0);
});
