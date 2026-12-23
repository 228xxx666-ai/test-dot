import test from 'node:test';
import assert from 'node:assert/strict';
import {createStructure} from '../src/structure.js';
import {createRunningGear} from '../src/running-gear.js';
import {SURFACES,surfaceOf} from '../src/surfaces.js';

const h=1/960,upright={x:0,y:1,z:0};
const mean=a=>a.reduce((s,n)=>s+n,0)/a.length;
const rms=a=>Math.sqrt(mean(a.map(n=>n*n)));
function bench(initial='dry'){
 const s=createStructure(),g=createRunningGear(s);
 let sample=(x,z)=>SURFACES[initial],scalarCalls=0;
 const world={height:()=>0,normal:()=>upright,surface:(x,z)=>sample(x,z),
   grip(){scalarCalls++;return .31;}}; // must not multiply a valid material by a legacy scalar
 const tick=(controls={},count=8,watch)=>{for(let i=0;i<count;i++)s.step(h,world,(_s,dt,w)=>{g.step(dt,controls,w);watch?.();});};
 const clock=(secs,cmd,watch)=>{for(let i=0;i<Math.round(secs/(8*h));i++)tick(typeof cmd==='function'?cmd(i*8*h):cmd,8,watch);};
 const accelerate=(kmh)=>{for(let i=0;i<3600;i++){if(g.speedKmh>=kmh)return;tick({throttle:1});}assert.fail('could not reach requested entry speed');};
 clock(1.05,{});return{s,g,tick,clock,accelerate,surface:fn=>sample=fn,scalar:()=>scalarCalls};
}
const speedHold=(g,kmh)=>{let integral=.20;
 return ()=>{const e=kmh/3.6-g.forwardSpeed;integral=Math.min(.99,Math.max(0,integral+e*.003));return Math.min(1,Math.max(0,integral+e*.45));};};
test('four physical ground laws: equal entry speed, genuine brake command, no duplicated grip multiplier',()=>{
 assert.deepEqual(Object.keys(SURFACES),['dry','wet','gravel','grass']);
 assert.equal(surfaceOf({surface:()=> 'grass'},0,0),SURFACES.grass);
 const stops=[];
 for(const m of Object.values(SURFACES)){
  const r=bench();r.accelerate(45);r.surface(()=>m);
  const start=r.s.pose().z;
  for(let i=0;i<1400;i++){r.tick({brake:1});if(i>20&&r.g.speedKmh<1)break;}
  assert.ok(r.g.speedKmh<1,'stopped on '+m.id);assert.equal(r.s.stats().guardHits,0);
  assert.equal(r.scalar(),0);assert.ok(r.g.wheels.every(w=>w.surface===m.id));
  stops.push(start-r.s.pose().z);
 }
 assert.ok(stops[0]>7&&stops[0]<14,`dry distance ${stops}`);
 assert.ok(stops[1]>1.24*stops[0]&&stops[2]>1.05*stops[1]&&stops[3]>1.3*stops[2],`surface distances ${stops}`);
});
test('inflated flexible belt rolls past the old speed barrier without corrugating a flat road',()=>{
 const r=bench();r.accelerate(65);const hold=speedHold(r.g,65);r.clock(2.5,()=>({throttle:hold()}));
 const loads=[],body=[],hub=[],loadSum=[];
 r.clock(1,()=>({throttle:hold()}),()=>{const a=r.g.wheels;loads.push(a[0].load);body.push(r.s.pose().velocity.y);hub.push(a[0].center.vy);loadSum.push(a.reduce((n,w)=>n+w.load,0));});
 const avg=mean(loads),ratio=rms(loads.map(x=>x-avg))/avg;
 assert.ok(ratio<.075,`flat-road FL normal-load coefficient of variation ${ratio}`);
 assert.ok(rms(hub)<.018,`flat-road hub vertical speed RMS ${rms(hub)} m/s`);
 assert.ok(Math.abs(mean(loadSum)-1350*9.81)<400);assert.ok(rms(body)<.015);
 r.accelerate(105);assert.ok(r.g.wheels.every(w=>!w.punctured&&!w.detached));
 assert.equal(r.s.stats().broken,0);assert.equal(r.s.stats().guardHits,0);
});
test('small dry slalom retains the rear axle, while a locked rear axle really can slide',()=>{
 const r=bench();r.accelerate(48);const hold=speedHold(r.g,48);
 r.clock(2,()=>({throttle:hold()}));let maxR=0,pos=false,neg=false,yaw=0,last=null;
 r.clock(6,t=>({steer:.35*Math.sin(2*Math.PI*t*.35),throttle:hold()}),()=>{
   const p=r.s.pose(),a=Math.atan2(p.forward.x,-p.forward.z);if(last!==null){yaw+=(a-last)/h*.0025;pos||=yaw>.08;neg||=yaw<-.08;}last=a;yaw*=.9975;
   maxR=Math.max(maxR,...r.g.wheels.slice(2).map(w=>Math.abs(w.slipAngle)*180/Math.PI));
 });
 assert.ok(pos&&neg,'both physical yaw directions in the weave');assert.ok(maxR<5,`rear slip angle ${maxR} degrees`);
 let rearSkid=0,rearSpeed=0;
 r.clock(1.15,{steer:.58,handbrake:1},()=>{for(const w of r.g.wheels.slice(2)){rearSkid=Math.max(rearSkid,w.skid);rearSpeed=Math.max(rearSpeed,w.slip);}});
 assert.ok(rearSkid>.75&&rearSpeed>3,`braked rear wheels: skid ${rearSkid}, slip ${rearSpeed} m/s`);
 assert.equal(r.s.stats().guardHits,0);
});
