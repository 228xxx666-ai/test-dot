import {test} from 'node:test';import assert from 'node:assert/strict';import {seamTrial} from './paint-seams.mjs';
test('Paint-to-paint panel seams remain seated during normal braking-free steering on level asphalt',()=>{
 const s=seamTrial('asphalt');assert.equal(s.terrainM,0);assert.equal(s.guards,0);assert.equal(s.broken,0);assert.ok(s.spanM>=33 && s.frames>=30 && s.kmh[1]>36,'whole 35 m test strip must be sampled independently of how long the new tyres take to cross it');
 for(const a of [s.door,s.bumper]){assert.ok(a.pairs>=20);assert.ok(a.p95ChangeMm<5&&a.peakChangeMm<9);}
});
test('Large suspension-lane ripples change visible gaps without the old 8–9 cm peak separations',()=>{
 const s=seamTrial('ripple');assert.ok(s.terrainM>.145);assert.equal(s.guards,0);assert.equal(s.broken,0);
 for(const a of [s.door,s.bumper])assert.ok(a.p50ChangeMm<3&&a.p95ChangeMm<14&&a.peakChangeMm<35);
});
