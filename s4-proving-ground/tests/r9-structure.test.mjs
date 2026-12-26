import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createStructure} from '../src/structure.js';
import {twistGeometry,twistEnergy} from '../src/body-sections-r9.js';
import {inspectStructure} from './r9-structure-bench.mjs';

// Closed section must oppose the physical deformation, but it may not add an
// external force, moment or resistance against a common rigid rotation.
const coord=['x','y','z'];
const dif=(a,b)=>a.map((v,i)=>v-b[i]);
const plus=(a,b)=>a.map((v,i)=>v+b[i]);
const scale=(a,k)=>a.map(v=>v*k);
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
const field=n=>coord.map(k=>n[k]);
const asNode=([x,y,z])=>({x,y,z});
function rotate(p,k,an){const u=scale(k,1/Math.hypot(...k)),c=Math.cos(an),s=Math.sin(an);return plus(plus(scale(p,c),scale(cross(u,p),s)),scale(u,dot(u,p)*(1-c)));}
const close=(v,t,eps)=>assert.ok(Number.isFinite(v)&&Math.abs(v-t)<eps,`${v} vs ${t}, tolerance ${eps}`);

test('closed-section law has correct analytical material gradients, zero net force/torque, and no global reference frame',()=>{
 const p=[[.88,.27,-.55],[-.72,.24,-.63],[-.62,.39,.59],[.65,.17,.76]],q={n:p.map(asNode),g:new Float64Array(12),minAxis:.05,minLever2:.02};
 const a=twistGeometry(q,true),g=Array.from(q.g),H=1e-6;
 let F=[0,0,0],M=[0,0,0];
 for(let j=0;j<4;j++){
   const f=g.slice(3*j,3*j+3);F=plus(F,f);M=plus(M,cross(p[j],f));
   for(let k=0;k<3;k++){const n=q.n[j],key=coord[k],v=n[key];n[key]=v+H;const hi=twistGeometry(q);n[key]=v-H;const lo=twistGeometry(q);n[key]=v;close((hi-lo)/(2*H),f[k],1e-8);}
 }
 close(Math.hypot(...F),0,1e-10);close(Math.hypot(...M),0,1e-10);
 q.n=p.map(x=>asNode(plus(rotate(x,[.36,-.84,.77],1.22),[3.5,-6,9])));close(twistGeometry(q),a,1e-12);
});

test('real material floor springs stay local, yield before tearing, and cannot stitch a severed support',()=>{
 const s=createStructure({gravity:0}),Q=s.bodyTorsion.bars,N=s.nodes;assert.equal(Q.length,12);assert.ok(Q.every(q=>q.beams.length===3&&q.beams.every(e=>e.kind==='skeleton')));
 assert.equal(new Set(Q.map(q=>Math.min(...q.ids.map(i=>N[i].rz)).toFixed(3))).size,6);
 const q=Q[4],p=q.n[0],x0=field(p),b=field(q.n[1]),ax=dif(field(q.n[2]),b);
 const drive=a=>{const x=plus(b,rotate(dif(x0,b),ax,a*Math.PI/180));coord.forEach((v,i)=>p[v]=x[i]);s.bodyTorsion.update(1/960);};
 assert.ok(q.yieldAngle<Math.PI/60);drive(3);assert.ok(!q.broken&&Math.abs(q.plastic)>1e-4);assert.ok(twistEnergy(s,q)>0);
 drive(16);assert.equal(q.breakReason,'section-twist-tear');assert.equal(twistEnergy(s,q),0);
 const t=createStructure({gravity:0}),r=t.bodyTorsion.bars[5],other=t.bodyTorsion.bars.at(-1),edge=t.beams.indexOf(r.beams[1]);assert.ok(edge>=0);t.breakBeam(edge);t.bodyTorsion.update(1/960);
 assert.equal(r.breakReason,'support-edge-fracture');assert.equal(twistEnergy(t,r),0);assert.equal(other.broken,false);
});

