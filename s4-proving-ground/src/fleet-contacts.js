// Inter-vehicle contacts use the actual point masses and torn/live material
// triangles, never the pose, the graphics mesh, or an immovable car-shaped box.
import {resolvePartContact} from './part-contacts.js';
const SKIN=.014,EPS=1e-10;
const overlaps=(a,b)=>a.x0<=b.x1&&a.x1>=b.x0&&a.y0<=b.y1&&a.y1>=b.y0&&a.z0<=b.z1&&a.z1>=b.z0;
export {overlaps as boxesOverlap};
function empty(b){b.x0=b.y0=b.z0=Infinity;b.x1=b.y1=b.z1=-Infinity;}
function grow(b,x,y,z,X,Y,Z,r){
 if(x-r<b.x0)b.x0=x-r;if(X+r>b.x1)b.x1=X+r;
 if(y-r<b.y0)b.y0=y-r;if(Y+r>b.y1)b.y1=Y+r;
 if(z-r<b.z0)b.z0=z-r;if(Z+r>b.z1)b.z1=Z+r;
}
function makePoint(n){return {n,r:n.tyreObstacleContact?(n.tyreRimAxis?n.tyreRimHalfWidth:n.tyreRadius):n.radius};}
function tireSkin(g,w,sim,byId){
 // A parked tyre is not an invisible box. The two real tread rows form
 // its rolling surface. A broken belt link opens the triangles it held.
 const N=w.tread[0].length,links=new Map(),key=(i,j)=>Math.min(i,j)*sim.nodes.length+Math.max(i,j);
 for(const l of w.links)links.set(key(l.a.id,l.b.id),l);
 function tri(i,j,k){g.faces.push({a:byId[i],b:byId[j],c:byId[k],e1:links.get(key(i,j)),e2:links.get(key(i,k)),e3:links.get(key(j,k)),tire:true});}
 for(let i=0;i<N;i++){const j=(i+1)%N,a=w.tread[0][i],b=w.tread[0][j],c=w.tread[1][j],d=w.tread[1][i];tri(a,b,c);tri(a,c,d);}
}
export function createTrafficSkin(car){
 const byId=[],groups=car.contacts.groups.map(src=>{
  const g={name:src.name,pane:src.pane,points:src.points.map(({n})=>byId[n.id]=makePoint(n)),faces:[]};
  for(const f of src.faces)g.faces.push({a:byId[f.a.id],b:byId[f.b.id],c:byId[f.c.id],e1:f.e1,e2:f.e2,e3:f.e3,pane:f.pane});
  if(src.wheel){tireSkin(g,src.wheel,car.sim,byId);g.points.push(makePoint(src.wheel.center));}
  return g;
 });return {car,groups,stamp:0};
}
// Sweep extents are only broad phase. In particular a torn bumper travelling
// metres beyond the centre of mass still reaches another car and wakes it.
export function trafficBounds(car,h,b={}){
 empty(b);
 for(const n of car.sim.nodes){
  const px=n.x,py=n.y,pz=n.z,x=px+h*n.vx,y=py+h*n.vy,z=pz+h*n.vz;
  const r=n.tyreObstacleContact?n.tyreRadius:n.radius;
  grow(b,Math.min(x,px),Math.min(y,py),Math.min(z,pz),Math.max(x,px),Math.max(y,py),Math.max(z,pz),r+.048);
 }
 return b;
}
export function prepareTrafficSkin(s,h){
 s.stamp++;
 for(const g of s.groups){empty(g);g.open=g.pane&&s.car.glass.panes[g.pane].open;if(g.open)continue;
  for(const p of g.points){const n=p.n,x=n.x+h*n.vx,y=n.y+h*n.vy,z=n.z+h*n.vz,r=p.r+SKIN;
   p.x0=Math.min(x,n.x)-r;p.x1=Math.max(x,n.x)+r;p.y0=Math.min(y,n.y)-r;p.y1=Math.max(y,n.y)+r;p.z0=Math.min(z,n.z)-r;p.z1=Math.max(z,n.z)+r;
   grow(g,p.x0,p.y0,p.z0,p.x1,p.y1,p.z1,0);
  }
 }
}
function faceReady(f,s){
 if(f.stamp===s.stamp)return f.live;
 f.stamp=s.stamp;const {a,b,c}=f,sim=s.car.sim;f.live=false;
 if(f.e1?.broken||f.e2?.broken||f.e3?.broken||f.pane&&s.car.glass.panes[f.pane].open)return false;
 const islands=sim.materialIslandByNode;
 if(!f.tire&&islands&&(islands[a.n.id]!==islands[b.n.id]||islands[a.n.id]!==islands[c.n.id]))return false;
 f.x0=Math.min(a.x0,b.x0,c.x0);f.x1=Math.max(a.x1,b.x1,c.x1);f.y0=Math.min(a.y0,b.y0,c.y0);f.y1=Math.max(a.y1,b.y1,c.y1);f.z0=Math.min(a.z0,b.z0,c.z0);f.z1=Math.max(a.z1,b.z1,c.z1);
 f.ux=b.n.x-a.n.x;f.uy=b.n.y-a.n.y;f.uz=b.n.z-a.n.z;f.vx=c.n.x-a.n.x;f.vy=c.n.y-a.n.y;f.vz=c.n.z-a.n.z;
 const nx=f.uy*f.vz-f.uz*f.vy,ny=f.uz*f.vx-f.ux*f.vz,nz=f.ux*f.vy-f.uy*f.vx,det=nx*nx+ny*ny+nz*nz;
 if(det<EPS)return false;
 const inv=1/Math.sqrt(det);f.nx=nx*inv;f.ny=ny*inv;f.nz=nz*inv;
 f.vv=(f.vx*f.vx+f.vy*f.vy+f.vz*f.vz)/det;f.uu=(f.ux*f.ux+f.uy*f.uy+f.uz*f.uz)/det;f.uv=(f.ux*f.vx+f.uy*f.vy+f.uz*f.vz)/det;
 return f.live=true;
}
function candidate(p,f,h,out){
 const a=f.a.n,b=f.b.n,c=f.c.n,n=p.n,x=n.x-a.x,y=n.y-a.y,z=n.z-a.z;
 const d=x*f.nx+y*f.ny+z*f.nz,sg=d<0?-1:1,depth=p.r+SKIN-Math.abs(d);
 let rx=x,ry=y,rz=z;
 if(depth<0){
  const vx=n.vx-(a.vx+b.vx+c.vx)/3,vy=n.vy-(a.vy+b.vy+c.vy)/3,vz=n.vz-(a.vz+b.vz+c.vz)/3;
  const vn=sg*(vx*f.nx+vy*f.ny+vz*f.nz);if(vn>=0||depth<vn*h)return 0;
  const eta=depth/vn;rx+=vx*eta;ry+=vy*eta;rz+=vz*eta;
 }
 const U=rx*f.ux+ry*f.uy+rz*f.uz,V=rx*f.vx+ry*f.vy+rz*f.vz;
 const B=U*f.vv-V*f.uv,C=V*f.uu-U*f.uv,A=1-B-C;
 if(A<-.009||B<-.009||C<-.009)return 0;
 const inv=1/(Math.max(0,A)+Math.max(0,B)+Math.max(0,C)),wa=Math.max(0,A)*inv,wb=Math.max(0,B)*inv,wc=Math.max(0,C)*inv;
 const vx=n.vx-wa*a.vx-wb*b.vx-wc*c.vx,vy=n.vy-wa*a.vy-wb*b.vy-wc*c.vy,vz=n.vz-wa*a.vz-wb*b.vz-wc*c.vz;
 const closing=-sg*(vx*f.nx+vy*f.ny+vz*f.nz);
 const score=closing+(depth<0?depth/h:Math.min(.58,Math.max(0,depth-.002)*.14/h));
 if(score<=0)return 0;
 out.nx=sg*f.nx;out.ny=sg*f.ny;out.nz=sg*f.nz;out.wa=wa;out.wb=wb;out.wc=wc;out.depth=depth;out.approach=closing;out.crossDepth=0;
 return score;
}
function report(car,n,nx,ny,nz,closing,j){
 if(n.tyreObstacleContact){n.tyreObstacleImpulseNs+=j;n.tyreObstacleSpeedMps=Math.max(n.tyreObstacleSpeedMps,closing);}
 car.sim.observeImpact?.(n,nx,ny,nz,closing,j);
}
function tally(s,j,loss){s.impulses++;s.normalImpulseNs+=j;s.contactLossJ+=loss;if(j>s.peakImpulseNs)s.peakImpulseNs=j;}
function against(g,v,s,t,h,stats,tmp,hit){
 for(const p of g.points){if(!overlaps(p,v))continue;
  let best=null,score=0;
  for(const f of v.faces){if(!faceReady(f,t)||!overlaps(p,f))continue;
   const val=candidate(p,f,h,tmp);if(val<=score)continue;
   score=val;best=f;hit.nx=tmp.nx;hit.ny=tmp.ny;hit.nz=tmp.nz;hit.wa=tmp.wa;hit.wb=tmp.wb;hit.wc=tmp.wc;
   hit.depth=tmp.depth;hit.approach=tmp.approach;hit.crossDepth=0;
  }
  if(best){const a=best.a.n,b=best.b.n,c=best.c.n;
   const j=resolvePartContact(p.n,a,b,c,hit,h);if(j<=0)continue;
   tally(stats,j,hit.energyLossJ);
   if(hit.depth>=0&&hit.approach>.65){const {nx,ny,nz,approach:k}=hit;
    report(s.car,p.n,nx,ny,nz,k,j);
    if(hit.wa>.02)report(t.car,a,-nx,-ny,-nz,k,j*hit.wa);
    if(hit.wb>.02)report(t.car,b,-nx,-ny,-nz,k,j*hit.wb);
    if(hit.wc>.02)report(t.car,c,-nx,-ny,-nz,k,j*hit.wc);
   }
  }
 }
}
// At open edges and isolated material points there may be no supporting
// triangle. Sphere/sphere impulses between real nodes close those gaps.
// Run once per *unordered* group pair; an already separating pair exchanges nothing.
function edges(g,v,s,t,h,stats){
 for(const p of g.points){if(!overlaps(p,v))continue;const a=p.n;
  for(const q of v.points){if(!overlaps(p,q))continue;const b=q.n;
   const x=a.x-b.x,y=a.y-b.y,z=a.z-b.z,R=p.r+q.r,d2=x*x+y*y+z*z;
   const vx=a.vx-b.vx,vy=a.vy-b.vy,vz=a.vz-b.vz;
   const d=Math.sqrt(d2);if(d<EPS)continue;const nx=x/d,ny=y/d,nz=z/d,vn=vx*nx+vy*ny+vz*nz,depth=R-d;
   if(depth<0){
    // A grazing point which passes a sphere without entering it is not a
    // contact merely because it approaches the initial tangent plane.
    const vv=vx*vx+vy*vy+vz*vz,bv=x*vx+y*vy+z*vz,cc=d2-R*R,disc=bv*bv-vv*cc;
    if(vv<EPS||bv>=0||disc<0||cc/(-bv+Math.sqrt(disc))>h)continue;
   }
   const bias=depth<0?depth/h:Math.min(.58,Math.max(0,depth-.002)*.14/h);
   if(vn>=bias)continue;const im=a.invMass+b.invMass,j=(bias-vn+(depth>=0&&vn< -1.5?-vn*.015:0))/im;
   const tx=vx-vn*nx,ty=vy-vn*ny,tz=vz-vn*nz,v2=tx*tx+ty*ty+tz*tz,fr=v2>EPS?Math.min(.27*j/Math.sqrt(v2),1/im):0;
   const ix=nx*j-fr*tx,iy=ny*j-fr*ty,iz=nz*j-fr*tz;
   a.vx+=a.invMass*ix;a.vy+=a.invMass*iy;a.vz+=a.invMass*iz;
   b.vx-=b.invMass*ix;b.vy-=b.invMass*iy;b.vz-=b.invMass*iz;
   tally(stats,j,-j*(vn+.5*im*j)+fr*v2*(1-.5*fr*im));
   if(depth>=0&&vn<-.65){report(s.car,a,nx,ny,nz,-vn,j);report(t.car,b,-nx,-ny,-nz,-vn,j);}
  }
 }
}
export const trafficCounters=()=>({impulses:0,normalImpulseNs:0,peakImpulseNs:0,contactLossJ:0});
export function solveTrafficPair(s,t,h,stats,tmp={},hit={}){
 for(const g of s.groups)for(const v of t.groups){if(g.open||v.open||!overlaps(g,v))continue;
  if(v.faces.length)against(g,v,s,t,h,stats,tmp,hit);
  if(g.faces.length)against(v,g,t,s,h,stats,tmp,hit);
  edges(g,v,s,t,h,stats);
 }
}
