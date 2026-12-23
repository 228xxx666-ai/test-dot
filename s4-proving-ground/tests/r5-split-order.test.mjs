import test from 'node:test';
import assert from 'node:assert/strict';
import {createVehicle} from '../src/vehicle.js';

// A second incident state, deliberately not the launch-calibrated crash lab:
// same finite physical barrier, 0.75 s to settle, nominal 0.308 m spin radius.
// A stale force after an impulsive tire/panel collision injected 0.85 MJ here.
test('finite barrier: a rolling 110 km/h incident cannot use stale pre-contact tread forces or require the 240 m/s emergency stop',()=>{
 const car=createVehicle({x:0,z:0}),s=car.sim;for(let i=0;i<90;i++)car.step(1/120,{brake:.68});
 const vf=-110/3.6;s.setVelocity(0,0,vf);
 for(const w of car.gear.wheels){const omega=-vf/.308;w.omega=omega;for(const e of w.states){const n=e.n;n.vy+=omega*(n.z-w.center.z);n.vz-=omega*(n.y-w.center.y);}}
 const start=car.physicsEnergyBaseline();for(let i=0;i<65;i++)car.step(1/120,{});
 const g=s.stats(),e=car.physicsEnergy();assert.equal(g.guardHits,0,JSON.stringify(g.guardByPart));assert.equal(e.guardWorkJ,0);
 // This is a deliberately broad regression bound, not a normative dissipation coefficient.
 assert.ok(Number.isFinite(e.externalWorkJ)&&e.externalWorkJ<.5*start.kineticJ,`external work ${e.externalWorkJ} J vs ${start.kineticJ} J`);
});
