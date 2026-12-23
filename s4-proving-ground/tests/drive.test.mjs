import test from 'node:test';
import assert from 'node:assert/strict';
import {createStructure} from '../src/structure.js';
import {createRunningGear,wheelSpec} from '../src/running-gear.js';

const flat={height:()=>0,grip:()=>1};
const near=(x,v,t,why)=>assert.ok(Number.isFinite(x)&&Math.abs(x-v)<=t,`${why}: got ${x}, expected ${v} ± ${t}`);
function rig(world=flat,spawn={},options={}){
  const sim=createStructure(options),gear=createRunningGear(sim);sim.reset(spawn);gear.reset();
  const ctrl={};
  function advance(seconds,input={},observe=null,external=null){
    for(let i=0;i<Math.round(seconds*60);i++)sim.step(1/60,world,(s,h,w)=>{
      gear.step(h,input,w);external?.(s,h,w);observe?.(s,gear,h);
    });
  }
  return {sim,gear,advance,p:()=>sim.pose(),t:()=>sim.stats(),ctrl};
}
function massMomentum(sim){let m=0,x=0,y=0,z=0;for(const n of sim.nodes){m+=n.mass;x+=n.mass*n.vx;y+=n.mass*n.vy;z+=n.mass*n.vz;}return {m,x,y,z};}
function avgLoads(r,seconds,input){
  const forces=[0,0,0,0];let steps=0;r.advance(seconds,input,()=>{steps++;for(let j=0;j<4;j++)forces[j]+=r.gear.wheels[j].load;});return forces.map(f=>f/steps);
}
function initialRoll(r,speed){
  // This is a laboratory initial condition, never a driving controller.
  const p=r.p(),f=p.forward;
  for(const n of r.sim.nodes){n.vx+=speed*f.x;n.vy+=speed*f.y;n.vz+=speed*f.z;}
  for(const w of r.gear.wheels){
    w.omega=speed/.30;
    for(let row=0;row<2;row++)for(let i=0;i<16;i++){
      const n=r.sim.nodes[w.tread[row][i]],a=i*Math.PI/8+w.angle,c=Math.cos(a),s=Math.sin(a);
      n.vx+=.288*w.omega*(c*w.forward.x-s*w.up.x);n.vy+=.288*w.omega*(c*w.forward.y-s*w.up.y);n.vz+=.288*w.omega*(c*w.forward.z-s*w.up.z);
    }
  }
}

test('1350 kg, four real unsprung hubs, 128 independently integrated tread masses; equilibrium supports weight',()=>{
  const r=rig();near(massMomentum(r.sim).m,1350,1e-6,'total kg');
  assert.equal(wheelSpec.treadPointCount,32);assert.equal(r.gear.tyreLinkCount,320);
  const pts=new Set();for(const w of r.gear.wheels){assert.equal(w.tread[0].length,16);assert.equal(w.tread[1].length,16);for(const n of w.tread.flat())pts.add(n);}
  assert.equal(pts.size,128);r.advance(2);
  const loads=avgLoads(r,.5,{});near(loads.reduce((x,y)=>x+y),1350*9.81,360,'N');
  assert.ok(loads[0]>loads[2]&&loads[1]>loads[3]);for(const w of r.gear.wheels){
    assert.ok(w.deflection>.008&&w.deflection<.065);assert.ok(w.pressureKPa>220&&w.pressureKPa<260);assert.ok(w.compression>.055&&w.compression<.17);
  }
  assert.ok(Math.hypot(r.p().x,r.p().z)<.05);assert.equal(r.t().guardHits,0);assert.equal(r.t().broken,0);
});

test('open throttle in air spins wheels without commanding any forward vehicle momentum',()=>{
  const r=rig(flat,{y:5},{gravity:0});r.advance(.8,{throttle:1});
  assert.equal(r.gear.wheels.filter(w=>w.grounded).length,0);
  assert.ok(r.gear.wheels[0].omega>10);const q=massMomentum(r.sim);
  near(q.z/q.m,0,.015,'airborne centre-of-mass longitudinal velocity');
  assert.equal(r.t().guardHits,0);
});

test('automatic front drive accelerates and upshifts; braking transfers vertical load forwards and stops',()=>{
  const r=rig();r.advance(1.5);const stat=avgLoads(r,.25,{});r.advance(4,{throttle:1});
  const acc=avgLoads(r,.45,{throttle:1});r.advance(2.4,{throttle:1});
  assert.ok(r.gear.speedKmh>43&&r.gear.gear>=2);const z=r.p().z;
  const brake=avgLoads(r,.55,{brake:1});r.advance(3.0,{brake:1});
  assert.ok(acc[2]+acc[3]>stat[2]+stat[3]+140);
  assert.ok(brake[0]+brake[1]>stat[0]+stat[1]+900);
  assert.ok(r.gear.speedKmh<.8);assert.ok(z-r.p().z>3&&z-r.p().z<27);
  assert.equal(r.t().broken,0);assert.equal(r.t().guardHits,0);
});

