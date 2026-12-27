import test from 'node:test';import assert from'node:assert/strict';import {createVehicle}from'../src/vehicle.js';import {createWorld}from'../src/world.js';
const H=1/960;
function roll(c,v){c.sim.setVelocity(0,0,-v);for(const w of c.gear.wheels){const omega=v/.308;w.omega=omega;for(const {n} of w.states){n.vy+=omega*(n.z-w.center.z);n.vz-=omega*(n.y-w.center.y);}}}
function go(c,seconds,commands={}){for(let k=0;k<Math.round(seconds*120);k++)c.step(1/120,typeof commands==='function'?commands(k/120):commands);}
function init(c){go(c,.75,{brake:.68});return c;}
function details(c){return c.gear.wheels.map(w=>[w.key,w.links.filter(t=>t.broken).length,+Math.max(...w.links.map(t=>t.peakTension)).toFixed(3),+Math.max(...w.links.map(t=>t.peakCompression)).toFixed(3),w.states.filter(q=>q.beadTorn).length,w.punctured]);}
// Pneumatic integrity is a causal material property, not the axle which the
// tyre happens to be installed on. A broken textile strand alone must never
// deflate it. Keep the 160 kPa endpoint gate for ALL intact tyres.
function airCause(w){const bead=w.states.some(q=>q.beadTorn),rubber=w.sidewallDamage>=1;for(const q of w.states)if(q.beadTorn)assert.ok(q.cordSet>.038);return bead||rubber;}
function verifyAir(w,previous){
 const cause=airCause(w);assert.equal(w.punctured,cause,w.key+': unexplained or missing material puncture');
 assert.ok(Number.isFinite(w.pressureKPa)&&w.air>=0&&w.air<=1);
 assert.ok(w.air<=previous+1e-12,w.key+': gas cannot appear without repair');
 if(!cause)assert.equal(w.air,1,w.key+': no physical air-loss path');
 const expected=w.air*Math.max(0,((101325+w.compound.pressure)/Math.pow(w.volumeRatio,1.25)-101325)/1000);
 assert.ok(Math.abs(w.pressureKPa-expected)<1e-8,w.key+': gas inventory and volume agree');
}
function observedCrash(kmh){
 const c=init(createVehicle({x:0,z:0})),w=c.gear.wheels,air=w.map(a=>a.air);
 roll(c,kmh/3.6);
 for(let i=0;i<180;i++){
  c.step(1/120);
  for(let j=0;j<4;j++){verifyAir(w[j],air[j]);air[j]=w[j].air;}
 }
 for(const a of w){if(!airCause(a))assert.ok(a.pressureKPa>160);else assert.ok(a.air<1,'an open seal has actually vented');}
 return c;
}
test('road speed, steering and the actual suspension lane flex the textile belt but never shorten its rest length, tear a strand or puncture an inflated tyre',t=>{
 for(const kind of ['dry','slalom','roadbump']){
  const c=init(createVehicle({world:createWorld(),x:kind==='roadbump'?30:-34,z:kind==='roadbump'?38:50}));
  if(kind==='slalom')roll(c,50/3.6);if(kind==='roadbump')roll(c,40/3.6);
  go(c,kind==='roadbump'?5:4.16667,kind==='dry'?{throttle:.85}:kind==='slalom'?t=>({steer:.5*Math.sin(t*Math.PI*.85),throttle:.3}):{throttle:.35});
  for(const w of c.gear.wheels){assert.equal(w.brokenCordCount,0);assert.equal(w.punctured,false);assert.ok(w.links.every(q=>q.rest>=q.l&&q.peakTension<.20));}
  assert.equal(c.sim.stats().guardHits,0);t.diagnostic(kind+': wheel, broken links, max extension/compression, bead tears, puncture '+JSON.stringify(details(c)));
 }
});
test('100–120 km/h reproducible local impacts: finite textile links prevent bracer divergence, broken strands are not automatically pneumatic punctures, and repair restores the material',t=>{
 const crashes=[100,110,120].map(kmh=>observedCrash(kmh)),c=crashes[1];
 const s=c.sim.stats(),w=c.gear.wheels,record=details(c);assert.equal(s.guardHits,0,JSON.stringify(s.guardByPart));
 assert.ok(w[0].brokenCordCount+w[1].brokenCordCount>0);assert.ok(w[0].brokenCordCount+w[1].brokenCordCount>w[2].brokenCordCount+w[3].brokenCordCount);
 for(const a of w){assert.equal(a.brokenCordCount,a.links.filter(q=>q.broken).length);assert.ok(a.links.every(q=>q.rest>=q.l&&(!q.broken||q.forceN===0&&q.breakReason&&q.peakTension>.54-1e-10)));}
 // Stronger body/real suspension alter the later landing. The old R8
 // trajectory kept both rear beads intact; that is not invariant to the
 // force path. Require physically explained venting, on whichever axle,
 // and a real surviving rear casing and actual venting in the full crash.
 assert.ok(w.slice(2).some(a=>!airCause(a)&&a.pressureKPa>160));
 // The exact axle and impact speed that open a seal depend on the altered
 // wheel trajectory. Test a fixed severity matrix; do not make a tire vent
 // solely because it hit a particular speed. observedCrash checks every tick.
 assert.ok(w.some(a=>airCause(a)&&a.punctured&&a.air<1),'110 km/h fixture still has an observed pneumatic failure');
 const severe=crashes.map(auto=>auto.gear.wheels);
 for(const wheels of severe){
  assert.ok(wheels.slice(0,2).some(a=>a.brokenCordCount>=2));
  assert.ok(wheels.slice(2).some(a=>!airCause(a)&&a.pressureKPa>160));
 }
 assert.ok(severe.filter(wheels=>wheels.some(a=>airCause(a)&&a.punctured&&a.air<1)).length>=1,
   'real high-severity impacts must show actual venting, not just predict an air leak');
 const t0=c.gear.telemetry();assert.deepEqual(t0.wheels.map(a=>a.brokenCordCount),w.map(a=>a.brokenCordCount));
 c.reset({x:0,z:0});for(const a of w){assert.equal(a.brokenCordCount,0);assert.equal(a.punctured,false);assert.equal(a.air,1);assert.equal(a.sidewallDamage,0);assert.equal(a.pressureKPa,a.compound.pressure/1000);assert.ok(a.states.every(q=>!q.beadTorn&&q.cordSet===0));assert.ok(a.links.every(q=>!q.broken&&!q.damage&&q.rest===q.l&&q.peakTension===0&&q.peakCompression===0));}
 t.diagnostic('crashed wheels: '+JSON.stringify(record));
});

// Independent positive witness at two lower speeds: same real wall and
// rolling initial state in R8 and R9, same left-front material. Neither
// synthetic removal of a cord nor an injected pneumatic flag is allowed.
test('70 and 80 km/h finite impacts actually sever front-left textile cords while the intact bead still holds air',t=>{
 for(const kmh of [70,80]){
  const c=observedCrash(kmh),fl=c.gear.wheels[0];
  assert.equal(c.sim.stats().guardHits,0);assert.ok(fl.brokenCordCount>=2);
  assert.equal(fl.brokenCordCount,fl.links.filter(q=>q.broken).length);
  assert.ok(fl.links.every(q=>q.rest>=q.l&&(!q.broken||q.forceN===0&&q.breakReason&&q.peakTension>.54-1e-10)));
  assert.ok(fl.sidewallDamage>0&&fl.sidewallDamage<1); // real, subcritical impact
  assert.ok(fl.states.every(q=>!q.beadTorn)&&!fl.punctured);
  assert.equal(fl.air,1);assert.ok(fl.pressureKPa>160);
  t.diagnostic(`${kmh} km/h FL: ${fl.brokenCordCount} ruptured cords, bead intact, ${fl.pressureKPa.toFixed(2)} kPa`);
 }
});
