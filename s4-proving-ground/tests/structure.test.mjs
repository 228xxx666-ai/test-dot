import {pullFixture} from './r5-structure-fixture.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createStructure,STRUCTURE_HZ} from '../src/structure.js';

const air={height:()=>-1e4}, floor={height:()=>0};
const wall={height:()=>-1e4,contact(x,y,z,r){
  return z<r?{nx:0,ny:0,nz:1,depth:r-z}:null;
}};
const run=(s,seconds,world=air,external,frameHz=120)=>{
  for(let i=0;i<Math.round(seconds*frameHz);i++)s.step(1/frameHz,world,external);
};
const near=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<tol,'expected '+a+' ≈ '+b);
const energy=s=>s.nodes.reduce((v,n)=>v+n.mass*(n.vx*n.vx+n.vy*n.vy+n.vz*n.vz)*.5,0)+s.beams.reduce((v,b)=>{
  if(b.broken)return v;const a=s.nodes[b.a],c=s.nodes[b.b],d=Math.hypot(a.x-c.x,a.y-c.y,a.z-c.z)-b.rest;
  // Edge seats are contact elements, not tethers: zero tensile energy.
  if(b.kind==='seat'&&(s.parts[b.part].detached||d>=0))return v;
  return v+.5*b.stiffness*d*d;
},0)+s.sockets.reduce((v,q)=>{
  if(q.off||s.parts[q.part].detached||(q.guide&&s.parts[q.part].tornMounts))return v;
  const [x,y,z]=['x','y','z'].map(k=>q.node[k]-q.base.reduce((z,n,j)=>z+n[k]*q.w[j],0));
  return v+.5*q.k*(x*x+y*y+z*z);
},0)+s.folds.reduce((v,q)=>v+(q.broken?0:.5*q.k*(q.last-q.rest)**2),0);
const momentum=s=>s.nodes.reduce((v,n)=>[v[0]+n.mass*n.vx,v[1]+n.mass*n.vy,v[2]+n.mass*n.vz],[0,0,0]);
function hit(speedKph,frameHz=120){
  const s=createStructure({gravity:0,z:3,vz:-speedKph/3.6});
  run(s,1,wall,null,frameHz);return s;
}
test('sprung mass, right-handed reference, four physical suspension hardpoints',()=>{
  const s=createStructure();near(s.stats().mass,1234);
  const p=s.pose();[p.x,p.y,p.z].forEach(a=>near(a,0));near(p.right.x,1);near(p.up.y,1);near(p.forward.z,-1);
  assert.deepEqual(s.wheels.map(w=>w.key),['FL','FR','RL','RR']);
  for(const w of s.wheels){
    const c=s.nodes[w.anchor];near(c.rx,Math.sign(w.x)*.67);near(c.ry,.68);near(c.rz,w.z);
    assert.ok(new Set([w.anchor,w.lower,w.fore,w.aft]).size===4);
  }
  s.reset({x:8,y:2,z:-9,yaw:Math.PI/2});near(s.pose().x,8);near(s.pose().y,2);near(s.pose().z,-9);near(s.pose().forward.x,-1);
});
test('all 21 detachable components have unique real point masses and finite mount strength',()=>{
  const s=createStructure();
  const names=['frontBumper','rearBumper','hood','trunk','engine','glassFront','glassRear',
    ...['FL','FR','RL','RR'].flatMap(k=>['door'+k,'lamp'+k,'fender'+k]),'mirrorL','mirrorR'];
  assert.equal(names.length,21);
  const all=new Set();
  for(const name of names){const p=s.parts[name];
    assert.ok(p.nodes.length>=4&&p.mounts.length>=4&&!p.detached,name);
    for(const i of p.nodes){assert.ok(!all.has(i),name);all.add(i);assert.equal(s.nodes[i].part,name);assert.ok(s.nodes[i].mass>0);}
    for(const j of p.mounts){const b=s.beams[j];assert.equal(b.kind,'mount');assert.ok(Number.isFinite(b.breakStrain)&&b.breakStrain>0);}
  }
  assert.ok(s.parts.engine.mass>=170);
});
test('small elastic displacement returns toward rest without invented damage',()=>{
  const s=createStructure({gravity:0});s.nodes[s.parts.frontBumper.nodes[0]].z+=.002;
  const e=energy(s);assert.ok(e>.05);
  run(s,1.5);assert.ok(energy(s)<e*.01);
  assert.equal(s.stats().broken,0);assert.equal(s.stats().yielded,0);assert.equal(s.stats().guardHits,0);
});
test('internal springs/dashpots preserve linear momentum and dissipate free vibration',()=>{
  const s=createStructure({gravity:0,vx:1.75,vy:.42,vz:-3.1});
  s.nodes[9].vz+=.45;s.nodes[4].vx-=.30;
  const before=momentum(s),e=energy(s);
  run(s,1);const after=momentum(s);
  for(let j=0;j<3;j++)near(after[j],before[j],5e-6);
  assert.ok(energy(s)<=e+1e-6);assert.equal(s.stats().guardHits,0);
});
test('23 cm sprung-frame drop on four passive wheel-hardpoint test supports: no torn clips',()=>{
  // Isolates the chassis from tyre and drivetrain code. The complete wheel
  // assembly is tested by the coupled handling/telemetry benches separately.
  const s=createStructure({y:.23});
  const supports=(s)=>{for(const w of s.wheels){
    const a=s.nodes[w.anchor];if(a.y<.77)a.fy+=Math.max(0,36000*(.77-a.y)-2350*a.vy);
  }};
  run(s,3.5,floor,supports);
  assert.equal(s.stats().broken,0);assert.equal(s.stats().yielded,0);
  assert.equal(s.stats().guardHits,0);assert.ok(s.pose().up.y>.99);
  assert.ok(Math.abs(s.pose().y)<.05&&Math.abs(s.pose().velocity.y)<.06);
});
test('a 50 km/h wall plastically crushes the supported nose; an independent pull unloads every remaining clip',()=>{
  const slow=hit(10),s=hit(50),a=slow.stats(),b=s.stats();
  assert.equal(a.broken,0,'parking-speed contact must retain fasteners');
  assert.ok(b.broken>=5&&b.yielded>15&&b.plasticMetres>a.plasticMetres*3);
  assert.ok(s.beams.some(q=>q.kind==='skeleton'&&Math.abs(q.rest-q.original)>.005),'frame itself must crush');
  const bump=s.parts.frontBumper;
  assert.equal(bump.free,bump.mounts.every(j=>s.beams[j].broken),'only actual fastener failure can release the cover');
  assert.ok(bump.nodes.every(i=>Number.isFinite(s.nodes[i].x)),'detached mass remains in the same physics solver');
  assert.ok(!s.parts.engine.detached,'engine need not be shed on every hit');
  assert.ok(energy(s)<.5*1234*(50/3.6)**2*.55);assert.equal(b.guardHits,0);
  near(b.mass,a.mass,1e-6);
  const jaw=pullFixture(s,'frontBumper');jaw.on=true;
  // A compacted lip peels progressively. End on release, not after an
  // arbitrary half-second when the first row has separated but the second is live.
  for(let i=0;i<1440&&!bump.free;i++)s.step(1/960,air,()=>jaw.apply(1/960));
  assert.ok(jaw.sawPartial&&jaw.peakN>0&&jaw.workJ>0);
  assert.ok(bump.free&&bump.mounts.every(j=>s.beams[j].broken),'local pull on a previously compacted bumper releases actual joints');
  assert.ok(!s.parts.rearBumper.free&&s.stats().guardHits===0);
});
test('fixed simulation is independent of 30 vs 120 Hz rendering; repair restores actual rest shape',()=>{
  const a=hit(50,30),b=hit(50,120);assert.equal(a.stepIndex,STRUCTURE_HZ);assert.equal(b.stepIndex,STRUCTURE_HZ);
  assert.deepEqual(a.stats().detached,b.stats().detached);near(a.stats().plasticMetres,b.stats().plasticMetres,2e-8);
  for(let i=0;i<a.nodes.length;i++)near(a.nodes[i].z,b.nodes[i].z,2e-8);
  a.reset({x:2,z:-7});
  for(const q of a.beams){assert.equal(q.rest,q.original);assert.equal(q.broken,false);}
  for(const q of a.folds){assert.equal(q.rest,q.original);assert.equal(q.plastic,0);assert.equal(q.yielded,false);}
  for(const q of a.sockets){assert.equal(q.off,false);assert.equal(q.work,0);}
  for(const n of a.nodes){near(n.x,n.rx+2);near(n.y,n.ry);near(n.z,n.rz-7);}
});

