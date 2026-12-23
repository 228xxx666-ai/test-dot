import test from 'node:test';
import assert from 'node:assert/strict';
import {createStructure} from '../src/structure.js';
import {createRunningGear,steeringTravel} from '../src/running-gear.js';
import {GARAGE_OPTIONS,DEFAULT_GARAGE,normalizeGarage,garagePaintHex} from '../src/garage-spec.js';
import {SURFACES} from '../src/surfaces.js';

const h=1/960,up={x:0,y:1,z:0};
function bench(config={},matter=()=>SURFACES.dry,spawn={}){
  const sim=createStructure(),gear=createRunningGear(sim,config),world={height:()=>0,normal:()=>up,surface:matter};
  sim.reset(spawn);gear.reset();
  const run=(s,input={},observe)=>{for(let i=0;i<Math.round(s/h);i++)sim.step(h,world,(_s,dt,w)=>{gear.step(dt,input,w);observe?.(dt);});};
  return {sim,gear,run};
}
function rolling(r,ms){
  // Identical laboratory rolling condition for both compounds, not a feature
  // of normal driving: the actual contact integrator performs the entire stop.
  const forward=r.sim.pose().forward;
  for(const n of r.sim.nodes){n.vx+=ms*forward.x;n.vy+=ms*forward.y;n.vz+=ms*forward.z;}
  for(const w of r.gear.wheels){w.omega=ms/.30;
    for(let i=0;i<w.states.length;i++){const {n,i:j}=w.states[i],a=j*Math.PI/8+w.angle,c=Math.cos(a),s=Math.sin(a);
      n.vx+=.288*w.omega*(c*w.forward.x-s*w.up.x);n.vy+=.288*w.omega*(c*w.forward.y-s*w.up.y);n.vz+=.288*w.omega*(c*w.forward.z-s*w.up.z);}
  }
}
function near(a,b,t=.000001){assert.ok(Math.abs(a-b)<t,`${a} vs ${b} ± ${t}`);}
const round=n=>+n.toFixed(2);
test('garage validates only known values; reset keeps the selected car, not the previous crash',()=>{
  assert.deepEqual(normalizeGarage({drive:'prototype',engine:'__proto__',tyres:'wet',color:1}),DEFAULT_GARAGE);
  assert.deepEqual(normalizeGarage(null),DEFAULT_GARAGE);
  assert.equal(new Set(GARAGE_OPTIONS.color.map(({id})=>garagePaintHex(id))).size,6);
  assert.equal(garagePaintHex('lagoon'),'#356d98');assert.equal(garagePaintHex('nonexistent'),garagePaintHex('lagoon'));
  const r=bench(),choice=normalizeGarage({drive:'rwd',engine:'sport',tyres:'drift',color:'moss'});
  r.gear.detachWheel(3);r.gear.punctureWheel(0);r.gear.setConfig(choice);r.sim.reset();r.gear.reset();
  assert.deepEqual(r.gear.config,choice);assert.ok(r.gear.wheels.every(w=>!w.punctured&&!w.detached&&!w.axleTorque));
  assert.equal(r.gear.wheels[2].pressureKPa,255);assert.equal(r.gear.steerRack,0);
});
test('full physical launches deliver torque ONLY to the selected axles, torque sums and the sedan accelerates',t=>{
  for(const [drive,frontFraction] of [['fwd',1],['rwd',0],['awd',.45]]){
    const r=bench({drive}),j=[0,0,0,0];r.run(.65);
    const start=r.sim.pose().z;
    r.run(2.6,{throttle:1},dt=>{const w=r.gear.wheels;
      near(w.reduce((s,n)=>s+n.axleTorque,0),r.gear.driveTorque);
      for(let i=0;i<4;i++)j[i]+=w[i].axleTorque*dt;
    });
    near(j[0],j[1]);near(j[2],j[3]);const sum=j.reduce((s,n)=>s+n);assert.ok(sum>1250);near((j[0]+j[1])/sum,frontFraction);
    assert.ok(r.gear.speedKmh>17&&start-r.sim.pose().z>5);assert.equal(r.sim.stats().guardHits,0);
    t.diagnostic(`${drive} in 2.6 s: ${round(r.gear.speedKmh)} km/h; front impulse ${round(100*(j[0]+j[1])/sum)}%`);
  }
});
test('torn front shaft cuts FWD, not RWD; AWD isolates the broken axle and delivers to the surviving pair',()=>{
  for(const drive of ['fwd','rwd','awd']){
    const r=bench({drive},()=>SURFACES.dry,{y:4});r.gear.detachWheel('FL');r.run(.25,{throttle:1});
    const torques=r.gear.wheels.map(w=>w.axleTorque);assert.equal(torques[0],0);assert.equal(torques[1],0);
    if(drive==='fwd')assert.deepEqual(torques,[0,0,0,0]);else {assert.ok(torques[2]>50);near(torques[2],torques[3]);}
  }
});
test('three engines differ at the tyres: full-throttle AWD launches on the same road',t=>{
  const result=[];
  for(const engine of ['touring','sport','turbo']){
    const r=bench({drive:'awd',engine});r.run(.75);
    let peak=0;const start=r.sim.pose().z;
    r.run(6,{throttle:1},()=>{peak=Math.max(peak,r.gear.engineTorque);});
    result.push([r.gear.speedKmh,start-r.sim.pose().z,peak]);assert.equal(r.sim.stats().guardHits,0);
  }
  t.diagnostic('touring/sport/turbo: [km/h at 6 s, distance m, peak crank Nm] '+JSON.stringify(result.map(tuple=>tuple.map(round))));
  for(let i=1;i<result.length;i++){assert.ok(result[i][0]>result[i-1][0]+2);assert.ok(result[i][1]>result[i-1][1]+1);assert.ok(result[i][2]>1.15*result[i-1][2]);}
});
test('actual tyre compounds change braking; each tyre still samples its own material',t=>{
  const dist=[];
  for(const tyres of ['road','drift']){
    const r=bench({drive:'rwd',tyres});r.run(.9);rolling(r,14);r.run(.12);const start=r.sim.pose().z;
    let s=0;do {r.run(.05,{brake:1});s+=.05;}while(s<5&&r.gear.speedKmh>.8);
    assert.ok(s<5);dist.push(start-r.sim.pose().z);assert.equal(r.sim.stats().guardHits,0);
  }
  t.diagnostic('road / drift dry stops from ~50 km/h: '+dist.map(round).join(' / ')+' m');
  assert.ok(dist[1]>dist[0]*1.01,`measured stopping distances ${dist}`);
  const split=bench({tyres:'drift'},x=>x<0?SURFACES.wet:SURFACES.dry);split.run(.7);
  assert.deepEqual(split.gear.wheels.map(w=>w.surface),['wet','dry','wet','dry']);
});
test('drift rear pair breaks away measurably further in the same RWD powered corner, without a yaw controller',t=>{
  const peak=[],mean=[];
  for(const tyres of ['road','drift']){
    const r=bench({drive:'rwd',engine:'sport',tyres});r.run(.9);
    for(let n=0;r.gear.speedKmh<47;n++){assert.ok(n<3000);r.run(8*h,{throttle:1});}
    let max=0,avg=0,time=0;
    r.run(1,{throttle:.4,handbrake:.3,steer:.6},dt=>{
      const w=r.gear.wheels,deg=(Math.abs(w[2].slipAngle)+Math.abs(w[3].slipAngle))*.5*180/Math.PI;
      max=Math.max(max,deg);avg+=deg*dt;time+=dt;
    });peak.push(max);mean.push(avg/time);assert.equal(r.sim.stats().guardHits,0);
  }
  t.diagnostic('mean / maximum rear slip angle, road vs drift (degrees): '+JSON.stringify([mean,peak].map(v=>v.map(round))));
  assert.ok(peak[1]>peak[0]+4);assert.ok(mean[1]>mean[0]*1.4);
});
test('acceleration does not close an already held steering rack; release centres, new input gets speed assist',t=>{
  const r=bench({drive:'awd',engine:'sport'});r.run(.75);r.run(.5,{steer:.25});
  const held=r.gear.steerRack;near(held,steeringTravel(.25,0),.00001);
  let min=held,max=held,v=0;r.run(5,{throttle:1,steer:.25},()=>{min=Math.min(min,r.gear.steerRack);max=Math.max(max,r.gear.steerRack);v=Math.max(v,r.gear.speedKmh);});
  near(min,held);near(max,held);assert.ok(v>34,`peak only ${v} km/h`);
  r.run(.42,{steer:0});near(r.gear.steerRack,0);
  const entry=r.gear.forwardSpeed;r.run(.45,{steer:-.25});assert.ok(r.gear.steerRack<0);near(Math.abs(r.gear.steerRack),steeringTravel(.25,entry),.002);
  assert.ok(Math.abs(r.gear.steerRack)<held*.85);assert.equal(r.sim.stats().guardHits,0);
  t.diagnostic(`held rack ${round(held*180/Math.PI)}° from stationary through ${round(v)} km/h; new input at ${round(entry*3.6)} km/h: ${round(r.gear.steerRack*180/Math.PI)}°`);
  for(const kph of [40,60,90]){const v=kph/3.6,old=Math.min(.52,Math.atan2(2.63*11.85,v*v+.01)+.023);
    assert.ok(steeringTravel(1,v)>old*1.14,`insufficient intentional throw at ${kph} km/h`);}
});
