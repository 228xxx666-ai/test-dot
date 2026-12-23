import test from 'node:test';import assert from'node:assert/strict';import {createVehicle}from'../src/vehicle.js';import {createWorld}from'../src/world.js';
const H=1/960;
function roll(c,v){c.sim.setVelocity(0,0,-v);for(const w of c.gear.wheels){const omega=v/.308;w.omega=omega;for(const {n} of w.states){n.vy+=omega*(n.z-w.center.z);n.vz-=omega*(n.y-w.center.y);}}}
function go(c,seconds,commands={}){for(let k=0;k<Math.round(seconds*120);k++)c.step(1/120,typeof commands==='function'?commands(k/120):commands);}
function init(c){go(c,.75,{brake:.68});return c;}
function details(c){return c.gear.wheels.map(w=>[w.key,w.links.filter(t=>t.broken).length,+Math.max(...w.links.map(t=>t.peakTension)).toFixed(3),+Math.max(...w.links.map(t=>t.peakCompression)).toFixed(3),w.states.filter(q=>q.beadTorn).length,w.punctured]);}
test('road speed, steering and the actual suspension lane flex the textile belt but never shorten its rest length, tear a strand or puncture an inflated tyre',t=>{
 for(const kind of ['dry','slalom','roadbump']){
  const c=init(createVehicle({world:createWorld(),x:kind==='roadbump'?30:-34,z:kind==='roadbump'?38:50}));
  if(kind==='slalom')roll(c,50/3.6);if(kind==='roadbump')roll(c,40/3.6);
  go(c,kind==='roadbump'?5:4.16667,kind==='dry'?{throttle:.85}:kind==='slalom'?t=>({steer:.5*Math.sin(t*Math.PI*.85),throttle:.3}):{throttle:.35});
  for(const w of c.gear.wheels){assert.equal(w.brokenCordCount,0);assert.equal(w.punctured,false);assert.ok(w.links.every(q=>q.rest>=q.l&&q.peakTension<.20));}
  assert.equal(c.sim.stats().guardHits,0);t.diagnostic(kind+': wheel, broken links, max extension/compression, bead tears, puncture '+JSON.stringify(details(c)));
 }
});
test('110 km/h reproducible local crash: finite textile links prevent bracer divergence, broken strands are not automatically pneumatic punctures, and repair restores the material',t=>{
 const c=init(createVehicle({x:0,z:0}));roll(c,110/3.6);go(c,1.5);
 const s=c.sim.stats(),w=c.gear.wheels,record=details(c);assert.equal(s.guardHits,0,JSON.stringify(s.guardByPart));
 assert.ok(w[0].brokenCordCount+w[1].brokenCordCount>0);assert.ok(w[0].brokenCordCount+w[1].brokenCordCount>w[2].brokenCordCount+w[3].brokenCordCount);
 for(const a of w){assert.equal(a.brokenCordCount,a.links.filter(q=>q.broken).length);assert.ok(a.links.every(q=>q.rest>=q.l&&(!q.broken||q.forceN===0&&q.breakReason&&q.peakTension>.54-1e-10)));}
 // Rear tyre may absorb a later landing load and lose reinforcement; an
 // intact bead with surviving rubber must keep pressure in this fixture.
 assert.ok(w.slice(2).every(a=>!a.punctured&&a.states.every(q=>!q.beadTorn)&&a.pressureKPa>160));
 const t0=c.gear.telemetry();assert.deepEqual(t0.wheels.map(a=>a.brokenCordCount),w.map(a=>a.brokenCordCount));
 c.reset({x:0,z:0});for(const a of w){assert.equal(a.brokenCordCount,0);assert.equal(a.punctured,false);assert.ok(a.links.every(q=>!q.broken&&!q.damage&&q.rest===q.l&&q.peakTension===0&&q.peakCompression===0));}
 t.diagnostic('crashed wheels: '+JSON.stringify(record));
});