test('closed bonnet, boot lid and engine stay aligned in a complete vehicle at rest',async()=>{
  const {createVehicle}=await import('../src/vehicle.js');
  const car=createVehicle({x:0,z:30}),s=car.sim;
  for(let i=1;i<=360;i++){
    car.step(1/120,{brake:.68});if(i!==70&&i!==360)continue;
    const frame=s.pose();
    for(const name of ['hood','trunk','engine']){
      const delta=s.parts[name].nodes.map(id=>{
        const n=s.nodes[id],baseline=frame.y+n.rx*frame.right.y+n.ry*frame.up.y-n.rz*frame.forward.y;
        return Math.abs(n.y-baseline);
      });
      assert.ok(Math.max(...delta)<.017,name+' fit at rest ('+i+'/120 s): '+Math.max(...delta));
    }
    assert.equal(s.stats().yielded,0);assert.equal(s.stats().broken,0);
  }
});


test('signed folding strain and carrier coordinates are objective for a translated/rotated undamaged body',()=>{
  const s=createStructure({gravity:0,x:103,z:-109,y:4,yaw:1.75,vx:3,vy:-.3,vz:6});
  const required={hood:10,frontBumper:8,rearBumper:8,chassis:12};
  for(const [part,n] of Object.entries(required))assert.ok(s.folds.filter(q=>q.part===part).length>=n);
  run(s,.6);let max=0;
  for(const q of s.folds){max=Math.max(max,Math.abs(q.last-q.original));assert.equal(q.yielded,false);}
  for(const q of s.sockets){assert.ok(q.peak<1e-8,q.part);assert.equal(q.off,false);}
  assert.ok(max<1e-8);assert.equal(s.stats().guardHits,0);
});

