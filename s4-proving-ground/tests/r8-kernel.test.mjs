import test from 'node:test';
import assert from 'node:assert/strict';
import {edgeCandidate,resolveEdgeContact,buildMaterialEdges} from '../src/r8-edge-contact.js';
import {createTrafficSkin,prepareTrafficSkin,solveTrafficPair,trafficCounters} from '../src/fleet-contacts.js';
const H=1/480;
const n=(x,y,z,mass=1,r=.025)=>({x,y,z,vx:0,vy:0,vz:0,mass,invMass:1/mass,radius:r});
const edge=(a,b)=>({a:{n:a,r:a.radius},b:{n:b,r:b.radius}});
const hist=()=>({seen:new Uint32Array(1),side:new Int8Array(1)});
const sum=(ns,key)=>ns.reduce((s,n)=>s+n.mass*n[key],0);

test('interiors of two moving material edges collide and distribute equal/opposite impulse across all four unequal masses',()=>{
 const a=n(-1,0,.055,2),b=n(1,0,.055,3),c=n(0,-1,0,4),d=n(0,1,0,5),ns=[a,b,c,d],e=edge(a,b),f=edge(c,d),out={},history=hist();
 a.vz=b.vz=-10;
 const p0=sum(ns,'vz'),x0=sum(ns,'x'),y0=sum(ns,'y'),z0=sum(ns,'z');
 assert.ok(edgeCandidate(e,f,H,out,history,0,1,false)>0);assert.equal(out.a,.5);assert.equal(out.c,.5);
 assert.ok(resolveEdgeContact(e,f,out,H)>0);
 assert.ok(a.vz>-10&&b.vz>-10&&c.vz<0&&d.vz<0);
 assert.ok(Math.abs(sum(ns,'vz')-p0)<1e-12);assert.equal(sum(ns,'x'),x0);assert.equal(sum(ns,'y'),y0);assert.ok(Math.abs(sum(ns,'z')-z0)<1e-12);
});

test('a material edge crossing cannot reverse the contact normal just because the signed gap is now negative',()=>{
 const a=n(-1,0,.018),b=n(1,0,.018),c=n(0,-1,0),d=n(0,1,0),e=edge(a,b),f=edge(c,d),out={},history=hist();
 a.vz=b.vz=-4;assert.ok(edgeCandidate(e,f,H,out,history,0,1,false)>0);assert.equal(out.nz,1);
 a.z=b.z=-.012;assert.ok(edgeCandidate(e,f,H,out,history,0,2,true)>0);assert.equal(out.nz,1,'restore the entry side');
 assert.ok(resolveEdgeContact(e,f,out,H)>0);assert.ok(a.z>-.012&&b.z>-.012);
 a.z=b.z=.04;a.vz=b.vz=8;c.vz=d.vz=0;assert.equal(edgeCandidate(e,f,H,out,history,0,3,true),0,'no attractive contact');
});

function shell(ns,e1){const group={name:'panel',pane:null,points:ns.map((n,id)=>{n.id=id;return {n};}),faces:[{a:ns[0],b:ns[1],c:ns[2],e1}]};
 const car={sim:{nodes:ns,materialIslandByNode:new Int32Array(ns.length)},contacts:{groups:[group]},glass:{panes:{}}};
 return createTrafficSkin(car);
}
function pass(a,b){const s=trafficCounters();prepareTrafficSkin(a,H);prepareTrafficSkin(b,H);solveTrafficPair(a,b,H,s);return s;}
test('live crossed panel edges transmit pressure through production traffic contacts; a fully torn face supplies no phantom resistance',()=>{
 const A=[n(-1,0,.035),n(1,0,.035),n(-.9,-1.1,.035)],B=[n(0,-1,0),n(0,1,0),n(1.1,.9,0)],s=shell(A,{broken:false}),tear={broken:false},t=shell(B,tear);
 // Each of the crossing edge endpoints is metres away from the contact.
 for(const n of A)n.vz=-3;
 const hit=pass(s,t);assert.ok(hit.impulses>0);assert.ok(B.some(n=>n.vz<0));
 // Tear and restore a clear, separating set of isolated vertices; the
 // unsupported infinite sheet or its stale cached edges must not remain.
 tear.broken=true;for(const n of A){n.z=.035;n.vx=n.vy=0;n.vz=-3;}for(const n of B){n.z=0;n.vx=n.vy=n.vz=0;}
 assert.equal(pass(s,t).impulses,0);
});

test('the interiors of two crossed thick material edges react at the same physical separation as the endpoint spheres',()=>{
 const A=[n(-1,0,.095,1,.05),n(1,0,.095,1,.05),n(-.9,-1.1,.095,1,.05)];
 const B=[n(0,-1,0,1,.05),n(0,1,0,1,.05),n(1.1,.9,0,1,.05)];
 const a=shell(A,{broken:false}),b=shell(B,{broken:false});
 // Midpoint gap 95 mm: the 50-mm-radius material cylinders overlap.
 // All endpoint pairs are far apart, and no material vertex projects
 // into the other face. Thus only an actual edge/edge contact can react.
 assert.ok(pass(a,b).impulses>0,'overlapping physical edge interiors are not a sieve');
 assert.ok(Math.abs(sum(A.concat(B),'vz'))<1e-12,'normal impulses are internal');
 // Distinct cylinders 101 mm apart cannot exert phantom pressure.
 for(const q of A){q.z=.101;q.vx=q.vy=q.vz=0;}
 for(const q of B){q.z=0;q.vx=q.vy=q.vz=0;}
 assert.equal(pass(a,b).impulses,0);
});
