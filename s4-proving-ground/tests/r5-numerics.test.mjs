import test from 'node:test';
import assert from 'node:assert/strict';
import {createStructure,STRUCTURE_STEP as H} from '../src/structure.js';
import {createVehicle} from '../src/vehicle.js';
import {nodalMotion} from '../src/r5-energy.js';
import {sweepSphereSolid} from '../src/r5-ccd.js';
import {createWorld} from '../src/world.js';
const near=(x,y,t=1e-7)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<t,`${x} ≉ ${y} (tol ${t})`);
const air={height:()=>-1000};
const wall={...air,contact:(x,y,z,r)=>x>8&&z<r?{nx:0,ny:0,nz:1,depth:r-z,restitution:0,mu:0}:null};
function particle(mass=2,z=.035){const s=createStructure({gravity:0}),i=s.addNode({x:10,y:2,z,mass,radius:.02,part:'fixture-particle'});return {s,n:s.nodes[i]};}
test('inertial decomposition reports exact translation and all three axes of rigid motion',()=>{
 const ws=[1.25,-2.5,2],v0=[3,5,-2],nodes=[[2,0,0],[-2,0,0],[0,1,1],[0,-1,-1],[0,0,1],[0,0,-1]].map(([x,y,z])=>({x:x+2,y:y-9,z:z+44,mass:3,vx:v0[0]+ws[1]*z-ws[2]*y,vy:v0[1]+ws[2]*x-ws[0]*z,vz:v0[2]+ws[0]*y-ws[1]*x}));
 const p=nodalMotion(nodes);near(p.massKg,18);near(p.bulkTranslationJ,.5*18*(9+25+4));near(p.internalMotionJ,0);['x','y','z'].forEach((a,i)=>near(p.bestFitOmega[a],ws[i]));near(p.kineticJ,p.bulkRotationJ+p.bulkTranslationJ);
 nodes[0].vx+=3;assert.ok(nodalMotion(nodes).internalMotionJ>.1);
});
test('isolated 2 kg / 20 m/s wall impulse is 40 Ns, 400 J; pressure against a resting wall does not repeatedly dissipate trial kinetic energy',()=>{
 const {s,n}=particle();n.vz=-20;s.energy.baseline();s.step(4*H,wall);
 let e=s.energy.read();near(e.contactImpulseNs,40);near(e.contactNormalLossJ,400);near(e.kineticJ,0);near(e.kineticClosureJ,0);near(e.balanceResidualJ,0,1e-6);
 const push=()=>{n.fz-=960;};s.step(3*H,wall,push);s.energy.baseline();s.step(100*H,wall,push);
 e=s.energy.read();near(n.z,.02);near(e.contactImpulseNs,100);near(e.contactNormalLossJ,0);near(e.externalWorkJ,0);
 assert.equal(e.heldContactCount,100);near(e.balanceResidualJ,0,1e-6);near(e.momentumResidualNs.z,0);
});
test('a finite-mass moving fixture separates actual boundary work and pairwise impact heat',()=>{
 const {s,n}=particle(2,.021);n.vz=-20;let vf=0;const w={...air,contact:(x,y,z,r)=>x>8&&z<r?{nx:0,ny:0,nz:1,depth:r-z,restitution:.25,mu:0,invMassN:1/6,normalSpeed:vf,react(j){vf-=j/6;}}:null};
 s.energy.baseline();s.step(H,w);const e=s.energy.read();near(e.contactImpulseNs,37.5);near(vf,-6.25);
 near(e.contactNormalLossJ,281.25);near(e.movingFixtureWorkJ,-.5*6*vf*vf);near(e.balanceResidualJ,0,1e-6);
});
test('plasticity releases actual recoverable spring potential at the fixed return-map configuration',()=>{
 const s=createStructure({gravity:0}),i=s.addNode({x:15,y:3,z:0,mass:20,contact:false,part:'sample'}),j=s.addNode({x:16,y:3,z:0,mass:20,contact:false,part:'sample'}),
  bi=s.addBeam(i,j,{stiffness:30000,damping:0,yieldStrain:.01,hardening:0,breakStrain:1,plasticLimit:.6,plasticRate:440}),b=s.beams[bi];
 s.step(H,air);s.nodes[j].x+=.10;const a=s.energy.baseline();s.step(H,air);const e=s.energy.read(),len=1.1;
 near(e.plasticJ,.5*b.stiffness*(.1*.1-(len-b.rest)**2),1e-6);assert.ok(e.plasticJ>0&&e.plasticJ<a.elasticJ);
 near(e.kineticClosureJ,0,1e-7);near(e.balanceResidualJ,e.materialResidualJ+e.gravityResidualJ+e.kineticClosureJ,1e-7);
});
test('CCD resolves entry side of a thin object at 200 km/h without an expanded-box corner false positive',()=>{
 const b={minX:-1,maxX:1,minY:0,maxY:1,minZ:0,maxZ:.002,type:'test blade'},r=.014;
 const a=.040,z=a-200/3.6*H,c=sweepSphereSolid(0,.5,a,0,.5,z,r,b);assert.ok(c);near(c.toi,(a-.002-r)/(a-z));near(c.nz,1);
 assert.equal(sweepSphereSolid(1.013,1.013,.05,1.013,1.013,-.05,r,b),null);
 assert.equal(sweepSphereSolid(0,.5,.002+r,0,.5,.14,r,b),null);
 const w=createWorld(),d=w.sweep(0,.7,-2.60,0,.7,-2.86,.02);near(d.toi,(-2.68+2.60)/-.26);near(d.nz,1);
 const p=w.pole,h=w.sweep(p.x+1,1,p.z,p.x-1,1,p.z,.042);near(h.toi,(1-p.r-.042)/2);near(h.nx,1);
});
test('fixed-tick vehicle API charges exact physical time at 20/30/60/144 FPS; enabling audit is observational',()=>{
 const worlds=()=>({height:()=>0,contact:()=>null,grip:()=>1});
 function run(hz,audit){const c=createVehicle({world:worlds(),z:0});if(audit)c.physicsEnergyBaseline();for(let i=0;i<hz/2;i++)c.step(1/hz,{brake:.68});return c;}
 const base=run(20,false);for(const hz of [30,60,144]){
  const c=run(hz,true);assert.equal(c.sim.stepIndex,480);near(c.clock,.5);near(c.sim.stats().discardedTimeS,0);
  for(let i=0;i<c.sim.nodes.length;i++){const a=base.sim.nodes[i],b=c.sim.nodes[i];near(a.x,b.x,1e-11);near(a.y,b.y,1e-11);near(a.z,b.z,1e-11);}
  const e=c.physicsEnergy();near(e.kineticClosureJ,0,1e-6);near(e.balanceResidualJ,e.materialResidualJ+e.gravityResidualJ+e.kineticClosureJ,1e-6);
 }
 assert.equal(base.physicsEnergy().balanceResidualJ,null);
});
test('a solver position repair reports measured local potential change, not plastic energy or a compensating force',()=>{
 const s=createStructure({gravity:0}),p=s.addNode({x:14,y:4,z:.010,mass:2,radius:.02,part:'probe'}),q=s.addNode({x:14,y:4,z:1.010,mass:2,contact:false,part:'probe'});
 const bj=s.addBeam(p,q,{stiffness:1500,damping:0,yieldStrain:.25,breakStrain:1});s.step(H,air);
 const n=s.nodes[p],w={...air,contact:(x,y,z,r,node)=>node.id===p&&z<r?{nx:0,ny:0,nz:1,depth:r-z}:null};
 s.energy.baseline({projections:true});s.step(H,w);
 const e=s.energy.read(),expected=.5*s.beams[bj].stiffness*.01**2;
 near(n.z,.02);near(e.worldProjectionWorkJ,expected);near(e.selfProjectionWorkJ,0);near(e.plasticJ,0);near(e.contactImpulseNs,0);
 near(e.balanceResidualJ,expected);near(e.kineticClosureJ,0);
});
test('rim obstacle support follows its current axis; the circular rolling radius is not an invisible sphere across the sidewall',()=>{
 function probe(axis){const s=createStructure({gravity:0}),n=s.nodes[s.addNode({x:13,y:4,z:.15,mass:20,contact:false,part:'rim'})];
  Object.assign(n,{tyreObstacleContact:true,tyreRadius:.203,tyreRimHalfWidth:.085,tyreRimAxis:axis});s.step(H,wall);return n;}
 near(probe({x:0,y:0,z:1}).z,.15);near(probe({x:1,y:0,z:0}).z,.203);
});
test('split repair budget is set by physical thickness and measured crossing, not velocity; the impulse remains unchanged',async()=>{
 const {resolvePartContact}=await import('../src/part-contacts.js');
 const point=(x,y,z,vy=0)=>({x,y,z,vx:0,vy,vz:0,invMass:1});
 for(const [d,physicalBudget] of [[.014,.0105],[.050,.0192],[.16,.035]]){
  const p=point(0,-d,0,-3),a=point(-1,0,0),b=point(1,0,0),c=point(0,0,1);
  const h={wa:1/3,wb:1/3,wc:1/3,nx:0,ny:1,nz:0,depth:.021+d,crossDepth:d};
  const J=resolvePartContact(p,a,b,c,h,1/240);near(J,(3+.58+.015*3)/(1+1/3));
  near(p.vy+a.vy+b.vy+c.vy,-3);near(p.y-(a.y+b.y+c.y)/3+d,physicalBudget*.78);
 }
});
