// Nearest material coordinates of a finite spherical fixture on a moving
// bilinear pane. The existing glass skin has no added world-space anchors.
// Alternate exact minimisers along each coordinate; also covers edges/corners,
// including a grazing hit which may pass between every fixed nine-point probe.
const clamp=x=>Math.min(1,Math.max(0,x));
export function sphereFootprint(c,s,r,out){
 const pts=c;const R=s.r+r;
 for(const d of ['x','y','z'])if(s[d]<Math.min(pts[0][d],pts[1][d],pts[2][d],pts[3][d])-R||s[d]>Math.max(pts[0][d],pts[1][d],pts[2][d],pts[3][d])+R)return false;
 const a=c[0],b=c[1],e=c[2],d=c[3];
 const ux=b.x-a.x,uy=b.y-a.y,uz=b.z-a.z,vx=d.x-a.x,vy=d.y-a.y,vz=d.z-a.z,
  lx=e.x-d.x-b.x+a.x,ly=e.y-d.y-b.y+a.y,lz=e.z-d.z-b.z+a.z,ox=s.x-a.x,oy=s.y-a.y,oz=s.z-a.z;
 let best=R*R,bu=0,bv=0;for(let seed=0;seed<3;seed++){
  let u=.5,v=[.5,0,1][seed];
  for(let i=0;i<7;i++){
   let x=ux+v*lx,y=uy+v*ly,z=uz+v*lz,n=x*x+y*y+z*z;
   if(n<1e-14)break;const u1=clamp(((ox-v*vx)*x+(oy-v*vy)*y+(oz-v*vz)*z)/n);
   x=vx+u1*lx;y=vy+u1*ly;z=vz+u1*lz;n=x*x+y*y+z*z;
   if(n<1e-14)break;const v1=clamp(((ox-u1*ux)*x+(oy-u1*uy)*y+(oz-u1*uz)*z)/n);
   const shift=Math.abs(u-u1)+Math.abs(v-v1);u=u1;v=v1;if(shift<1e-6)break;
  }
  const prod=u*v,x=ux*u+vx*v+lx*prod-ox,y=uy*u+vy*v+ly*prod-oy,z=uz*u+vz*v+lz*prod-oz,d2=x*x+y*y+z*z;
  if(d2<best){best=d2;bu=u;bv=v;}
 }
 if(best>=R*R)return false;out.u=bu;out.v=bv;
 out.w[0]=(1-bu)*(1-bv);out.w[1]=bu*(1-bv);out.w[2]=bu*bv;out.w[3]=(1-bu)*bv;return true;
}

// Unilateral normal impulse of the finite compliant pane against a moving
// spherical instrument. Units N,s,m; inv is the sum of participating 1/kg.
// Limit to zero relative closing, never an adhesive impulse or extra bounce.
export function normalSkinImpulse(closing,inv,k,depth,h){
 if(!(closing>0&&inv>0&&k>0&&depth>0&&h>0))return 0;
 return Math.min(closing/inv,k*(depth+h*closing)*h/(1+k*h*h*inv));
}
