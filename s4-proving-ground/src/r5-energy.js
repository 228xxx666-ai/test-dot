import {twistEnergy} from './body-sections-r9.js';
/*
 * R5 discrete energy audit, SI. The control volume is ALL integrated point
 * masses plus the actual body truss/bushing/fold springs. Wheel & powertrain
 * generalized coordinates are outside it; their nodal interface work is
 * measured, not inferred from a missing amount of kinetic energy.
 */
const vec=(x=0,y=0,z=0)=>({x,y,z});
const KE=n=>.5*n.mass*(n.vx*n.vx+n.vy*n.vy+n.vz*n.vz);
const sq=x=>x*x;
export function beamEnergy(sim,b,force=false){
 if(!force&&b.broken)return 0;
 const a=sim.nodes[b.a],c=sim.nodes[b.b],d=Math.hypot(c.x-a.x,c.y-a.y,c.z-a.z)-b.rest;
 return b._pad&&(sim.parts[b.part].detached||d>=0)?0:.5*b.stiffness*d*d;
}
export function socketEnergy(sim,q,force=false){
 if(!force&&(q.off||sim.parts[q.part].free||(q.legs&&sim.beams[q.legs[0]].broken)))return 0;
 let x=q.node.x,y=q.node.y,z=q.node.z;for(let i=0;i<4;i++){const n=q.base[i],w=q.w[i];x-=w*n.x;y-=w*n.y;z-=w*n.z;}
 return .5*q.k*(x*x+y*y+z*z);
}
export function foldEnergy(sim,q,force=false){
 if(!force&&q.broken)return 0;const a=sim.nodes[q.a],b=sim.nodes[q.b],c=sim.nodes[q.c],w=sim.nodes[q.w];
 const ux=c.x-a.x,uy=c.y-a.y,uz=c.z-a.z,vx=w.x-(q.foam?a.x:b.x),vy=w.y-(q.foam?a.y:b.y),vz=w.z-(q.foam?a.z:b.z);
 const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx,area=Math.hypot(nx,ny,nz);
 if(area<=1e-12)return 0;
 const h=(nx*(b.x-a.x)+ny*(b.y-a.y)+nz*(b.z-a.z))/area;
 if(q.foam&&(h-q.rest)*q.original>=0)return 0;
 return .5*q.k*sq((h-q.rest)*Math.min(1,area/(q.area*.60)));
}
export function nodalMotion(nodes){
 let m=0,cx=0,cy=0,cz=0,px=0,py=0,pz=0,K=0;
 for(const n of nodes){const w=n.mass;m+=w;cx+=w*n.x;cy+=w*n.y;cz+=w*n.z;px+=w*n.vx;py+=w*n.vy;pz+=w*n.vz;K+=KE(n);}
 const im=m>0?1/m:0;cx*=im;cy*=im;cz*=im;const vx=px*im,vy=py*im,vz=pz*im;
 let xx=0,yy=0,zz=0,xy=0,xz=0,yz=0,lx=0,ly=0,lz=0;
 for(const n of nodes){const w=n.mass,x=n.x-cx,y=n.y-cy,z=n.z-cz,a=n.vx-vx,b=n.vy-vy,c=n.vz-vz;
  xx+=w*(y*y+z*z);yy+=w*(x*x+z*z);zz+=w*(x*x+y*y);
  xy-=w*x*y;xz-=w*x*z;yz-=w*y*z;lx+=w*(y*c-z*b);ly+=w*(z*a-x*c);lz+=w*(x*b-y*a);}
 const aa=yy*zz-yz*yz,ab=xz*yz-xy*zz,ac=xy*yz-xz*yy,bb=xx*zz-xz*xz,bc=xy*xz-xx*yz,cc=xx*yy-xy*xy,
  det=xx*aa+xy*ab+xz*ac,usable=det>1e-13*Math.max(1,xx*yy*zz);
 // Degenerate collinear/point set: no invented inverse; return null for
 // unobservable full-body rotation. A complete sedan has full rank.
 const rot=usable?vec((aa*lx+ab*ly+ac*lz)/det,(ab*lx+bb*ly+bc*lz)/det,(ac*lx+bc*ly+cc*lz)/det):null,
  bulkTranslationJ=.5*(px*vx+py*vy+pz*vz),bulkRotationJ=rot ? .5*(rot.x*lx+rot.y*ly+rot.z*lz):null;
 return {massKg:m,com:vec(cx,cy,cz),velocity:vec(vx,vy,vz),linearMomentumNs:vec(px,py,pz),
  angularMomentumAtCOM:vec(lx,ly,lz),inertiaKgM2:{xx,yy,zz,xy,xz,yz},bestFitOmega:rot,kineticJ:K,
  bulkTranslationJ,bulkRotationJ,internalMotionJ:rot?Math.max(0,K-bulkTranslationJ-bulkRotationJ):null};
}
export function createEnergyLedger(sim){
 const sums={},num=['plasticJ','fractureJ','beamDampingJ','nominalDampingJ','contactNormalLossJ',
  'contactFrictionLossJ','contactImpulseNs','selfContactLossJ','externalWorkJ','movingFixtureWorkJ',
  'gravityFieldWorkJ','gravityForceWorkJ','elasticForceWorkJ','elasticDisplacementWorkJ','supportSplitJ','heldContactCount','heldImpulseNs','guardWorkJ','projectionMaxM','contactCount','sweptContactCount','nonfiniteResetCount','selfProjectionWorkJ','worldProjectionWorkJ'];
 let ref=null,audit=false,proj=false,lastG=sim.gravity,adj=[],element=[],cacheKey='',serial=0,stamps=new Uint32Array(0);
 let subset=[],points=[],pre=0;
 function indices(){
  const key=[sim.nodes.length,sim.beams.length,sim.sockets.length,sim.folds.length,sim.bodyTorsion?.bars.length??0].join(':');if(key===cacheKey)return;cacheKey=key;
  adj=sim.nodes.map(()=>[]);element=[];
  const install=(q,fn,ids)=>{const j=element.length;element.push([q,fn]);for(const i of new Set(ids))adj[i].push(j);};
  for(const b of sim.beams)install(b,beamEnergy,[b.a,b.b]);
  for(const q of sim.bodyTorsion?.bars||[])install(q,twistEnergy,q.ids);
  for(const q of sim.folds)install(q,foldEnergy,[q.a,q.b,q.c,q.w]);
  for(const q of sim.sockets)install(q,socketEnergy,[q.node.id,...q.base.map(n=>n.id)]);
  stamps=new Uint32Array(element.length);serial=0;
 }
 function localPotential(){let u=0;for(const j of subset){const e=element[j];u+=e[1](sim,e[0]);}for(const n of points)u+=sim.gravity*n.mass*n.y;return u;}
 function beforeProjection(a,b,c,d){serial++;if(serial===0xffffffff){stamps.fill(0);serial=1;}subset.length=points.length=0;
  for(const n of [a,b,c,d]){if(!n||points.includes(n))continue;points.push(n);for(const j of adj[n.id]||[]){if(stamps[j]!==serial){stamps[j]=serial;subset.push(j);}}}
  pre=localPotential();
 }
 function afterProjection(field){sums[field]+=localPotential()-pre;}
 function zero(){for(const i of num)sums[i]=0;sums.contactImpulseVectorNs=vec();sums.externalImpulseVectorNs=vec();sums.gravityImpulseVectorNs=vec();}
 function snapshot(){
  const m=nodalMotion(sim.nodes);let be=0,so=0,fo=0;
  for(const b of sim.beams)be+=beamEnergy(sim,b);
  for(const q of sim.sockets)so+=socketEnergy(sim,q);
  for(const q of sim.folds)fo+=foldEnergy(sim,q);
  let ws=0,wt=0;const g=sim.runningGear;
  for(const w of g?.wheels||[]){const I=w.spinInertiaKgM2??g.spinInertiaKgM2; if(!Number.isFinite(I)){ws=null;wt=null;break;}
   const v=w.freeW,r=w.right,d=v.x*r.x+v.y*r.y+v.z*r.z;
   // Positive rolling w.omega is about -right relative to the upright.
   ws+=.5*I*(w.omega-d)**2;
   const It=w.transverseInertiaKgM2??g.transverseInertiaKgM2;if(!Number.isFinite(It)){wt=null;continue;}
   if(wt!==null)wt+=.5*It*Math.max(0,v.x*v.x+v.y*v.y+v.z*v.z-d*d);}
  const tor=(sim.bodyTorsion?.bars||[]).reduce((a,q)=>a+twistEnergy(sim,q),0);
  const elasticJ=be+so+fo+tor,gravityPotentialJ=m.massKg*sim.gravity*m.com.y;
  return {...m,wheelSpinJ:ws,wheelTumbleJ:wt,gravityPotentialJ,elasticJ,elasticBeamsJ:be,elasticTorsionJ:tor,elasticFoldsJ:fo,elasticSocketsJ:so,
   accountedMechanicalJ:m.kineticJ+elasticJ+gravityPotentialJ,controlVolume:'all mass nodes + body beams/folds/torsion/bushings; other DOFs exchange work across boundary'};
 }
 function baseline(options){zero();proj=options?.projections??proj;if(proj)indices();lastG=sim.gravity;ref={...snapshot(),step:sim.stepIndex};audit=true;return read();}
 function stop(){audit=proj=false;ref=null;zero();}
 function read(){const o=snapshot(),r={...o,audit,referenceStep:ref?.step??null};for(const k of Object.keys(sums)){
   r[k]=!ref?null:typeof sums[k]==='number'?sums[k]:{...sums[k]};}
  if(!proj)r.worldProjectionWorkJ=r.selfProjectionWorkJ=null;
  r.balanceResidualJ=r.kineticClosureJ=r.materialResidualJ=r.gravityResidualJ=r.forceDriftMismatchJ=r.momentumResidualNs=null;
  r.accountingValid=ref?sums.nonfiniteResetCount===0:null;
  if(ref&&r.accountingValid){const src=sums.externalWorkJ+sums.movingFixtureWorkJ+sums.guardWorkJ+sums.gravityFieldWorkJ,
    sink=sums.plasticJ+sums.fractureJ+sums.beamDampingJ+sums.contactNormalLossJ+sums.contactFrictionLossJ+sums.selfContactLossJ;
   // Positive residual = unaccounted gain. Do not silently call it heat.
   r.balanceResidualJ=o.accountedMechanicalJ-ref.accountedMechanicalJ-src+sink;
   r.materialResidualJ=sums.elasticForceWorkJ+o.elasticJ-ref.elasticJ+sums.plasticJ+sums.fractureJ;
   r.gravityResidualJ=sums.gravityForceWorkJ+o.gravityPotentialJ-ref.gravityPotentialJ-sums.gravityFieldWorkJ;
   r.kineticClosureJ=o.kineticJ-ref.kineticJ-sums.externalWorkJ-sums.elasticForceWorkJ-sums.gravityForceWorkJ-
     sums.guardWorkJ-sums.movingFixtureWorkJ+sums.beamDampingJ+sums.contactNormalLossJ+sums.contactFrictionLossJ+sums.selfContactLossJ;
   r.forceDriftMismatchJ=sums.elasticForceWorkJ-sums.elasticDisplacementWorkJ;
   const p=o.linearMomentumNs,b=ref.linearMomentumNs,j=sums.contactImpulseVectorNs,e=sums.externalImpulseVectorNs,g=sums.gravityImpulseVectorNs;
   r.momentumResidualNs=vec(p.x-b.x-j.x-e.x-g.x,p.y-b.y-j.y-e.y-g.y,p.z-b.z-j.z-e.z-g.z);
  }return r;
 }
 function forceStart(){
  const dg=sim.gravity-lastG, J=sums.gravityImpulseVectorNs;
  for(const n of sim.nodes){n._efx=n.fx;n._efy=n.fy+sim.gravity*n.mass;n._efz=n.fz;n._dfx=n._dfy=n._dfz=0;
   if(dg)sums.gravityFieldWorkJ+=n.mass*dg*n.y;J.y-=n.mass*sim.gravity/sim.hz;}
  lastG=sim.gravity;
 }
 // F·(v_before+v_after)/2 h partitions the exact discrete change in K of
 // the velocity kick. It is not a continuous-time c*v² approximation.
 function integrated(n,vx,vy,vz,h){
  const x=.5*h*(n.vx+vx),y=.5*h*(n.vy+vy),z=.5*h*(n.vz+vz),e=sums.externalImpulseVectorNs;
  n._sx=n.fx-n._efx-n._dfx;n._sy=n.fy+sim.gravity*n.mass-n._efy-n._dfy;n._sz=n.fz-n._efz-n._dfz;
  sums.elasticForceWorkJ+=n._sx*x+n._sy*y+n._sz*z;sums.gravityForceWorkJ-=sim.gravity*n.mass*y;
  sums.externalWorkJ+=n._efx*x+n._efy*y+n._efz*z;e.x+=h*n._efx;e.y+=h*n._efy;e.z+=h*n._efz;
  sums.beamDampingJ-=n._dfx*x+n._dfy*y+n._dfz*z;
 }
 function drift(n,x,y,z){sums.elasticDisplacementWorkJ+=n._sx*x+n._sy*y+n._sz*z;}
 function supportImpulse(n,j,nx,ny,nz,tx,ty,tz,dvx,dvy,dvz,h){
  // Force and persistent reaction act concurrently. Redistribute the
  // cross term of their impulses, rather than inventing heat from the
  // force-only trial velocity at a node which never moved into the wall.
  const norm=.5*j*(dvx*nx+dvy*ny+dvz*nz),fr=.5*(dvx*tx+dvy*ty+dvz*tz);
  sums.contactNormalLossJ+=norm;sums.contactFrictionLossJ+=fr;sums.supportSplitJ-=norm+fr;
  sums.heldContactCount++;sums.heldImpulseNs+=j;
  const k=.5*h*n.invMass,x=k*(j*nx+tx),y=k*(j*ny+ty),z=k*(j*nz+tz);
  sums.externalWorkJ+=n._efx*x+n._efy*y+n._efz*z;sums.beamDampingJ-=n._dfx*x+n._dfy*y+n._dfz*z;
  sums.elasticForceWorkJ+=n._sx*x+n._sy*y+n._sz*z;sums.gravityForceWorkJ-=sim.gravity*n.mass*y;
 }
 function worldImpulse(j,nx,ny,nz,relativeV,otherV,otherIM,totalIM,frictionLoss,tx=0,ty=0,tz=0){
  const v=sums.contactImpulseVectorNs;v.x+=j*nx+tx;v.y+=j*ny+ty;v.z+=j*nz+tz;
  sums.contactCount++;sums.contactImpulseNs+=j;sums.contactNormalLossJ-=j*(relativeV+.5*j*totalIM);
  sums.movingFixtureWorkJ+=j*(otherV-.5*j*otherIM);sums.contactFrictionLossJ+=frictionLoss;
 }
 zero();return {get audit(){return audit;},read,baseline,stop,sums,snapshot,forceStart,integrated,worldImpulse,supportImpulse,drift,get projections(){return proj&&audit;},beforeProjection,afterProjection};
}
