import test from 'node:test';
import assert from 'node:assert/strict';
import {boxesOverlap,trafficBounds,trafficCounters,createTrafficSkin,prepareTrafficSkin,solveTrafficPair} from '../src/fleet-contacts.js';

const h=1/480;
const mass=(x,y,z,r=.01)=>({x,y,z,vx:0,vy:0,vz:0,mass:1,invMass:1,radius:r});
function shell(groups){
 const nodes=[],panes={front:{open:false}};
 for(const g of groups)for(const {n} of g.points){n.id=nodes.length;nodes.push(n);}
 const car={sim:{nodes,materialIslandByNode:new Int32Array(nodes.length)},glass:{panes},contacts:{groups}};
 return {car,skin:createTrafficSkin(car)};
}
const group=(name,ns,faces=[],pane=null)=>({name,points:ns.map(n=>({n})),faces,pane});
function pass(a,b){const stats=trafficCounters();prepareTrafficSkin(a.skin,h);prepareTrafficSkin(b.skin,h);solveTrafficPair(a.skin,b.skin,h,stats);return stats;}
function side(stopAt=0){
 const ns=[],fs=[];let last;
 for(let i=0;i<=stopAt;i++){
  const x=i===stopAt?0:5+i,tri=[mass(x,0,0),mass(x+1,0,0),mass(x,1,0)];
  ns.push(...tri);last={a:tri[0],b:tri[1],c:tri[2],e1:{broken:false},pane:'front'};fs.push(last);
 }
 return {target:shell([group('panel',ns,fs)]),face:last};
}
test('speculative real triangle is hit even beyond two mask words, with equal and opposite local momentum',()=>{
 const n=mass(.3,.3,.12,.04),a=shell([group('point',[n])]),{target:b,face}=side(70);n.vz=-50;
 const j=pass(a,b);assert.equal(j.impulses,1);assert.ok(j.normalImpulseNs>1);assert.ok(n.vz> -50);
 assert.ok([face.a,face.b,face.c].every(q=>q.vz<0));
 assert.ok(Math.abs(n.vz+face.a.vz+face.b.vz+face.c.vz+50)<1e-12);
 assert.ok(b.car.sim.nodes.slice(0,-3).every(q=>q.vz===0),'a broad-phase box cannot move the rest of the vehicle');
});
test('a changing pane, live edge, split island and newly moved point are rechecked every contact pass',()=>{
 const n=mass(.3,.3,.12,.04),a=shell([group('point',[n])]),{target:b,face}=side();
 const stage=(z,speed)=>{n.z=z;n.vz=speed;for(const q of b.car.sim.nodes)q.vx=q.vy=q.vz=0;return pass(a,b).impulses;};
 assert.equal(stage(.12,-50),1);
 b.car.glass.panes.front.open=true;assert.equal(stage(.12,-50),0);b.car.glass.panes.front.open=false;
 face.e1.broken=true;assert.equal(stage(.12,-50),0);face.e1.broken=false;
 b.car.sim.materialIslandByNode[face.b.id]=1;assert.equal(stage(.12,-50),0);
 b.car.sim.materialIslandByNode.fill(0);assert.equal(stage(.12,-50),1,'can hit the live panel again after reset');
 assert.equal(stage(.04,+20),0,'an already separating point has no adhesive normal or friction impulse');
 assert.equal(stage(2,-50),0);assert.equal(stage(.12,-50),1,'fast motion did not leave stale candidates');
});
test('edge collision invalidates on fast loose material; padding alone never makes bodies stick',()=>{
 const n=mass(0,0,0,.10),a=shell([group('node',[n])]);
 const qs=Array.from({length:110},(_,i)=>mass(5+i,0,0,.10)),q=qs[84];
 // A remote material point keeps the group bounds straddling n even as q moves.
 qs[1].x=-7;q.x=.33;const b=shell([group('torn rail',qs)]);const kick=(x,v)=>{q.x=x;q.vx=v;n.vx=0;return pass(a,b);};
 assert.equal(kick(.33,-8).impulses,0);
 assert.equal(kick(.22,+8).impulses,0,'separating but overlapping broad-phase bounds');
 assert.equal(kick(.217,-7.8).impulses,0,'still beyond the exact swept radius');
 const hit=kick(.211,-8);assert.equal(hit.impulses,1);assert.ok(n.vx<0&&q.vx> -8);
 assert.ok(Math.abs(n.vx+q.vx+8)<1e-12);
 assert.equal(kick(3,+8).impulses,0);
 assert.equal(kick(.19,+8).impulses,0,'penetrated but separating faster than the bounded depenetration speed');
});
test('vehicle-wide bounds still include independent debris and do not wake a distant cluster',()=>{
 const body=mass(30,.6,45,.1),torn=mass(-6,.4,5,.06),a=shell([group('shell',[body]),group('loose bumper',[torn])]);
 const p=mass(-6,.4,4.7,.1),b=shell([group('rear',[p])]);
 assert.equal(boxesOverlap(trafficBounds(a.car,0),trafficBounds(b.car,0)),false);
 torn.vz=-90;assert.ok(boxesOverlap(trafficBounds(a.car,h),trafficBounds(b.car,h)),'swept loose bumper reaches the other car, although its chassis is far away');
 assert.equal(pass(a,b).impulses,1);
 p.z=-44;assert.equal(boxesOverlap(trafficBounds(a.car,h),trafficBounds(b.car,h)),false);assert.equal(pass(a,b).impulses,0);
});
