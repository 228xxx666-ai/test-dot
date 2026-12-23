// The upright's material plane has finite angular inertia. A folded mount
// triangle may change its normal by a large angle in a millisecond; the rim
// cannot. Bushes deliver a finite couple to the actual surviving hardpoints.
// A disconnected wheel keeps its angular momentum (no reset to vehicle yaw).
const vec=()=>({x:0,y:0,z:0});
const dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z;
const cp=(a,b,o)=>{const x=a.y*b.z-a.z*b.y,y=a.z*b.x-a.x*b.z,z=a.x*b.y-a.y*b.x;o.x=x;o.y=y;o.z=z;};
const norm=a=>{const f=1/Math.max(1e-8,Math.hypot(a.x,a.y,a.z));a.x*=f;a.y*=f;a.z*=f;};
function push(n,x,y,z){n.fx+=x;n.fy+=y;n.fz+=z;}
export function createUpright(sim,w){
 const ns=sim.nodes,target={right:vec(),up:vec(),forward:vec()},last={right:vec(),up:vec(),forward:vec()},M=vec(),V=vec(),tmp=vec(),ome=w.freeW,axes=['right','up','forward'];
 const axialI=w.spinInertiaKgM2,It=w.transverseInertiaKgM2,links=w.members;
 function reset(){M.x=M.y=M.z=0;V.x=V.y=V.z=0;ome.x=ome.y=ome.z=0;w.mountTorqueNm=0;}
 // Exact couple: a pair on line AB supplies torque normal to AB. A third
 // pin and its affine foot on AB supply the parallel component. Below the
 // useful area that component fades (a line of pins cannot react torsion).
 function distribute(x,y,z){const order=[1,2,3,0];let A,B,C;for(let i=0;i<4;i++){const m=links[order[i]];if(!m.broken){if(!A)A=ns[m.anchor];else if(!B)B=ns[m.anchor];else{C=ns[m.anchor];break;}}}
  if(!B||w.detached){V.x=V.y=V.z=0;return;}
  const dx=A.x-B.x,dy=A.y-B.y,dz=A.z-B.z,d2=dx*dx+dy*dy+dz*dz,inv=1/Math.max(.018,d2);
  const fx=(y*dz-z*dy)*inv,fy=(z*dx-x*dz)*inv,fz=(x*dy-y*dx)*inv;
  push(A,fx,fy,fz);push(B,-fx,-fy,-fz);
  V.x=dy*fz-dz*fy;V.y=dz*fx-dx*fz;V.z=dx*fy-dy*fx;
  if(!C)return;const t=((C.x-B.x)*dx+(C.y-B.y)*dy+(C.z-B.z)*dz)/Math.max(1e-8,d2);
  const ex=C.x-(B.x+t*dx),ey=C.y-(B.y+t*dy),ez=C.z-(B.z+t*dz),s2=ex*ex+ey*ey+ez*ez;
  const j=(x*dx+y*dy+z*dz)*inv/Math.max(.015,s2);
  const px=(dy*ez-dz*ey)*j,py=(dz*ex-dx*ez)*j,pz=(dx*ey-dy*ex)*j;
  push(C,px,py,pz);push(A,-t*px,-t*py,-t*pz);push(B,-(1-t)*px,-(1-t)*py,-(1-t)*pz);
  V.x+=ey*pz-ez*py;V.y+=ez*px-ex*pz;V.z+=ex*py-ey*px;}
 function orientation(dt,realTarget){
  if(!w.prevBasis){for(const k of axes){if(realTarget)Object.assign(w[k],target[k]);Object.assign(last[k],w[k]);}return;}
  let x=0,y=0,z=0;
  if(realTarget&&!w.detached){
   let ex=0,ey=0,ez=0,tx=0,ty=0,tz=0,n=0;
   for(const a of links)if(!a.broken)n++;
   for(const k of axes){cp(w[k],target[k],tmp);ex+=.5*tmp.x;ey+=.5*tmp.y;ez+=.5*tmp.z;
    cp(last[k],target[k],tmp);tx+=.5*tmp.x/dt;ty+=.5*tmp.y/dt;tz+=.5*tmp.z/dt;Object.assign(last[k],target[k]);}
   const strength=w.mechanical.bearing*Math.max(0,n-1)/3,K=70000*strength,C=180*strength;
   x=K*ex+C*(tx-ome.x);y=K*ey+C*(ty-ome.y);z=K*ez+C*(tz-ome.z);
   // Finite knuckle/bushing torque at yield, not a clamp on vehicle/wheel angular speed.
   const cap=5400*strength,l=Math.hypot(x,y,z);if(l>cap){const q=cap/l;x*=q;y*=q;z*=q;}
   distribute(-x,-y,-z);x=-V.x;y=-V.y;z=-V.z;
  }
  w.mountTorqueNm=Math.hypot(x,y,z);
  const r=w.right,rm=dot(M,r);x+=M.x-rm*r.x;y+=M.y-rm*r.y;z+=M.z-rm*r.z;
  // Carrier rates and the spinning disk share one axis. Gyroscopic exchange is
  // integrated by a norm-preserving Cayley rotation, not explicit Euler growth.
  const k=.5*w.omega*axialI/It*dt,tx=(ome.y*r.z-ome.z*r.y)*k,ty=(ome.z*r.x-ome.x*r.z)*k,tz=(ome.x*r.y-ome.y*r.x)*k;
  const s=2/(1+k*k);ome.x+=s*(tx+k*(ty*r.z-tz*r.y))+x*dt/It;
  ome.y+=s*(ty+k*(tz*r.x-tx*r.z))+y*dt/It;ome.z+=s*(tz+k*(tx*r.y-ty*r.x))+z*dt/It;
  // Exponential map (quaternion increment) keeps axes unit even during a tumble.
  const speed=Math.hypot(ome.x,ome.y,ome.z),h=speed*dt,si=speed>1e-9?Math.sin(h)/speed:dt,co=Math.cos(h),q=speed>1e-9?(1-co)/(speed*speed):.5*dt*dt;
  for(const a of [w.right,w.up]){const xx=a.x,yy=a.y,zz=a.z,ip=ome.x*xx+ome.y*yy+ome.z*zz;
   a.x=co*xx+si*(ome.y*zz-ome.z*yy)+q*ip*ome.x;a.y=co*yy+si*(ome.z*xx-ome.x*zz)+q*ip*ome.y;a.z=co*zz+si*(ome.x*yy-ome.y*xx)+q*ip*ome.z;}
  norm(w.right);const proj=dot(w.right,w.up);w.up.x-=proj*w.right.x;w.up.y-=proj*w.right.y;w.up.z-=proj*w.right.z;norm(w.up);cp(w.up,w.right,w.forward);
 }
 return{target,load:M,reset,orientation,distribute};
}
