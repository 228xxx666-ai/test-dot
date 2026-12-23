// The broad phase may omit only impossible contacts. A full reference scan
// preserves the original obstacle ordering, corner normals and fixture priority.
import test from'node:test';import assert from'node:assert/strict';import {createWorld}from'../src/world.js';import {createGlazingRigs}from'../src/glass-rig.js';import{sweepSphereSolid}from'../src/r5-ccd.js';
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
function fullScan(world,rigs,x,y,z,r){
 const dynamic=rigs.contact(x,y,z,r);if(dynamic)return dynamic;
 for(const a of world.boxes){
  if(x<a.minX-r||x>a.maxX+r||y<a.minY-r||y>a.maxY+r||z<a.minZ-r||z>a.maxZ+r)continue;
  const dx=x-clamp(x,a.minX,a.maxX),dy=y-clamp(y,a.minY,a.maxY),dz=z-clamp(z,a.minZ,a.maxZ),d2=dx*dx+dy*dy+dz*dz;
  if(d2>=r*r)continue;
  if(d2>1e-14){const d=Math.sqrt(d2);return{nx:dx/d,ny:dy/d,nz:dz/d,depth:r-d,type:a.type};}
  let q=a.maxZ-z,nx=0,ny=0,nz=1;
  if(z-a.minZ<q){q=z-a.minZ;nz=-1;}
  if(a.maxX-x<q){q=a.maxX-x;nx=1;nz=0;}
  if(x-a.minX<q){q=x-a.minX;nx=-1;ny=0;nz=0;}
  if(a.maxY-y<q){q=a.maxY-y;ny=1;nx=nz=0;}
  return{nx,ny,nz,depth:r+q,type:a.type};
 }
 const a=world.pole;if(Math.abs(x-a.x)<1.5+r&&Math.abs(z-a.z)<1.5+r&&y<a.h+r&&y>-r){
   const dx=x-a.x,dz=z-a.z,d=Math.hypot(dx,dz);if(d<a.r+r){if(y>=a.h-.02)return{nx:0,ny:1,nz:0,depth:a.h+r-y,type:'pole'};
    return{nx:d>.000001?dx/d:0,ny:0,nz:d>.000001?dz/d:1,depth:a.r+r-d,type:'pole'};}}
 return null;
}
function sweepScan(W,rigs,p,q,r){let h=rigs.sweep(...p,...q,r);for(const a of W.boxes){const k=sweepSphereSolid(...p,...q,r,a);if(k&&(!h||k.toi<h.toi))h=k;}
 const k=sweepSphereSolid(...p,...q,r,W.pole,true);return k&&(!h||k.toi<h.toi)?k:h;}
const plain=x=>JSON.stringify(x); // includes fixture state/normal, omits only closure identities
test('94k bidirectional obstacle contacts and sweeps, including tile seams, diagonal corners, oversize probes and moving fixtures, equal the full scan',t=>{
 const W=createWorld(),R=createGlazingRigs();let st=7405918,checks=0,contacts=0,sweeps=0;
 function rand(){st^=st<<13;st^=st>>>17;st^=st<<5;return(st>>>0)/4294967296;}const ran=(a,b)=>a+(b-a)*rand();
 function check(p,q,r){const a=fullScan(W,R,...p,r),b=W.contact(...p,r);assert.equal(plain(a),plain(b));if(a)contacts++;
  const u=sweepScan(W,R,p,q,r),v=W.sweep(...p,...q,r);assert.equal(plain(u),plain(v));if(u)sweeps++;checks++;}
 for(let k=0;k<20000;k++){const r=ran(.0001,1.3),p=[ran(-160,160),ran(-1,15),ran(-160,160)],q=p.map(x=>x+ran(-40,40));check(p,q,r);check(q,p,r);}
 for(const a of W.boxes)for(let k=0;k<2000;k++){
  const r=k%12===0?1:ran(.005,1.3),p=[ran(a.minX-2,a.maxX+2),ran(a.minY-2,a.maxY+2),ran(a.minZ-2,a.maxZ+2)],q=p.map(x=>x+ran(-30,30));check(p,q,r);check(q,p,r);}
 for(const z of [-144,-120,-64,0,8,64,136,144])for(const x of [-128,-120,-64,-8,0,8,64,120,128])for(const e of [-1e-8,0,1e-8])for(const r of [.022,.203,1,1.001,2]){
  const p=[x+e,.68,z+e];check(p,[x+70,2,z+75],r);check(p,[x-70,.3,z-75],r);}
 for(let i=0;i<1000;i++){
  const a=R.heads[i%2],p=[a.x+ran(-.25,.25),a.y+ran(-.25,.25),a.z+ran(-.25,.25)],q=[p[0]+ran(-1,1),p[1]+ran(-1,1),p[2]+ran(-1,1)],r=ran(.001,.4);check(p,q,r);check(q,p,r);
  const x=fullScan(W,R,...p,r),y=W.contact(...p,r);if(x?.react&&y?.react){const t=ran(.05,2);x.react(t);y.react(t);}R.advance(1/960);W.advance(1/960);}
 for(let i=0;i<1000;i++){const a=W.pole,p=[a.x+ran(-2,2),ran(-1,4.7),a.z+ran(-2,2)],q=[p[0]+ran(-3,3),p[1]+ran(-3,3),p[2]+ran(-3,3)],r=ran(.001,1.2);check(p,q,r);check(q,p,r);}
 assert.equal(plain(R.heads),plain(W.contactSpheres));assert.ok(checks>=94000&&contacts>9000&&sweeps>21000);t.diagnostic(JSON.stringify({checks,contacts,sweeps}));
});
