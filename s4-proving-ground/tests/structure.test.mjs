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
},0);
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
test('a direct 50 km/h wall impact plastically crushes the truss, breaks local bumper bolts, and dissipates energy',()=>{
  const slow=hit(10),s=hit(50),a=slow.stats(),b=s.stats();
  assert.equal(a.broken,0,'parking-speed contact must retain fasteners');
  assert.ok(b.broken>=5&&b.yielded>15&&b.plasticMetres>a.plasticMetres*3);
  assert.ok(s.beams.some(q=>q.kind==='skeleton'&&Math.abs(q.rest-q.original)>.005),'frame itself must crush');
  const bump=s.parts.frontBumper;
  assert.ok(bump.detached&&bump.mounts.every(j=>s.beams[j].broken),'bumper should tear off at local mounts');
  assert.ok(bump.nodes.every(i=>Number.isFinite(s.nodes[i].x)),'detached mass remains in the same physics solver');
  assert.ok(!s.parts.engine.detached,'engine need not be shed on every hit');
  assert.ok(energy(s)<.5*1234*(50/3.6)**2*.55);assert.equal(b.guardHits,0);
  near(b.mass,a.mass,1e-6);
});
test('fixed simulation is independent of 30 vs 120 Hz rendering; repair restores actual rest shape',()=>{
  const a=hit(50,30),b=hit(50,120);assert.equal(a.stepIndex,STRUCTURE_HZ);assert.equal(b.stepIndex,STRUCTURE_HZ);
  assert.deepEqual(a.stats().detached,b.stats().detached);near(a.stats().plasticMetres,b.stats().plasticMetres,2e-8);
  for(let i=0;i<a.nodes.length;i++)near(a.nodes[i].z,b.nodes[i].z,2e-8);
  a.reset({x:2,z:-7});
  for(const q of a.beams){assert.equal(q.rest,q.original);assert.equal(q.broken,false);}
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
