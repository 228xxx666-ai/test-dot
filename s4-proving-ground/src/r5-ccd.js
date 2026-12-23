/*
 * Continuous sphere casts against convex static station geometry. Uses the
 * actual rounded Minkowski boundary, not the faces of an inflated AABB.
 * Projection on a convex shape produces a supporting plane; advancing to that
 * plane cannot step past first contact. The swept AABB is only a rejection.
 */
const clip=(x,l,h)=>Math.max(l,Math.min(h,x));
export function sweepSphereSolid(x,y,z,X,Y,Z,r,a,pole=false){
 const loX=pole?a.x-a.r:a.minX,hiX=pole?a.x+a.r:a.maxX,loY=pole?0:a.minY,hiY=pole?a.h:a.maxY,loZ=pole?a.z-a.r:a.minZ,hiZ=pole?a.z+a.r:a.maxZ;
 if(Math.max(x,X)+r<loX||Math.min(x,X)-r>hiX||Math.max(y,Y)+r<loY||Math.min(y,Y)-r>hiY||Math.max(z,Z)+r<loZ||Math.min(z,Z)-r>hiZ)return null;
 const vx=X-x,vy=Y-y,vz=Z-z;
 let t=0;
 for(let k=0;k<32;k++){
  const px=x+t*vx,py=y+t*vy,pz=z+t*vz,dy=py-clip(py,loY,hiY);let dx,dz;
  if(pole){dx=px-a.x;dz=pz-a.z;const rho=Math.hypot(dx,dz),f=rho>0?Math.max(0,1-a.r/rho):0;dx*=f;dz*=f;}
  else{dx=px-clip(px,loX,hiX);dz=pz-clip(pz,loZ,hiZ);}
  const d=Math.hypot(dx,dy,dz);if(d<1e-11)return null; // pre-existing interior; use discrete minimum-translation contact
  const nx=dx/d,ny=dy/d,nz=dz/d,closing=-(vx*nx+vy*ny+vz*nz);
  if(closing<=1e-12)return null;
  const gap=d-r;
  if(gap<=1e-8)return {toi:t,nx,ny,nz,depth:0,type:pole?'pole':a.type};
  t+=gap/closing;if(t>=1)return null;
 }return null;
}