test('original mass inventory is conserved, does not double-count the engine, and resides on deforming material nodes',()=>{
 const s=createStructure({gravity:0}),body=s.parts.chassis,n=s.nodes;close(Object.values(s.bodyMassInventory).reduce((a,b)=>a+b,0),777,1e-5);
 close(s.parts.engine.mass,185,1e-5);close(body.nodes.reduce((v,i)=>v+n[i].mass,0),777,1e-5);
 for(const i of body.nodes){assert.ok(n[i].mass>0);close(n[i].mass*n[i].invMass,1,1e-10);}
});

test('opposing 1200 Nm tower couples and actual pedalled generated Suspension-strip run preserve a stiff, recoverable but nonrigid passenger body',async()=>{
 const r=await inspectStructure(),[a,b]=r.rollCouples;
 for(const x of [a,b]){
  assert.ok(x.stiffnessNmDeg>4000&&x.stiffnessNmDeg<9000);assert.equal(Math.sign(x.torqueNm),Math.sign(x.towerTwistDeg));
  assert.ok(Math.abs(x.cellTwistDeg)<.17);assert.ok(x.cellDistanceErrorMm<.5);assert.ok(x.towerTwistVariationDeg<.003);assert.ok(Math.abs(x.releasedTwistDeg)<.012);
  assert.equal(x.guard+x.broken+x.yielded,0);
 }
 assert.ok(Math.abs(a.stiffnessNmDeg/b.stiffnessNmDeg-1)<.01);
 const lane=r.rippleLane;close(lane.inventoryKg,1350,1e-5);assert.ok(lane.samples>150&&lane.distanceM>31&&lane.courseHeightM>.14);assert.ok(lane.staticStabilityFactor>1.28&&lane.staticStabilityFactor<1.53);
 assert.ok(lane.frontAxleFraction>.51&&lane.frontAxleFraction<.61);assert.ok(lane.speedKmh[0]>18&&lane.speedKmh[1]>33);
 assert.ok(lane.towerTwistDeg.maximumAbs<1.7);assert.ok(lane.cellTwistDeg.maximumAbs<1);assert.ok(lane.roofTwistDeg.maximumAbs<1);assert.ok(lane.cellDiagonalMm.maximumAbs<17);assert.equal(lane.broken+lane.guards,0);
});

test('closed-section reinforcement does not replace crumple zones or lock the interior against serious damage',async()=>{
 const {inspectImpact}=await import('./r9-structure-impact.mjs');const root=new URL('../',import.meta.url).pathname;
 const moderate=await inspectImpact(root,55,'front'),high=await inspectImpact(root,105,'front'),side=await inspectImpact(root,42,'left');
 assert.ok(moderate.noseShrinkMm>350&&Math.abs(moderate.cellLengthShrinkMm)<60);assert.ok(high.noseShrinkMm>moderate.noseShrinkMm+150&&high.cellLengthShrinkMm>60);
 assert.ok(high.plasticallyChangedFrameBeams>moderate.plasticallyChangedFrameBeams+20);
 assert.ok(side.peakBWidthShrinkMm>40&&side.plasticallyChangedFrameBeams>20);
 assert.equal(moderate.guards+high.guards+side.guards,0);
});

test('a torn floor torque path cannot enter the healthy parking fast path even with every axial beam intact',async()=>{
 const {createFleet}=await import('../src/fleet.js');const f=createFleet(),a=f.spawn({},{x:-32,z:60,yaw:0}),b=f.spawn({},{x:-46,z:61,yaw:0});
 // Isolate only this material failure from wheel/axial damage: impose the
 // same relative angle that a wreck puts across a welded floor cross-section.
 const s=a.car.sim,q=s.bodyTorsion.bars[4],p=q.n[0],x0=field(p),b0=field(q.n[1]),ax=dif(field(q.n[2]),b0),v=plus(b0,rotate(dif(x0,b0),ax,.30));
 coord.forEach((v0,i)=>p[v0]=v[i]);s.bodyTorsion.update(1/960);assert.equal(q.breakReason,'section-twist-tear');coord.forEach((v0,i)=>p[v0]=x0[i]);
 for(let i=0;i<580;i++)f.step(1/120,{},false);
 assert.equal(s.stats().broken,0);assert.equal(a.sleeping,false);assert.equal(b.sleeping,true);
});
