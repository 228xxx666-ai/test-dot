import test from 'node:test';import assert from 'node:assert/strict';
import {createVehicle} from '../src/vehicle.js';import {createStructure} from '../src/structure.js';import {createRunningGear} from '../src/running-gear.js';
import {createPowerMechanics} from '../src/drive-mechanics.js';import {SURFACES} from '../src/surfaces.js';
const H=1/960,world={height:()=>0,normal:()=>({x:0,y:1,z:0}),surface:()=>SURFACES.dry};
const near=(x,y,e=.001)=>assert.ok(Math.abs(x-y)<e,`${x} ≠ ${y} (±${e})`);
test('mass audit: live connected graph, full symmetric tensor, rotated bind pose, 29 kg wheel loss and repair',()=>{
 const c=createVehicle({world,z:0}),t=c.telemetry().massProperties,eps=.0001;near(t.inventoryKg,1350);near(t.connectedKg,1350);near(t.disconnectedKg,0);
 assert.ok(t.tensorBodyKgM2.yy>t.tensorBodyKgM2.xx&&t.tensorBodyKgM2.xx>t.tensorBodyKgM2.zz);assert.ok(t.centerBodyM.z<0);
 c.reset({x:13,z:-27,y:3,yaw:.86});const b=c.telemetry().massProperties;
 for(const k of ['x','y','z'])near(t.centerBodyM[k],b.centerBodyM[k],eps);for(const k of Object.keys(t.tensorBodyKgM2))near(t.tensorBodyKgM2[k],b.tensorBodyKgM2[k],eps);
 c.gear.detachWheel(0);const loose=c.telemetry().massProperties;near(loose.disconnectedKg,29);near(loose.connectedKg,1321);assert.ok(loose.centerBodyM.x>t.centerBodyM.x);
 assert.ok(loose.tensorBodyKgM2.yy<t.tensorBodyKgM2.yy);const p=c.sim.parts.engine;for(const j of p.mounts)c.sim.breakBeam(j);
 // The exhaust flex joint is still a genuine load path, even after the four engine mounts have failed.
 for(let i=0;i<c.sim.beams.length;i++){const b=c.sim.beams[i],A=c.sim.nodes[b.a].part,B=c.sim.nodes[b.b].part;
  if((A==='engine'&&B==='exhaust')||(B==='engine'&&A==='exhaust'))c.sim.breakBeam(i);}
 near(c.telemetry().massProperties.disconnectedKg,214);c.reset({});near(c.telemetry().massProperties.disconnectedKg,0);
});
test('combined patch force stays on one load-sensitive friction ellipse, and slip ratio reverses sign between driving and braking',()=>{
 const c=createVehicle({world,z:0});let peakAcc=0,peakDec=0,combined=false,margin=0,rl=[1e6,0],wheelRatio=0;
 const run=(s,input,obs)=>{for(let i=0;i<Math.round(s*120);i++){c.step(1/120,input);for(const w of c.gear.wheels){
   if(w.roadLoad>300){const t=Math.hypot(w.fxLong/w.capLong,w.fyLat/w.capLat);assert.ok(t<1.00001);
    if(Math.abs(w.fxLong/w.capLong)>.25&&Math.abs(w.fyLat/w.capLat)>.16)combined=true;rl=[Math.min(rl[0],w.relaxLong),Math.max(rl[1],w.relaxLong)];
    assert.ok(w.patchN>0&&Number.isFinite(w.patch[0].x+w.patch[0].y+w.patch[0].z));obs?.(w);}}}};
 run(.8,{});run(3,{throttle:1},w=>{if(w.front)peakAcc=Math.max(peakAcc,w.slipRatio);});
 run(.90,{brake:.87,steer:.60},w=>peakDec=Math.min(peakDec,w.slipRatio));
 assert.ok(peakAcc>.035&&peakDec<-.5&&combined);assert.ok(rl[1]-rl[0]>.04);assert.equal(c.sim.stats().guardHits,0);
});
test('single hub pulse: one guide is lost before the remaining physical pins; a released wheel keeps pose/velocity and cannot transmit axle torque',()=>{
 const s=createStructure(),g=createRunningGear(s),w=g.wheels[0];s.reset();g.reset();const step=(F=0)=>s.step(H,world,(_s,dt,wld)=>{g.step(dt,{},wld);if(!w.detached)w.center.fx+=F;});
 for(let i=0;i<1200;i++)step();let partial=false,at=null;for(let i=0;i<200;i++){const vx=w.center.vx,x=w.center.x;step(i<40?-65000:0);
   if(w.members.some(a=>a.broken)&&!w.detached)partial=true;if(w.detached&&!at)at={deltaV:Math.abs(w.center.vx-vx),deltaX:Math.abs(w.center.x-x)};}
 assert.ok(partial&&at);assert.ok(at.deltaX<H*100&&at.deltaV<20);assert.ok(w.members.some(a=>a.reason&&a.failureAtS!=null));assert.equal(w.axleTorque,0);
 assert.ok(g.wheels.slice(1).every(w=>!w.detached&&w.members.every(a=>!a.broken)));
 assert.ok(g.wheels.slice(2).every(w=>w.mechanical.shaft===1)); // distant axle
 assert.ok(g.wheels[1].mechanical.shaft>0); // opposite halfshaft can feel movement of the shared transaxle
assert.equal(s.stats().guardHits,0);
});
test('radiator pinch is local, coolant mass depletes with time, heat derates an otherwise intact block',()=>{
 function thermal(pinched){const s=createStructure(),g=createRunningGear(s),thermal=createPowerMechanics(s,g);thermal.reset();
  if(pinched){for(const side of [-1,1]){const n=s.nodes[s.nearest(.67*side,.68,-2.015,'chassis')];n.z+=.24;}}
  const sample=[];for(let k=0;k<200*120;k++){g.engineTorque=145;g.forwardSpeed=12;thermal.step(1/120,1,315);
    if(k===0||k===120*30-1||k===120*180-1)sample.push({...g.mechanical});}return sample;}
 const good=thermal(false),leak=thermal(true);near(good[1].coolantL,6);assert.ok(good[2].temperatureC<110);
 assert.ok(leak[0].radiator<.2&&leak[0].coolantL>5.99&&leak[0].engine>.999);
 assert.ok(leak[1].coolantL<1&&leak[2].temperatureC>good[2].temperatureC+20&&leak[2].engine<.8);
 assert.equal(leak[2].block,1);assert.equal(leak[2].gearbox,1);
});
test('a stretched brake hose kills only its own service caliper; an arch lip rub produces equal/opposite real forces and heat',t=>{
 const sim=createStructure(),g=createRunningGear(sim);sim.reset({y:3});g.reset();const [a,b]=g.wheels;
 // Bench jack displaces one unsprung assembly vertically. No crash event,
 // damage flag, actuator override or speed threshold is used.
 for(const n of [a.center,...a.states.map(s=>s.n)])n.y-=.273;
 g.step(H,{brake:1},world);assert.equal(a.detached,false);assert.equal(a.mechanical.hoseBroken,true);assert.equal(a.brakeCapacityNm,0);
 assert.equal(b.mechanical.hoseBroken,false);near(b.brakeCapacityNm,1290);t.diagnostic('Left/right service capacity: '+[a.brakeCapacityNm,b.brakeCapacityNm].join(' / ')+' Nm');
 sim.reset({y:3});g.reset();const lip=sim.nodes[sim.parts.fenderFL.nodes[1]],shoe=a.states[16].n;
 // Move the real outer lip to a calibrated 35 mm centre-to-centre gap and
 // slide the rubber tangentially. No other component is involved.
 lip.x=shoe.x+.035;lip.y=shoe.y;lip.z=shoe.z;shoe.vz=4;
 const q0=[shoe.fx+lip.fx,shoe.fy+lip.fy,shoe.fz+lip.fz];a.hardware.archContact(H);
 assert.ok(a.mechanical.archNormalN>300&&a.mechanical.archTorqueNm>0&&a.mechanical.archHeatJ>0);near(shoe.fx+lip.fx,q0[0]);near(shoe.fy+lip.fy,q0[1]);near(shoe.fz+lip.fz,q0[2]);
 assert.ok(shoe.fz<0);t.diagnostic('Local lip normal / dissipated work this step: '+a.mechanical.archNormalN.toFixed(1)+' N / '+a.mechanical.archHeatJ.toFixed(3)+' J');
});
test('neutral production rack follows its deforming crossmember: less than 6 cm lateral departure from settled heading over 30 m without steering',t=>{
 for(const throttle of [.70,1]){
  const c=createVehicle({world,z:0});for(let i=0;i<100;i++)c.step(1/120);
  // Measure from the actual settled centre and physical course. The initial
  // yaw from gravity and asymmetric mass is neither rack steering nor drift.
  const p0=c.pose(),x0=p0.x,z0=p0.z,rx=p0.right.x,rz=p0.right.z,fx=p0.forward.x,fz=p0.forward.z;
  let longitudinal=0,lateral=0,sample=null;
  for(let i=0;i<1100&&longitudinal<30;i++){c.step(1/120,{throttle});const p=c.pose(),x=p.x-x0,z=p.z-z0;
   longitudinal=x*fx+z*fz;lateral=x*rx+z*rz;if(!sample&&longitudinal>=16)sample={x:p.x,relativeM:lateral,yaw:Math.atan2(p.forward.x,-p.forward.z)*180/Math.PI};}
  assert.ok(longitudinal>=30);assert.ok(Math.abs(sample.relativeM)<.035&&Math.abs(lateral)<.060);assert.equal(c.sim.stats().guardHits,0);
  t.diagnostic('Throttle '+throttle+'; departure from settled heading at 16/30 m: '+[sample.relativeM,lateral].map(x=>(100*x).toFixed(2)).join(' / ')+' cm; raw world X '+[sample.x,c.pose().x].map(x=>(100*x).toFixed(2)).join(' / ')+' cm');
 }
});
