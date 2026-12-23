import test from 'node:test';import assert from 'node:assert/strict';import {createPresentation} from '../src/presentation.js';
function rig(){let t=0;const xyz=(x=0,y=0,z=0)=>({x,y,z}),basis=()=>({right:xyz(1),up:xyz(0,1),forward:xyz(0,0,-1)});const n={id:'fixture',...xyz()},w={hub:0,center:n,...basis(),angle:0,links:[{a:n,b:n}]};const pose={...xyz(),...basis(),velocity:xyz(0,0,-25)};
 const car={clock:0,gear:{wheels:[w],steerRack:0,speedKmh:90,rpm:1800,forwardSpeed:25},sim:{nodes:[n],beams:[]},pose:()=>pose};
 function set(now){t=now;car.clock=now;pose.z=n.z=-25*t;w.angle=t*80;car.gear.steerRack=.1*t;}
 return {n,w,car,pose,set};}
for(const [label,cadence] of [['60Hz',[1/60]],['90Hz',[1/90]],['144Hz',[1/144]],['mixed',[.0071,.0189,.0065,.0123,.0215]]]){
 test('continuous '+label+' renders the correct travelled distance with bounded latency',()=>{const r=rig(),d=createPresentation(r.car),h=1/120;let t=0,it=0,acc=0,samples=0,duplicates=0,last=null,errorSq=0;
 for(;t<2.1;it++){const dt=cadence[it%cadence.length];t+=dt;acc+=dt;while(acc>=h-1e-14){d.beforeStep();r.set(r.car.clock+h);acc-=h;}const p=d.sample(acc/h);
  if(t>2*h){const err=p.z+25*(t-h);errorSq+=err*err;samples++;if(last===p.z)duplicates++;assert.ok(Math.abs((r.car.clock-d.clock)-h*(1-d.alpha))<1e-8);
   assert.ok(Math.abs(d.view.gear.wheels[0].angle-80*d.clock)<1e-8);assert.ok(Math.abs(d.view.gear.steerRack-.1*d.clock)<1e-8);}
  assert.equal(d.view.sim.nodes[0].z,p.z);assert.ok(r.n.z===-25*r.car.clock);assert.equal(r.w.angle,80*r.car.clock);last=p.z;
 }assert.ok(Math.sqrt(errorSq/samples)<1e-10);assert.equal(duplicates,0);
 });}
test('reset/spawn cannot draw a previous frame across the map; observer never mutates physics',()=>{const r=rig(),d=createPresentation(r.car);r.set(1);d.sync();r.pose.x=r.n.x=44;d.sync();d.sample(.1);assert.equal(d.pose().x,44);assert.equal(d.view.sim.nodes[0].x,44);
 d.beforeStep();r.pose.x=r.n.x=64;d.sample(.5);assert.equal(d.pose().x,54);assert.equal(r.n.x,64);assert.notEqual(d.view.sim.nodes[0],r.n);assert.equal(d.view.gear.wheels[0].links[0].a,d.view.sim.nodes[0]);});
