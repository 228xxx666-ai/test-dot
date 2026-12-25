// Inter-vehicle contacts use the actual point masses and torn/live material
// triangles, never the pose, the graphics mesh, or an immovable car-shaped box.
import {resolvePartContact} from './part-contacts.js';
import {reinforcementFaces} from './r8-reinforcement.js';
import {buildMaterialEdges,edgeCandidate,resolveEdgeContact} from './r8-edge-contact.js';
const SKIN=.014,EPS=1e-10;
const overlaps=(a,b)=>a.x0<=b.x1&&a.x1>=b.x0&&a.y0<=b.y1&&a.y1>=b.y0&&a.z0<=b.z1&&a.z1>=b.z0;
export {overlaps as boxesOverlap};
function empty(b){b.x0=b.y0=b.z0=Infinity;b.x1=b.y1=b.z1=-Infinity;}
function grow(b,x,y,z,X,Y,Z,r){
 if(x-r<b.x0)b.x0=x-r;if(X+r>b.x1)b.x1=X+r;
 if(y-r<b.y0)b.y0=y-r;if(Y+r>b.y1)b.y1=Y+r;
 if(z-r<b.z0)b.z0=z-r;if(Z+r>b.z1)b.z1=Z+r;
}
// Keep broad-phase bounds packed in one fixed buffer. Mixing groups, point wrappers
// and several shapes of lazily initialized faces at the same AABB call site made
// a squeezed pair's tens of thousands of *rejected* candidates especially costly.
const STRIDE=6;
function intersects(x0,x1,y0,y1,z0,z1,boxes,i){
 return x0<=boxes[i+1]&&x1>=boxes[i]&&y0<=boxes[i+3]&&y1>=boxes[i+2]&&z0<=boxes[i+5]&&z1>=boxes[i+4];
}
function makePoint(n){return {n,box:0,r:n.tyreObstacleContact?(n.tyreRimAxis?n.tyreRimHalfWidth:n.tyreRadius):n.radius};}
function makeFace(a,b,c,e1,e2,e3,pane,tire=false){
 return {a,b,c,e1,e2,e3,pane,tire,stamp:-1,live:false,ux:NaN,uy:NaN,uz:NaN,vx:NaN,vy:NaN,vz:NaN,nx:NaN,ny:NaN,nz:NaN,uu:NaN,vv:NaN,uv:NaN};
}
function tireSkin(g,w,sim,byId){
 // A parked tyre is not an invisible box. The two real tread rows form
 // its rolling surface. A broken belt link opens the triangles it held.
 const N=w.tread[0].length,links=new Map(),key=(i,j)=>Math.min(i,j)*sim.nodes.length+Math.max(i,j);
 for(const l of w.links)links.set(key(l.a.id,l.b.id),l);
 function tri(i,j,k){g.faces.push(makeFace(byId[i],byId[j],byId[k],links.get(key(i,j)),links.get(key(i,k)),links.get(key(j,k)),null,true));}
 for(let i=0;i<N;i++){const j=(i+1)%N,a=w.tread[0][i],b=w.tread[0][j],c=w.tread[1][j],d=w.tread[1][i];tri(a,b,c);tri(a,c,d);}
}
export function createTrafficSkin(car){
 let next=0;const byId=[],groups=car.contacts.groups.map(src=>{
  const g={name:src.name,pane:src.pane,open:false,box:next,pointsAt:next+STRIDE,facesAt:0,boundsStamp:0,envelope:0,fatFaceStamp:0,plans:new WeakMap(),points:src.points.map(({n})=>byId[n.id]=makePoint(n)),faces:[]};
  for(const f of src.name==='chassis'?[...src.faces,...reinforcementFaces(car.sim)]:src.faces)g.faces.push(makeFace(byId[f.a.id],byId[f.b.id],byId[f.c.id],f.e1,f.e2,f.e3,f.pane));
  if(src.wheel){tireSkin(g,src.wheel,car.sim,byId);g.points.push(makePoint(src.wheel.center));}
  next+=STRIDE;
  for(const p of g.points){p.box=next;next+=STRIDE;}
  g.facesAt=next;next+=g.faces.length*STRIDE;g.segments=buildMaterialEdges(g.faces);g.segmentsAt=next;for(const e of g.segments){e.box=next;next+=STRIDE;}
  return g;
 });return {car,groups,stamp:0,boxes:new Float64Array(next),fat:new Float64Array(next)};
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
 const B=s.boxes,F=s.fat;s.stamp++;const step=s.car.sim.stepIndex;
 s.continuous=step!=null&&step>s.lastStep&&step-s.lastStep<=2;s.lastStep=step;
 for(const g of s.groups){g.open=!!(g.pane&&s.car.glass.panes[g.pane].open);if(g.open)continue;
  let dirty=g.envelope===0,x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity,z0=Infinity,z1=-Infinity,i=g.pointsAt;
  for(const p of g.points){const n=p.n,x=n.x+h*n.vx,y=n.y+h*n.vy,z=n.z+h*n.vz,r=p.r+SKIN;
   const xl=Math.min(x,n.x)-r,xh=Math.max(x,n.x)+r,yl=Math.min(y,n.y)-r,yh=Math.max(y,n.y)+r,zl=Math.min(z,n.z)-r,zh=Math.max(z,n.z)+r;
   if(!dirty&&(xl<F[i]||xh>F[i+1]||yl<F[i+2]||yh>F[i+3]||zl<F[i+4]||zh>F[i+5]))dirty=true;
   B[i]=xl;B[i+1]=xh;B[i+2]=yl;B[i+3]=yh;B[i+4]=zl;B[i+5]=zh;i+=STRIDE;
   x0=Math.min(x0,xl);x1=Math.max(x1,xh);y0=Math.min(y0,yl);y1=Math.max(y1,yh);z0=Math.min(z0,zl);z1=Math.max(z1,zh);
  }
  i=g.box;B[i]=x0;B[i+1]=x1;B[i+2]=y0;B[i+3]=y1;B[i+4]=z0;B[i+5]=z1;
  if(dirty){
   // A conservative temporal cache, NOT a wider collision radius. Only the
   // candidate list is reused; every possible hit still uses this pass's exact
   // swept bounds, torn faces, current positions and post-impulse velocities.
   g.envelope++;const pad=.085;
   for(let j=g.box;j<g.facesAt;j+=2){F[j]=B[j]-pad;F[j+1]=B[j+1]+pad;}
  }
 }
}
// Refit a target group once, and only if a source point actually reaches it.
// Bounds are exact unions of the same three swept point envelopes. Plane
// geometry and torn-island checks wait for the first overlapping point/face.
function faceBounds(g,s){
 if(g.boundsStamp===s.stamp)return;
 g.boundsStamp=s.stamp;refitFaces(g,s.boxes);refitSegments(g,s.boxes);
}
function refitSegments(g,B){
 for(const e of g.segments){const i=e.box,a=e.a.box,b=e.b.box;
  B[i]=Math.min(B[a],B[b]);B[i+1]=Math.max(B[a+1],B[b+1]);B[i+2]=Math.min(B[a+2],B[b+2]);B[i+3]=Math.max(B[a+3],B[b+3]);B[i+4]=Math.min(B[a+4],B[b+4]);B[i+5]=Math.max(B[a+5],B[b+5]);
 }
}
function refitFaces(g,B){
 let i=g.facesAt;
 for(const f of g.faces){const a=f.a.box,b=f.b.box,c=f.c.box;
  B[i]=Math.min(B[a],B[b],B[c]);B[i+1]=Math.max(B[a+1],B[b+1],B[c+1]);B[i+2]=Math.min(B[a+2],B[b+2],B[c+2]);B[i+3]=Math.max(B[a+3],B[b+3],B[c+3]);
  B[i+4]=Math.min(B[a+4],B[b+4],B[c+4]);B[i+5]=Math.max(B[a+5],B[b+5],B[c+5]);i+=STRIDE;
 }
}
// A weakly held pair of physical groups has three bitsets: source point against
// target faces, vice versa, and the original unordered point/point sweep. No
// broad-phase ordering leaks into the impulse solver: set bits are consumed
// from the lowest original target index, in the same point and group order.
function listFor(points,count,history=false){const words=(count+31)>>>5;return {words,mask:new Uint32Array(points*words),count,side:history?new Int8Array(points*count):null,seen:history?new Uint32Array(points*count):null};}
function fillList(L,P,g,Q,v,start,count){
 const {mask,words}=L;mask.fill(0);
 for(let p=0,i=g.pointsAt;p<g.points.length;p++,i+=STRIDE){
  const x0=P[i],x1=P[i+1],y0=P[i+2],y1=P[i+3],z0=P[i+4],z1=P[i+5];
  if(!intersects(x0,x1,y0,y1,z0,z1,Q,v.box))continue;
  const row=p*words;
  for(let f=0,j=start;f<count;f++,j+=STRIDE)if(intersects(x0,x1,y0,y1,z0,z1,Q,j))mask[row+(f>>>5)]|=1<<(f&31);
 }
}
function pairPlan(g,v,s,t){
 let plan=g.plans.get(v);
 if(!plan){plan={a:0,b:0,gv:listFor(g.points.length,v.faces.length,true),vg:listFor(v.points.length,g.faces.length,true),edges:listFor(g.points.length,v.points.length),segments:listFor(g.segments.length,v.segments.length,true)};g.plans.set(v,plan);}
 if(plan.a===g.envelope&&plan.b===v.envelope)return plan;
 plan.a=g.envelope;plan.b=v.envelope;
 if(g.fatFaceStamp!==g.envelope){refitFaces(g,s.fat);refitSegments(g,s.fat);g.fatFaceStamp=g.envelope;}
 if(v.fatFaceStamp!==v.envelope){refitFaces(v,t.fat);refitSegments(v,t.fat);v.fatFaceStamp=v.envelope;}
 fillList(plan.gv,s.fat,g,t.fat,v,v.facesAt,v.faces.length);
 fillList(plan.vg,t.fat,v,s.fat,g,g.facesAt,g.faces.length);
 fillList(plan.edges,s.fat,g,t.fat,v,v.pointsAt,v.points.length);
 const L=plan.segments,{mask,words}=L,P=s.fat,Q=t.fat;mask.fill(0);
 for(let k=0,i=g.segmentsAt;k<g.segments.length;k++,i+=STRIDE){const x0=P[i],x1=P[i+1],y0=P[i+2],y1=P[i+3],z0=P[i+4],z1=P[i+5];if(!intersects(x0,x1,y0,y1,z0,z1,Q,v.box))continue;
  for(let n=0,j=v.segmentsAt;n<v.segments.length;n++,j+=STRIDE)if(intersects(x0,x1,y0,y1,z0,z1,Q,j))mask[k*words+(n>>>5)]|=1<<(n&31);
 }
 return plan;
}
function faceReady(f,s){
 if(f.stamp===s.stamp)return f.live;
 f.stamp=s.stamp;const {a,b,c}=f,sim=s.car.sim;f.live=false;
 if(f.e1?.broken||f.e2?.broken||f.e3?.broken||f.pane&&s.car.glass.panes[f.pane].open)return false;
 const islands=sim.materialIslandByNode;
 if(!f.tire&&islands&&(islands[a.n.id]!==islands[b.n.id]||islands[a.n.id]!==islands[c.n.id]))return false;
 f.ux=b.n.x-a.n.x;f.uy=b.n.y-a.n.y;f.uz=b.n.z-a.n.z;f.vx=c.n.x-a.n.x;f.vy=c.n.y-a.n.y;f.vz=c.n.z-a.n.z;
 const nx=f.uy*f.vz-f.uz*f.vy,ny=f.uz*f.vx-f.ux*f.vz,nz=f.ux*f.vy-f.uy*f.vx,det=nx*nx+ny*ny+nz*nz;
 if(det<EPS)return false;
 const inv=1/Math.sqrt(det);f.nx=nx*inv;f.ny=ny*inv;f.nz=nz*inv;
 f.vv=(f.vx*f.vx+f.vy*f.vy+f.vz*f.vz)/det;f.uu=(f.ux*f.ux+f.uy*f.uy+f.uz*f.uz)/det;f.uv=(f.ux*f.vx+f.uy*f.vy+f.uz*f.vz)/det;
 return f.live=true;
}
function candidate(p,f,h,out,L,idx,stamp,continuous){
 const a=f.a.n,b=f.b.n,c=f.c.n,n=p.n,x=n.x-a.x,y=n.y-a.y,z=n.z-a.z;
 const d=x*f.nx+y*f.ny+z*f.nz;
 // Once a material point is in contact with a live sheet, keep the entry
 // side across the next sample. A sign reversal then means penetration,
 // not a new unrelated collision that can propel the mass farther inside.
 const held=continuous&&L.seen[idx]===stamp-1&&L.side[idx]!==0;
 const sg=held?L.side[idx]:d<0?-1:1,depth=p.r+SKIN-sg*d;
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
 // Store only a real local patch, not an infinite triangle plane.
 if(depth>=0){L.seen[idx]=stamp;L.side[idx]=sg;}
 const score=closing+(depth<0?depth/h:Math.min(.58,Math.max(0,depth-.002)*.14/h));
 if(score<=0)return 0;
 out.nx=sg*f.nx;out.ny=sg*f.ny;out.nz=sg*f.nz;out.wa=wa;out.wb=wb;out.wc=wc;out.depth=depth;out.approach=closing;out.crossDepth=held?Math.max(0,-sg*d):0;
 return score;
}
function report(car,n,nx,ny,nz,closing,j){
 if(n.tyreObstacleContact){n.tyreObstacleImpulseNs+=j;n.tyreObstacleSpeedMps=Math.max(n.tyreObstacleSpeedMps,closing);}
 car.sim.observeImpact?.(n,nx,ny,nz,closing,j);
}
function tally(s,j,loss){s.impulses++;s.normalImpulseNs+=j;s.contactLossJ+=loss;if(j>s.peakImpulseNs)s.peakImpulseNs=j;}
function against(g,v,s,t,h,stats,tmp,hit,L){
 const P=s.boxes,Q=t.boxes,{mask,words}=L;
 const continuous=s.continuous&&t.continuous;
 for(let pi=0,i=g.pointsAt;pi<g.points.length;pi++,i+=STRIDE){
  const x0=P[i],x1=P[i+1],y0=P[i+2],y1=P[i+3],z0=P[i+4],z1=P[i+5];
  if(!intersects(x0,x1,y0,y1,z0,z1,Q,v.box))continue;
  const p=g.points[pi];let best=null,score=0;const row=pi*words;faceBounds(v,t);
  for(let w=0;w<words;w++)for(let m=mask[row+w];m;m&=m-1){
   const fi=(w<<5)+31-Math.clz32(m&-m);
   if(!intersects(x0,x1,y0,y1,z0,z1,Q,v.facesAt+fi*STRIDE))continue;
   const f=v.faces[fi];if(!faceReady(f,t))continue;
   const val=candidate(p,f,h,tmp,L,pi*L.count+fi,s.stamp,continuous);if(val<=score)continue;
   score=val;best=f;hit.nx=tmp.nx;hit.ny=tmp.ny;hit.nz=tmp.nz;hit.wa=tmp.wa;hit.wb=tmp.wb;hit.wc=tmp.wc;
   hit.depth=tmp.depth;hit.approach=tmp.approach;hit.crossDepth=tmp.crossDepth;
   L.seen[pi*L.count+fi]=s.stamp;L.side[pi*L.count+fi]=tmp.nx*f.nx+tmp.ny*f.ny+tmp.nz*f.nz>0?1:-1;
  }
  if(best){const a=best.a.n,b=best.b.n,c=best.c.n;
   const j=resolvePartContact(p.n,a,b,c,hit,h);if(j<=0)continue;
   if(hit.depth>.002&&hit.crossDepth===0){const n=p.n,{wa,wb,wc,nx,ny,nz}=hit;const inv=n.invMass+wa*wa*a.invMass+wb*wb*b.invMass+wc*wc*c.invMass,mag=Math.min(.012,(hit.depth-.002)*.68)/inv;const dx=nx*mag,dy=ny*mag,dz=nz*mag;n.x+=n.invMass*dx;n.y+=n.invMass*dy;n.z+=n.invMass*dz;a.x-=wa*a.invMass*dx;a.y-=wa*a.invMass*dy;a.z-=wa*a.invMass*dz;b.x-=wb*b.invMass*dx;b.y-=wb*b.invMass*dy;b.z-=wb*b.invMass*dz;c.x-=wc*c.invMass*dx;c.y-=wc*c.invMass*dy;c.z-=wc*c.invMass*dz;}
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
function edges(g,v,s,t,h,stats,L){
 const P=s.boxes,Q=t.boxes,{mask,words}=L;
 for(let pi=0,i=g.pointsAt;pi<g.points.length;pi++,i+=STRIDE){
  const x0=P[i],x1=P[i+1],y0=P[i+2],y1=P[i+3],z0=P[i+4],z1=P[i+5];
  if(!intersects(x0,x1,y0,y1,z0,z1,Q,v.box))continue;
  const p=g.points[pi],a=p.n,row=pi*words;
  for(let w=0;w<words;w++)for(let m=mask[row+w];m;m&=m-1){
   const qi=(w<<5)+31-Math.clz32(m&-m);
   if(!intersects(x0,x1,y0,y1,z0,z1,Q,v.pointsAt+qi*STRIDE))continue;
   const q=v.points[qi],b=q.n;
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
   if(depth>.002){const mag=Math.min(.012,(depth-.002)*.68)/im,dx=nx*mag,dy=ny*mag,dz=nz*mag;a.x+=a.invMass*dx;a.y+=a.invMass*dy;a.z+=a.invMass*dz;b.x-=b.invMass*dx;b.y-=b.invMass*dy;b.z-=b.invMass*dz;}
   tally(stats,j,-j*(vn+.5*im*j)+fr*v2*(1-.5*fr*im));
   if(depth>=0&&vn<-.65){report(s.car,a,nx,ny,nz,-vn,j);report(t.car,b,-nx,-ny,-nz,-vn,j);}
  }
 }
}
function segmentContacts(g,v,s,t,h,stats,L,tmp,hit){
 if(!g.segments.length||!v.segments.length)return;
 faceBounds(g,s);faceBounds(v,t);
 const P=s.boxes,Q=t.boxes,{mask,words}=L,continuous=s.continuous&&t.continuous;
 for(let pi=0,i=g.segmentsAt;pi<g.segments.length;pi++,i+=STRIDE){
  const x0=P[i],x1=P[i+1],y0=P[i+2],y1=P[i+3],z0=P[i+4],z1=P[i+5];
  if(!intersects(x0,x1,y0,y1,z0,z1,Q,v.box))continue;
  const e=g.segments[pi],row=pi*words;if(!e.faces.some(f=>faceReady(f,s)))continue;
  let best=null,score=0;
  for(let w=0;w<words;w++)for(let m=mask[row+w];m;m&=m-1){
   const qi=(w<<5)+31-Math.clz32(m&-m);if(!intersects(x0,x1,y0,y1,z0,z1,Q,v.segmentsAt+qi*STRIDE))continue;
   const f=v.segments[qi];if(!f.faces.some(q=>faceReady(q,t)))continue;
   const idx=pi*L.count+qi,k=edgeCandidate(e,f,h,tmp,L,idx,s.stamp,continuous);if(k<=score)continue;
   score=k;best=f;hit.nx=tmp.nx;hit.ny=tmp.ny;hit.nz=tmp.nz;hit.a=tmp.a;hit.b=tmp.b;hit.c=tmp.c;hit.d=tmp.d;hit.depth=tmp.depth;hit.approach=tmp.approach;
   L.seen[idx]=s.stamp;L.side[idx]=tmp.side;
  }
  if(best){const j=resolveEdgeContact(e,best,hit,h);if(j<=0)continue;tally(stats,j,hit.energyLossJ);
   if(hit.depth>=0&&hit.approach>.65){const {nx,ny,nz,approach:k}=hit;
    if(hit.a>.02)report(s.car,e.a.n,nx,ny,nz,k,j*hit.a);if(hit.b>.02)report(s.car,e.b.n,nx,ny,nz,k,j*hit.b);
    if(hit.c>.02)report(t.car,best.a.n,-nx,-ny,-nz,k,j*hit.c);if(hit.d>.02)report(t.car,best.b.n,-nx,-ny,-nz,k,j*hit.d);
   }
  }
 }
}
export const trafficCounters=()=>({impulses:0,normalImpulseNs:0,peakImpulseNs:0,contactLossJ:0});
export function solveTrafficPair(s,t,h,stats,tmp={},hit={}){
 const P=s.boxes,Q=t.boxes;
 for(const g of s.groups){if(g.open)continue;
  const i=g.box,x0=P[i],x1=P[i+1],y0=P[i+2],y1=P[i+3],z0=P[i+4],z1=P[i+5];
  for(const v of t.groups){if(v.open||!intersects(x0,x1,y0,y1,z0,z1,Q,v.box))continue;
   const plan=pairPlan(g,v,s,t);
   if(v.faces.length)against(g,v,s,t,h,stats,tmp,hit,plan.gv);
   if(g.faces.length)against(v,g,t,s,h,stats,tmp,hit,plan.vg);
   edges(g,v,s,t,h,stats,plan.edges);
   segmentContacts(g,v,s,t,h,stats,plan.segments,tmp,hit);
  }
 }
}
