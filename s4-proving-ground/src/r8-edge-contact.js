// The remaining topological gap in vertex/face contact is a crossing of
// two material edges. Use the closest points on two *live* segments and
// their actual four masses, never a rigid hull or a proxy car pose.
const EPS=1e-10,clamp=x=>Math.max(0,Math.min(1,x));
export function buildMaterialEdges(faces){
 const byKey=new Map();
 for(const f of faces){
  if(f.tire)continue; // the tread rows have dense real tyre masses
  for(const [a,b] of [[f.a,f.b],[f.b,f.c],[f.c,f.a]]){
   const key=a.n.id<b.n.id?a.n.id+':'+b.n.id:b.n.id+':'+a.n.id;
   const old=byKey.get(key);
   if(old){old.faces.push(f);continue;}
   const A=a.n,B=b.n,X=(B.rx??B.x)-(A.rx??A.x),Y=(B.ry??B.y)-(A.ry??A.y),Z=(B.rz??B.z)-(A.rz??A.z);
   // Short edges are already overlapping node spheres; do not make a
   // duplicate dense tyre-like strip for them.
   if(X*X+Y*Y+Z*Z<(.9*(a.r+b.r)+.028)**2)continue;
   byKey.set(key,{a,b,faces:[f],box:0});
  }
 }
 return [...byKey.values()];
}
export function edgeCandidate(e,f,h,out,history,i,stamp,continuous){
 const a=e.a.n,b=e.b.n,c=f.a.n,d=f.b.n,
  ux=b.x-a.x,uy=b.y-a.y,uz=b.z-a.z,vx=d.x-c.x,vy=d.y-c.y,vz=d.z-c.z,rx=a.x-c.x,ry=a.y-c.y,rz=a.z-c.z;
 const U=ux*ux+uy*uy+uz*uz,V=vx*vx+vy*vy+vz*vz,W=ux*vx+uy*vy+uz*vz,Dr=rx*ux+ry*uy+rz*uz,Er=rx*vx+ry*vy+rz*vz;
 const det=U*V-W*W;if(det<1e-9*U*V||U<EPS||V<EPS)return 0; // near-parallel endpoint/face already handles the strip
 let t=clamp((W*Er-V*Dr)/det),q=(W*t+Er)/V;
 if(q<0){q=0;t=clamp(-Dr/U);}else if(q>1){q=1;t=clamp((W-Dr)/U);}
 // Vertices are resolved in the standard point/sheet and point/point
 // passes. Only the uncovered interiors of the segments belong here.
 const ra=e.a.r*(1-t)+e.b.r*t,rb=f.a.r*(1-q)+f.b.r*q;
 if(t*t*U<.24*ra*ra||(1-t)*(1-t)*U<.24*ra*ra||q*q*V<.24*rb*rb||(1-q)*(1-q)*V<.24*rb*rb)return 0;
 const x=rx+t*ux-q*vx,y=ry+t*uy-q*vy,z=rz+t*uz-q*vz,
  nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx,invLen=1/Math.sqrt(nx*nx+ny*ny+nz*nz);
 const N=nx*invLen,M=ny*invLen,L=nz*invLen,signed=x*N+y*M+z*L;
 const held=continuous&&history.seen[i]===stamp-1&&history.side[i]!==0;
 const sg=held?history.side[i]:signed>=0?1:-1,depth=ra+rb-sg*signed;
 const p=1-t,r=1-q,jx=p*a.vx+t*b.vx-r*c.vx-q*d.vx,jy=p*a.vy+t*b.vy-r*c.vy-q*d.vy,jz=p*a.vz+t*b.vz-r*c.vz-q*d.vz;
 const closing=-sg*(jx*N+jy*M+jz*L);
 if(depth>=0){history.seen[i]=stamp;history.side[i]=sg;}
 const score=closing+(depth<0?depth/h:Math.min(.58,Math.max(0,depth-.002)*.14/h));
 if(score<=0)return 0;
 out.nx=N*sg;out.ny=M*sg;out.nz=L*sg;out.a=p;out.b=t;out.c=r;out.d=q;out.depth=depth;out.approach=closing;out.side=sg;
 return score;
}
// Distributed normal and Coulomb impulse. Sum(P) and position centre of
// mass are unchanged; position correction is small and only at contact.
// The four actual masses continue to integrate their beams and deform.
export function resolveEdgeContact(e,f,o,h){
 const a=e.a.n,b=e.b.n,c=f.a.n,d=f.b.n,p=o.a,q=o.b,r=o.c,s=o.d,
  nx=o.nx,ny=o.ny,nz=o.nz,I=p*p*a.invMass+q*q*b.invMass+r*r*c.invMass+s*s*d.invMass;
 const vx=p*a.vx+q*b.vx-r*c.vx-s*d.vx,vy=p*a.vy+q*b.vy-r*c.vy-s*d.vy,vz=p*a.vz+q*b.vz-r*c.vz-s*d.vz,
  vn=vx*nx+vy*ny+vz*nz,depth=o.depth;
 const bias=depth<0?depth/h:Math.min(.58,Math.max(0,depth-.002)*.14/h),j=(bias-vn+(depth>=0&&vn< -1.5?-vn*.015:0))/I;
 if(!(j>1e-7))return 0;
 const tx=vx-vn*nx,ty=vy-vn*ny,tz=vz-vn*nz,v2=tx*tx+ty*ty+tz*tz,fr=v2>EPS?Math.min(.27*j/Math.sqrt(v2),1/I):0;
 const x=nx*j-fr*tx,y=ny*j-fr*ty,z=nz*j-fr*tz,ia=p*a.invMass,ib=q*b.invMass,ic=-r*c.invMass,id=-s*d.invMass;
 a.vx+=ia*x;a.vy+=ia*y;a.vz+=ia*z;b.vx+=ib*x;b.vy+=ib*y;b.vz+=ib*z;c.vx+=ic*x;c.vy+=ic*y;c.vz+=ic*z;d.vx+=id*x;d.vy+=id*y;d.vz+=id*z;
 if(depth>.002){const m=Math.min(.012,(depth-.002)*.68)/I,X=nx*m,Y=ny*m,Z=nz*m;
  a.x+=ia*X;a.y+=ia*Y;a.z+=ia*Z;b.x+=ib*X;b.y+=ib*Y;b.z+=ib*Z;c.x+=ic*X;c.y+=ic*Y;c.z+=ic*Z;d.x+=id*X;d.y+=id*Y;d.z+=id*Z;}
 o.energyLossJ=-j*(vn+.5*I*j)+fr*v2*(1-.5*fr*I);return j;
}