test('Ackermann steering causes right turn by contact forces and load transfer, not by yaw command',()=>{
  const r=rig();r.advance(1);r.advance(2.4,{throttle:.85});
  const startX=r.p().x;r.advance(1.35,{steer:.58,throttle:.54});
  const lateral=avgLoads(r,.52,{steer:.58,throttle:.54});
  const [FL,FR,RL,RR]=r.gear.wheels;
  assert.ok(FR.steer>FL.steer&&FL.steer>.15);near(RL.steer,0,1e-9,'rear steering');near(RR.steer,0,1e-9,'rear steering');
  assert.ok(r.p().forward.x>.3&&r.p().x>startX+2);
  assert.ok(lateral[0]+lateral[2]>lateral[1]+lateral[3]+400);
  assert.equal(r.t().broken,0);assert.equal(r.t().guardHits,0);
});

test('reverse interlock while moving; standstill selects R, torque then drives backwards',()=>{
  const r=rig();r.advance(1);r.advance(2.3,{throttle:.9});assert.ok(r.gear.forwardSpeed>3);
  r.advance(.2,{reverse:true,throttle:1});assert.ok(r.gear.gear>0);
  r.advance(2.2,{reverse:true,brake:1});assert.equal(r.gear.gear,-1);
  const z=r.p().z;r.advance(2.6,{reverse:true,throttle:.72});
  assert.ok(r.gear.forwardSpeed< -2&&r.p().z>z+2);assert.ok(r.gear.driveTorque<0);
});

test('surface grip changes braking distance from the same 36 km/h measured initial condition',()=>{
  function stopping(mu){const r=rig({height:()=>0,grip:()=>mu});r.advance(1.5);const z=r.p().z;initialRoll(r,10);
    let time=0;while(time<6){r.advance(1/60,{brake:1});time+=1/60;if(time>.2&&Math.abs(r.gear.forwardSpeed)<.15)break;}
    assert.ok(time<6);return z-r.p().z;}
  const dry=stopping(1),slippery=stopping(.43);assert.ok(slippery>dry*1.35,`dry ${dry}, slippery ${slippery}`);
});

test('asymmetric road bump compresses the struck wheel independently; ordinary driving keeps the assembly intact',()=>{
  function height(x,z){if(x<.32||z> -4||z< -6)return 0;return .12*Math.sin((-4-z)*Math.PI/2)**2;}
  function normal(x,z){const d=.005,t=(height(x,z+d)-height(x,z-d))/(2*d),a=1/Math.hypot(1,t);return {x:0,y:a,z:-t*a};}
  const r=rig({height,normal});r.advance(1.5);let maxDifference=0;
  r.advance(3.05,{throttle:.85},()=>{const [l,q]=r.gear.wheels;maxDifference=Math.max(maxDifference,Math.abs(q.compression-l.compression));});
  assert.ok(maxDifference>.045,`${maxDifference} m`);assert.equal(r.gear.wheels.filter(w=>w.detached).length,0);
  assert.equal(r.t().broken,0);assert.equal(r.t().guardHits,0);
});

test('puncture changes shared pressure / loaded shape; reset restores inflation and control state',()=>{
  const r=rig();r.advance(1.5);const fl=r.gear.wheels[0],initial=fl.center.y;
  r.gear.punctureWheel('FL');r.advance(2);
  assert.ok(fl.punctured&&fl.pressureKPa<75);assert.ok(fl.center.y<initial-.008);assert.ok(fl.deflection>.04);
  r.sim.reset({x:4,z:11,yaw:.7});r.gear.reset();r.advance(1.5);
  assert.equal(fl.punctured,false);assert.ok(fl.pressureKPa>220);near(r.p().x,4,.075,'reset x');near(r.p().z,11,.075,'reset z');assert.equal(r.t().guardHits,0);
});

test('a finite asymmetric impact tears an upright; detached hub continues as a colliding assembly',()=>{
  const r=rig();r.advance(1.2);const w=r.gear.wheels[0];
  // Deterministic wheel-rig impulse, 65 kN for ≤41 ms, removed as soon as the
  // suspension tears. Nothing here sets axleDamage, wheel position or speed.
  let t=0;r.advance(.31,{},null,(_s,h)=>{if(t<.041&&!w.detached)w.center.fx-=65000;t+=h;});
  assert.ok(w.detached);assert.ok(Math.abs(w.center.x-r.p().x)>.90);
  assert.ok(r.gear.wheels.slice(1).every(q=>!q.detached));
  assert.equal(r.t().guardHits,0);assert.equal(w.springLoad,0);assert.ok(r.sim.nodes[w.tread[0][0]].mass>0);
});

test('losing the actual engine mounts cuts wheel torque; no synthetic acceleration remains',()=>{
  const r=rig();r.advance(1.4);
  for(const i of r.sim.parts.engine.mounts)r.sim.breakBeam(i);
  assert.equal(r.sim.parts.engine.detached,true);r.advance(1.2,{throttle:1});
  assert.equal(r.gear.engineConnected,false);assert.equal(r.gear.driveTorque,0);assert.ok(r.gear.speedKmh<1);
});
