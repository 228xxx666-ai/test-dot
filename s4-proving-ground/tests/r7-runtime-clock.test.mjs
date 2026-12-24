import test from 'node:test';
import assert from 'node:assert/strict';
import {createFixedClock,CONTROL_DT as H} from '../src/fixed-clock.js';
import {createFrameMeter} from '../src/frame-meter.js';
import {createPedals} from '../src/pedals.js';
import {createFleet} from '../src/fleet.js';
import {createPresentation} from '../src/presentation.js';

function fake(){let ms=0;return {clock:createFixedClock(()=>ms),spend:n=>ms+=n};}
function near(a,b,epsilon=1e-8){assert.ok(Math.abs(a-b)<epsilon,`${a} vs ${b}`);}
test('cheap work takes every fixed tick across 30/60/144-Hz displays, jitter, and slow motion',()=>{
 for(const rate of [1,.25]){
  const h=fake(),c=h.clock;let n=0,wall=0;
  for(let i=0;i<1200;i++){
   const dt=[1/30,1/60,1/144,1/90,.04,.019][i%6];wall+=dt;
   const it=c.advance(dt,rate,actual=>{assert.equal(actual,H);n++;h.spend(2.4);});
   assert.equal(c.metrics.run,it);assert.equal(c.metrics.queued,0);assert.ok(c.alpha>=0&&c.alpha<1);
  }
  assert.equal(c.metrics.droppedTicks,0);assert.equal(c.metrics.limitedFrames,0);
  near(n*H+c.alpha*H,wall*rate);
 }
});
test('a slow renderer alone does not force low simulation quality or activate the CPU guard',()=>{
 const h=fake(),c=h.clock;let n=0;
 for(let i=0;i<200;i++){
  // 12.5 true FPS. A 4-ms control tick represents less than half the frame.
  // Its entire affordable 9- or 10-tick batch still runs despite exceeding 20 ms.
  c.advance(.08,1,dt=>{n++;h.spend(4.0);});
 }
 near(n*H,16);assert.equal(c.metrics.queued,0);assert.equal(c.metrics.droppedTicks,0);assert.equal(c.metrics.limitedFrames,0);
 // A 450 ms graphics/OS delay already hits the original 115 ms admission cap.
 // An expensive but minority CPU share must not consume only a 20 ms slice.
 c.reset();assert.equal(c.advance(.45,1,()=>h.spend(9)),13);assert.equal(c.metrics.limited,false);
 near(c.metrics.admissionLostS,.335);
});
test('a slow collision does not create unlimited catch-up: count lost time, keep fractional interpolation, and recover immediately',()=>{
 const h=fake(),c=h.clock,m=createFrameMeter();
 let ticks=0,real=0,admitted=0;
 for(let i=0;i<100;i++){
  const interval=i===0?.0802:.1003;real+=interval;admitted+=interval;
  const n=c.advance(interval,1,dt=>{assert.equal(dt,H);h.spend(11);ticks++;});
  assert.equal(n,i===0?2:3,'two or three true expensive control ticks, not a 120–160 ms stall');
  assert.equal(c.metrics.queued,2);assert.ok(c.metrics.limited);
  assert.ok(c.alpha<1&&c.alpha>=0);
  near(admitted,(ticks+c.metrics.queued+c.metrics.droppedTicks+c.alpha)*H);
  m.sample(interval*1000,n*11,3,n,1,true);
 }
 assert.equal(c.metrics.limitedFrames,100);
 assert.ok(m.value.simSecondsPerWallSecond<.27);assert.ok(m.value.fps<10.1);
 const lost=c.metrics.droppedTicks,rec=c.advance(.011,1,()=>h.spend(1.1));
 assert.ok(rec>=3&&rec<=4);ticks+=rec;real+=.011;
 assert.equal(c.metrics.queued,0);assert.equal(c.metrics.droppedTicks,lost);assert.equal(c.metrics.limited,false);
 near(real,(ticks+c.alpha+lost)*H);
});
test('a single preempted long tick yields promptly; pause/resume clears all debt; long suspension loss is separately reported',()=>{
 const h=fake(),c=h.clock;let i=0;
 assert.equal(c.advance(.115,1,()=>h.spend(++i===1?52:1)),1);assert.ok(c.metrics.droppedTicks>0);assert.equal(c.metrics.queued,2);
 const lost=c.metrics.droppedTicks;c.reset();assert.equal(c.alpha,0);assert.equal(c.metrics.queued,0);
 // A 240 Hz display after resuming must not run a stale drive tick.
 assert.equal(c.advance(H/2,1,()=>h.spend(2)),0);assert.equal(c.alpha,.5);
 assert.equal(c.advance(H/2,1,()=>h.spend(2)),1);assert.equal(c.metrics.droppedTicks,lost);c.reset();
 const ticks=c.advance(.50,.25,()=>h.spend(1));assert.equal(ticks,3);near(c.metrics.admissionLostS,(.5-.115)*.25);
 near((ticks+c.alpha)*H,.115*.25);
});
test('equal executed driver ticks give identical real material positions, forces, clocks and pedal inputs even under a severe collision budget',()=>{
 const soft=fake(),clock=soft.clock;
 const init=()=>{const f=createFleet({beforeStep:e=>e.d.beforeStep()}),a=f.spawn({}, {x:-32,z:20}),b=f.spawn({}, {x:-32,z:14},{activate:false});
  for(const e of f.entries)e.d=createPresentation(e.car);
  return {f,a,b,p:createPedals()};};
 const L=init(),R=init();
 let tick=0,metered=0,lastD=0;
 const step=(g,n)=>{
   const car=g.a.car,v=car.pose().velocity,r={throttle:n>=185?1:0};
   g.f.step(H,g.p.update(H,r,car.gear.forwardSpeed,car.gear.gear,Math.hypot(v.x,v.z)),true);
 };
 // Equal work through the actual integration path, not two copies of a mock solver.
 // Use the clock on one side only; both the overloaded interval and recovery are continuous.
 for(let frame=0;frame<210;frame++){
  const low=frame>=185,wall=low?1/60:[.032,.073,.051][frame%3];
  const n=clock.advance(wall,1,()=>{step(L,tick++);soft.spend(low?1:11.5);});
  metered+=n;
  const p=L.a.d.sample(clock.alpha),c=L.a.car;
  assert.ok(Number.isFinite(p.z));assert.ok(L.a.d.clock+1e-11>=lastD);assert.ok(L.a.d.clock<=c.clock+1e-11);lastD=L.a.d.clock;
 }
 const N=tick;for(let i=0;i<N;i++)step(R,i);
 assert.equal(metered,N);assert.equal(clock.metrics.droppedTicks>0,true);
 assert.equal(L.f.stats().steps,8*N);assert.ok(L.f.stats().impulses>0,'must include a real peer impact');
 assert.equal(L.f.stats().impulses,R.f.stats().impulses);
 for(const [a,b] of [[L.a,R.a],[L.b,R.b]]){
  assert.equal(a.car.sim.stepIndex,b.car.sim.stepIndex);assert.equal(a.car.clock,b.car.clock);
  assert.equal(a.car.sim.stats().guardHits,0);
  for(let i=0;i<a.car.sim.nodes.length;i++)for(const k of ['x','y','z','vx','vy','vz','fx','fy','fz'])assert.equal(a.car.sim.nodes[i][k],b.car.sim.nodes[i][k]);
  for(let i=0;i<a.car.sim.beams.length;i++)for(const k of ['rest','broken','damage'])assert.equal(a.car.sim.beams[i][k],b.car.sim.beams[i][k]);
  assert.deepEqual(a.car.controls,b.car.controls);
 }
});