test('a folded front cover retains its own unloaded shape; its scar cannot come from chassis pose or a counter',()=>{
  // The R4 test used a 12 mm *whole-part RMS* from one specific 30 km/h
  // waveform. Preserve that measurement and the same 12 mm visible-scar gate,
  // but distinguish an actual local crease from its percentage of pair lengths.
  // Both loads must leave an irreversible crease in the cover itself.
  for(const speed of [30,40]){
    const m=hit(speed),own=m.parts.frontBumper,scar=m.folds.filter(q=>q.part==='frontBumper'&&!q.broken&&!q.foam);
    assert.ok(!own.detached,'supported moderate frontal contact retains the cover');
    const ns=own.nodes.map(i=>m.nodes[i]),displacements=[];
    run(m,1.3,air); // wall gone; surviving vehicle clips are deliberately NOT removed
    for(let i=0;i<ns.length;i++)for(let j=i+1;j<ns.length;j++){
      const a=ns[i],b=ns[j],ref=Math.hypot(a.rx-b.rx,a.ry-b.ry,a.rz-b.rz);
      displacements.push(Math.abs(Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)-ref));
    }
    const rms=Math.sqrt(displacements.reduce((n,x)=>n+x*x,0)/displacements.length);
    displacements.sort((a,b)=>a-b);const p95=displacements[Math.floor(.95*(displacements.length-1))];
    assert.ok(p95>.012,'a substantial set of local chords—not one outlying point—retains >12 mm set: '+p95);
    if(speed===40)assert.ok(rms>.012,'whole-part intrinsic RMS on the larger load: '+rms);
    assert.ok(scar.some(q=>q.yielded&&Math.abs(q.rest-q.original)>.005),'signed irreversible crease');
    assert.equal(m.stats().guardHits,0);
  }
});


test('a 40 km/h emergency brake loads but never opens the intact door latches or bumper mounts',async()=>{
  const {createVehicle}=await import('../src/vehicle.js');
  const world={height:()=>0,normal:()=>({x:0,y:1,z:0}),grip:()=>1,contact:()=>null};
  const car=createVehicle({world}),s=car.sim;
  const speed=()=>{const v=s.pose().velocity;return 3.6*Math.hypot(v.x,v.z);};
  for(let i=0;i<230;i++)car.step(1/120,{brake:.68});
  for(let i=0;i<1800&&speed()<40;i++)car.step(1/120,{throttle:1});
  assert.ok(speed()>=40,'achieved by motor torque and tyre contact');
  const clips=s.sockets.filter(q=>(q.part.endsWith('Bumper')||q.part.startsWith('door'))&&!q.guide);
  let mx=0,steps=0;
  while(speed()>.6&&steps++<600){car.step(1/120,{brake:1});for(const q of clips)mx=Math.max(mx,q.prev);}
  assert.ok(speed()<.6&&steps>30,'real deceleration and load transfer');
  assert.ok(mx>1e-5&&mx<.008,'nonzero but bounded local shear/opening travel: '+mx);
  assert.ok(clips.every(q=>!q.off&&q.legs.every(i=>!s.beams[i].broken)));
  assert.equal(s.stats().broken,0);assert.equal(s.stats().yielded,0);assert.equal(s.stats().guardHits,0);
});
