import {test} from 'node:test';import assert from 'node:assert/strict';import * as T from 'three';import {createVehicle} from '../src/vehicle.js';import {createSedan} from '../src/sedan.js';
const setup=()=>{const v=createVehicle({x:0,z:30}),m=createSedan(new T.Scene(),v);return {v,m}};
test('Parking lamps do not light the road; each real projector has a different dipped/main distribution, range and pitch',()=>{
 const {v,m}=setup(),s=()=>{m.update();return m.lightsView.stats()};v.lights.setMode('parking');let d=s();
 assert.ok(d.on.FL.marker&&d.on.FR.marker&&d.on.RL.marker&&d.on.RR.marker&&d.plate);assert.deepEqual(d.beams,{FL:0,FR:0});
 v.lights.setMode('low');const lo=s();v.lights.setMode('high');const hi=s();const spot=m.group.getObjectByName('road illumination FL');assert.ok(spot?.isSpotLight&&spot.map?.isDataTexture);assert.equal(spot.intensity,hi.beams.FL);
 for(const k of ['FL','FR']){const a=lo.projectors[k],b=hi.projectors[k];assert.ok(a.candela>500&&b.candela>a.candela*2);assert.ok(a.distance+25<b.distance&&b.angle<a.angle);assert.ok(b.direction[1]>a.direction[1]&&a.direction[2]<-.95);assert.equal(b.decay,2);}
 assert.ok(hi.projectors.FR.position[0]-hi.projectors.FL.position[0]>1.05);v.lights.setMode('off');assert.deepEqual(s().beams,{FL:0,FR:0});m.dispose();
});
test('A released left headlight goes cold and follows its debris without a light ghost at the old nose',()=>{
 const {v,m}=setup();v.lights.setMode('high');v.lights.hazards();m.update();assert.ok(m.lightsView.stats().on.FL.high);const p=v.sim.parts.lampFL;
 for(const id of p.mounts)v.sim.breakBeam(id);assert.ok(p.detached);for(const n of p.nodes)v.sim.nodes[n].x-=3;
 v.lights.step(0);m.update();const t=m.lightsView.stats();assert.equal(t.beams.FL,0);assert.ok(t.beams.FR>500);assert.equal(t.on.FL.marker,false);assert.equal(t.on.FL.indicator,false);assert.ok(t.on.FR.marker);assert.ok(t.projectors.FL.position[0]<-3);
 m.setWire(true);assert.deepEqual(m.lightsView.stats().beams,{FL:0,FR:0});m.dispose();
});
test('Two-sided brake, high central stop, reverse and flashers feed the actual material apertures independently',()=>{
 const {v,m}=setup();v.lights.setMode('parking');v.controls.handbrake=1;v.controls.brake=0;v.gear.gear=-1;v.lights.signal('left');v.lights.step(.001);m.update();let r=m.lightsView.stats();
 assert.ok(r.on.RL.reverse&&r.on.RR.reverse);assert.ok(!r.on.RL.stop&&!r.on.RR.stop&&!r.centerStop);assert.ok(r.on.FL.indicator&&r.on.RL.indicator&&!r.on.FR.indicator&&!r.on.RR.indicator);
 v.controls.brake=.8;v.lights.step(.36);m.update();r=m.lightsView.stats();assert.ok(r.centerStop&&r.on.RL.stop&&r.on.RR.stop);assert.ok(r.energy.RL.stop>r.energy.RL.marker*2);assert.equal(r.on.FL.indicator,false);assert.ok(r.on.RL.reverse);
 v.gear.gear=1;v.controls.brake=0;v.lights.hazards();v.lights.step(.001);m.update();r=m.lightsView.stats();assert.ok(['FL','FR','RL','RR'].every(k=>r.on[k].indicator));assert.ok(!r.on.RL.reverse&&!r.on.RR.stop&&!r.centerStop);m.dispose();
});
