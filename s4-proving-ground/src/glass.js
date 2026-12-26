import {sphereFootprint,normalSkinImpulse} from './r5-glass-footprint.js';
/*
 * S4 / six independent panes. World contact impulses, distortion of each
 * pane's own edge lengths, and loss of planarity of its carrier drive a
 * brittle local failure criterion. No vehicle speed/damage thresholds.
 * Coordinates: u left-to-right on front/rear; nose-to-tail on side lights;
 * v runs from the belt line to the roof on all six. Distances are SI units.
 * Original game model, not OEM glass data or a fracture FEA.
 */
export const PANES=['front','rear','FL','FR','RL','RR'];
const lim=(n,lo,hi)=>Math.max(lo,Math.min(hi,n)), L=(x,y,z)=>Math.sqrt(x*x+y*y+z*z);
const rest=n=>({x:n.rx,y:n.ry,z:n.rz}),dis=(a,b)=>L(a.x-b.x,a.y-b.y,a.z-b.z);
const UV=[[0,0],[1,0],[1,1],[0,1]];
const N=35, COLS=7,ROWS=5, POS=['x','y','z'], VEL=['vx','vy','vz'];
const probeUV=[[.21,.23],[.50,.23],[.79,.23],[.21,.52],[.5,.52],[.79,.52],[.21,.79],[.5,.79],[.79,.79]];
function interpolate(a,u,v,key,out={}){
 const x=(1-u)*(1-v),y=u*(1-v),z=u*v,w=(1-u)*v;
 const k=key==='v'?VEL:POS;
 out.x=x*a[0][k[0]]+y*a[1][k[0]]+z*a[2][k[0]]+w*a[3][k[0]];
 out.y=x*a[0][k[1]]+y*a[1][k[1]]+z*a[2][k[1]]+w*a[3][k[1]];
 out.z=x*a[0][k[2]]+y*a[1][k[2]]+z*a[2][k[2]]+w*a[3][k[2]];return out;
}
function faceFrame(a,target={}){
 const ux=(a[1].x+a[2].x-a[0].x-a[3].x)*.5,uy=(a[1].y+a[2].y-a[0].y-a[3].y)*.5,uz=(a[1].z+a[2].z-a[0].z-a[3].z)*.5,
 vx=(a[3].x+a[2].x-a[0].x-a[1].x)*.5,vy=(a[3].y+a[2].y-a[0].y-a[1].y)*.5,vz=(a[3].z+a[2].z-a[0].z-a[1].z)*.5,
 x=uy*vz-uz*vy,y=uz*vx-ux*vz,z=ux*vy-uy*vx,il=1/Math.max(1e-8,L(x,y,z)),iu=1/Math.max(.03,L(ux,uy,uz)),iv=1/Math.max(.03,L(vx,vy,vz));
 target.x=x*il;target.y=y*il;target.z=z*il;
 target.ux=ux*iu;target.uy=uy*iu;target.uz=uz*iu;target.vx=vx*iv;target.vy=vy*iv;target.vz=vz*iv;
 return target;
}
function warp(a,f){
 // Difference of the two diagonal midpoints, projected in the instantaneous
 // sheet-normal direction; zero for any rigid displacement, including spin.
 return .5*((a[0].x-a[1].x+a[2].x-a[3].x)*f.x+(a[0].y-a[1].y+a[2].y-a[3].y)*f.y+(a[0].z-a[1].z+a[2].z-a[3].z)*f.z);
}
function integer(s){s=(s^s>>>16)>>>0;s=Math.imul(s,0x21f0aaad);s=(s^s>>>15)>>>0;s=Math.imul(s,0x735a2d97);return(s^s>>>15)>>>0;}
// Affine surface stencil for the original opening when the independent
// front/rear sheet leaves. Uses a nearby non-degenerate supporting tetra.
function carrier(p,all){
 const a=all.map(n=>({n,r:rest(n),d:dis(p,rest(n))})).sort((a,b)=>a.d-b.d).slice(0,12);
 let best=Infinity,fit;
 const det=(x,y,z,A,B,C,U,V,W)=>x*(B*W-C*V)+y*(C*U-A*W)+z*(A*V-B*U);
 for(let i=0;i<a.length;i++)for(let j=i+1;j<a.length;j++)for(let h=j+1;h<a.length;h++)for(let k=h+1;k<a.length;k++){
  const q=[a[i],a[j],a[h],a[k]],r=q.map(e=>e.r),o=r[0],v=r.slice(1).map(s=>[s.x-o.x,s.y-o.y,s.z-o.z]),s=[p.x-o.x,p.y-o.y,p.z-o.z];
  const d=det(...v[0],...v[1],...v[2]);if(Math.abs(d)<.018)continue;
  const x=det(...s,...v[1],...v[2])/d,y=det(...v[0],...s,...v[2])/d,z=det(...v[0],...v[1],...s)/d,w=[1-x-y-z,x,y,z];
  const cost=q.reduce((t,e,k)=>t+(w[k]**2+.04)*e.d**2,0)+.13*(w.reduce((t,i)=>t+Math.abs(i),0)-1)**2+.0005/Math.abs(d);
  if(cost<best){best=cost;fit={n:q.map(x=>x.n),w,x:0,y:0,z:0};}
 }
 return fit;
}
function track(o){if(!o)return;let x=0,y=0,z=0;for(let i=0;i<4;i++){let p=o.n[i],k=o.w[i];x+=p.x*k;y+=p.y*k;z+=p.z*k;}o.x=x;o.y=y;o.z=z;}
// Signed altitude of an inner sample over three rim points. Its exact
// gradients sum to zero force AND zero torque. This is a thin plate's
// transverse resistance, missing from an almost coplanar axial truss.
function filmMode(q,k,c,bind=false){
 const A=q.a,B=q.b,C=q.c,P=q.p,ax=bind?'rx':'x',ay=bind?'ry':'y',az=bind?'rz':'z',
   ux=B[ax]-A[ax],uy=B[ay]-A[ay],uz=B[az]-A[az],vx=C[ax]-A[ax],vy=C[ay]-A[ay],vz=C[az]-A[az],
   dx=P[ax]-A[ax],dy=P[ay]-A[ay],dz=P[az]-A[az];
 let nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx,area=L(nx,ny,nz);
 if(area<.041){if(!bind)q.forceN=0;return;}const inv=1/area;nx*=inv;ny*=inv;nz*=inv;
 const h=dx*nx+dy*ny+dz*nz;if(bind){q.h=h;q.d=0;return;}
 const d=h-q.h,gx=(dx-h*nx)*inv,gy=(dy-h*ny)*inv,gz=(dz-h*nz)*inv,
   bx=vy*gz-vz*gy,by=vz*gx-vx*gz,bz=vx*gy-vy*gx,cx=gy*uz-gz*uy,cy=gz*ux-gx*uz,cz=gx*uy-gy*ux,
   ax0=-nx-bx-cx,ay0=-ny-by-cy,az0=-nz-bz-cz;
 const rate=nx*P.vx+ny*P.vy+nz*P.vz+bx*B.vx+by*B.vy+bz*B.vz+cx*C.vx+cy*C.vy+cz*C.vz+ax0*A.vx+ay0*A.vy+az0*A.vz,
   F=lim(-k*d-c*rate,-950,950);
 P.fx+=nx*F;P.fy+=ny*F;P.fz+=nz*F;B.fx+=bx*F;B.fy+=by*F;B.fz+=bz*F;C.fx+=cx*F;C.fy+=cy*F;C.fz+=cz*F;A.fx+=ax0*F;A.fy+=ay0*F;A.fz+=az0*F;q.d=d;q.forceN=F;
}
export function createGlass(sim){
 if(sim.glass)return sim.glass;
 const panes={},list=[],events=[],byNode=new Map(),tmp={},vel={};
 let serial=0,last=-1,epoch=0;
 for(let ii=0;ii<PANES.length;ii++){
  const id=PANES[ii],winds=id==='front'||id==='rear',hostName=winds?(id==='front'?'glassFront':'glassRear'):'door'+id,
   host=sim.parts[hostName];if(!host)throw Error('Missing glazing carrier '+hostName);
  const phys=host.nodes.map(i=>sim.nodes[i]);
  const a=(winds?[0,1,3,2]:[2,3,5,4]).map(i=>phys[i]),ra=a.map(rest),basis=faceFrame(ra);
  const p={id,hostName,material:id==='front'?'laminated':'tempered',host,stage:0,open:false,revision:0,hits:[],fragments:[],
   index:ii,winds,a,basis,footprints:new Map(),contactTag:{part:hostName,tag:'glass-surface'},restWarp:warp(ra,basis),carrier:winds?ra.map(s=>carrier(s,sim.parts.chassis.nodes.map(j=>sim.nodes[j]))):a,
   edges:[],inner:[],modes:[],clamps:[],probe:probeUV.map(([u,v])=>({u,v,w:[(1-u)*(1-v),u*(1-v),u*v,(1-u)*v]})),
   shell:winds?sim.beams.flatMap((b,i)=>b.part===hostName&&b.kind==='panel'?[i]:[]):[],peakDemand:0,
   _queue:new Map(),_cells:new Float32Array(N),_strength:new Float32Array(N),_scrit:id==='front'?.034:.041,_twcrit:id==='front'?.017:.022,
   _last:null,_time:0,_glassLost:false};
  for(let i=0;i<N;i++)p._strength[i]=.93+.14*integer((ii+1)*7919+i*97)/4294967296;
  for(const [i,j] of [[0,1],[1,2],[2,3],[3,0],[0,2],[1,3]])p.edges.push({i,j,d:dis(ra[i],ra[j]),u:(UV[i][0]+UV[j][0])*.5,v:(UV[i][1]+UV[j][1])*.5,angle:Math.atan2(UV[j][1]-UV[i][1],UV[j][0]-UV[i][0])});
  if(winds){
   for(const n of phys.slice(4)){
    const c=interpolate(ra,.5,.5,null,{}),rr=rest(n);p.inner.push({n,offset:(rr.x-c.x)*basis.x+(rr.y-c.y)*basis.y+(rr.z-c.z)*basis.z});
    for(const ix of [[0,1,3],[2,3,1]]){const q={p:n,a:a[ix[0]],b:a[ix[1]],c:a[ix[2]]};filmMode(q,0,0,true);p.modes.push(q);}
   }
   const adhesive=sim.sockets?.filter(q=>q.part===hostName&&q.role==='glazing adhesive')||[];
   if(adhesive.length){for(const q of adhesive){const idx=a.indexOf(q.node);if(idx>=0)p.clamps.push({q,idx});}}
   else for(const bi of host.mounts){const b=sim.beams[bi],idx=a.indexOf(sim.nodes[b.a]);if(idx>=0)p.clamps.push({b,idx});}
  }
  // Map local impacts solely to nearby glass nodes / the stated aperture.
  // Non-adjoining wheels, body clips, car speed and global damage are absent.
  for(const n of sim.nodes){if(!n.contact||n.ry<.76||n.part.startsWith('wheel'))continue;
   const own=n.part===hostName,known=a.indexOf(n);let u,v,d;
   if(known>=0){[u,v]=UV[known];d=0;}else if(winds&&own){u=.5;v=.49;d=.015;}else{
    const rr=rest(n);let dd=Infinity,uu=0,vv=0;for(let j=0;j<=4;j++)for(let i=0;i<=6;i++){
      const pt=interpolate(ra,i/6,j/4,null,tmp),ds=dis(rr,pt);if(ds<dd){dd=ds;uu=i/6;vv=j/4;}}
    d=dd;u=uu;v=vv;
   }
   const direct=own&&(winds||known>=0),limit=direct?.22:.18;if(d>limit)continue;
   if(!byNode.has(n.id))byNode.set(n.id,[]);
   byNode.get(n.id).push({p,u:lim(u,.045,.955),v:lim(v,.055,.945),scale:direct?1:lim((1-d/limit)*.46,0,.42)});
  }
  list.push(p);panes[id]=p;
 }
 function queue(p,u,v,angle,demand,reason){
  if(!(demand>0)||p.open||(p.stage===2&&p.material==='tempered'))return;
  p.peakDemand=Math.max(p.peakDemand,demand);
  if(demand<.83)return;u=lim(u,.035,.965);v=lim(v,.04,.96);
  const cell=lim(Math.floor(v*ROWS),0,ROWS-1)*COLS+lim(Math.floor(u*COLS),0,COLS-1);
  const q=p._queue.get(cell);
  if(!q||demand>q.demand)p._queue.set(cell,{u,v,angle,demand,cell,reason});
 }
 function event(p,type,q){
  const u=q?.u??.5,v=q?.v??.5,angle=q?.angle??0,d=q?.demand??1.5,cell=q?.cell??17,
   seed=integer((p.index+1)*73856093+(cell+13)*19349663+(p.hits.length+1)*83492791),
   e={serial:++serial,pane:p.id,type,u,v,angle,power:lim(d/2.5,0,1),reason:q?.reason||'clearance',seed,time:sim.time};
  p.revision++;if(type==='crack'||type==='craze'){p.hits.push(e);if(p.hits.length>10)p.hits.shift();}p._last=e;
  events.push(e);if(events.length>64)events.shift();return e;
 }
 function startTempered(p,q){
  p.stage=2;const e=event(p,'shatter',q);
  if(p.winds){
   // Rear glazing has six *actual* point masses. Release their mutual
   // members and only THIS pane's fasteners. The main body is untouched.
   for(const i of p.shell)sim.breakBeam(i,'tempered-pane-fracture');for(const i of p.host.mounts)sim.breakBeam(i,'tempered-pane-fracture');
  }
  // A handful of moving cluster centroids tracks clearance of a tempered
  // pane, not a purported simulation of thousands of safety-glass granules.
  // Door-window mass is already in its carrier; these side tracers do not
  // add another copy to the car's mass or influence its momentum.
  for(let j=0;j<3;j++)for(let i=0;i<3;i++){
   const u=(i+.45)/3,v=(j+.50)/3,o=interpolate(p.a,u,v,null,{}),sv=interpolate(p.a,u,v,'v',{}),
    h=integer(e.seed+37*(1+i+3*j))/4294967296,weight=Math.max(.08,1-.75*Math.hypot(u-q.u,v-q.v)),
    // Scattering comes from stored energy with opposing signed velocities.
    kick=((i+j)%2?1:-1)*weight*(.11+.32*h)*lim(q.demand-1,0,3);
   p.fragments.push({u,v,x:o.x,y:o.y,z:o.z,vx:sv.x+kick*p.basis.x,vy:sv.y+kick*p.basis.y,vz:sv.z+kick*p.basis.z});
  }
 }
 function clear(p){
  p.open=true;p.stage=3;p._glassLost=true;
  const e=p._last;event(p,'eject',e?{u:e.u,v:e.v,angle:e.angle,demand:e.power*2.5,reason:'clearance'}:null);
 }
 function flush(p){
  if(!p._queue.size)return;
  const qlist=[...p._queue.values()].sort((a,b)=>b.demand-a.demand);p._queue.clear();
  for(const q of qlist){
   const ratio=q.demand/p._strength[q.cell],prev=p._cells[q.cell];if(ratio<=prev)continue;p._cells[q.cell]=ratio;
   if(ratio<1)continue;
   const near=p.hits.some(h=>Math.hypot(h.u-q.u,h.v-q.v)<.28);
   if(p.stage===0){p.stage=1;event(p,'crack',q);}
   else if(!near&&p.hits.length<6&&ratio>1.17){event(p,'crack',q);}
   // A localized chip and a through-pane fracture are different thresholds.
   // Demand is proportional to sqrt(contact energy); diffuse tempered failure
   // needs ~2.10x the local first-chip energy, not an absolute speed test.
   if(p.material==='tempered'&&p.stage<2&&ratio>=1.45){startTempered(p,q);break;}
   if(p.material==='laminated'&&p.stage<2&&(ratio>=1.75||p.hits.length>=3)){p.stage=2;event(p,'craze',q);}
  }
 }
 function onContact(n,nx,ny,nz,approach,J){
  const matches=byNode.get(n.id);if(!matches)return;
  for(const m of matches){const p=m.p;if(p.open)continue;const b=p.basis,
   incidence=Math.abs(nx*b.x+ny*b.y+nz*b.z),tanX=nx*b.ux+ny*b.uy+nz*b.uz,tanY=nx*b.vx+ny*b.vy+nz*b.vz,
   // Effective energy transferred to a local footprint (hard point), J.
   e=.5*Math.min(J/approach,5.5)*approach*approach*m.scale*(.34+.66*incidence);
   queue(p,m.u,m.v,Math.atan2(tanY,tanX),Math.sqrt(e/(p.material==='laminated'?17:13)),'node-impact');
  }
 }
 function sampleStress(p){
  const a=p.a,b=faceFrame(a,p.basis);for(const e of p.edges){
   const strain=dis(a[e.i],a[e.j])/e.d-1,ratio=Math.abs(strain)*(strain<0?.69:1)/p._scrit; // diagonals also respond to rack before any mount tears
   queue(p,e.u,e.v,e.angle+(strain<0?Math.PI*.5:0),ratio,'rim-strain');
  }
  const flex=warp(a,b)-p.restWarp;
  if(Math.abs(flex)>.006){
   const left=flex>0?.15:.85;
   queue(p,left,.82,Math.atan2(flex,left-.5),Math.abs(flex)/p._twcrit,'rim-twist');
   queue(p,1-left,.19,Math.atan2(-flex,.5-left),.86*Math.abs(flex)/p._twcrit,'rim-twist');
  }
  if(p.winds){
   const c=interpolate(a,.5,.5,null,tmp);
   for(const k of p.inner){const n=k.n,dist=(n.x-c.x)*b.x+(n.y-c.y)*b.y+(n.z-c.z)*b.z-k.offset;
    queue(p,.5,.50,dist>=0?Math.PI*.25:-Math.PI*.25,Math.abs(dist)/(p.material==='laminated'?.028:.062),'sheet-bend');}
   for(const k of p.clamps){const e=k.b,i=k.idx;if(k.q?.off||e?.broken)continue;
    // The local bonded interface can ride a bending aperture. The change in
    // length of an auxiliary axial direction is not the adhesive's opening.
    const d=k.q?k.q.prev:dis(sim.nodes[e.a],sim.nodes[e.b])-e.original;
    // Absolute glass-to-carrier displacement matters; ignore harmless
    // large strain ratios in very short rubber mount members.
    queue(p,UV[i][0],UV[i][1],(i%2?.25:-.25)*Math.PI,Math.abs(d)/.046,'edge-displacement');
   }
  }
 }
 function skinContacts(p,world,h,spherePass=false){
  if(!world?.contact||p.open||p.stage>=2&&p.material==='tempered')return;
  const b=p.basis,a=p.a,lam=p.material==='laminated';
  const rad=.014,shapes=world.contactSpheres;let didContact=false;
  function apply(q,onlySphere=null){
   const {u,v,w}=q,o=interpolate(a,u,v,null,tmp),hit=world.contact(o.x,o.y,o.z,rad,p.contactTag);
   if(!hit||!(hit.depth>0)||onlySphere&&hit.sphere!==onlySphere||!onlySphere&&hit.sphere&&shapes?.includes(hit.sphere))return;
   const nx=hit.nx,ny=hit.ny,nz=hit.nz;if(!Number.isFinite(nx+ny+nz))return;
   const sv=interpolate(a,u,v,'v',vel),vn=(hit.normalSpeed||0)-(nx*sv.x+ny*sv.y+nz*sv.z);
   if(vn<.55)return;let im=0;for(let i=0;i<4;i++)im+=w[i]*w[i]*a[i].invMass;
   if(im<1e-8)return;
   const reduced=im+Math.max(0,hit.invMassN||0),share=im/reduced;
   const incidence=Math.abs(nx*b.x+ny*b.y+nz*b.z),
    energy=.5*Math.min(4.5,1/reduced)*vn*vn*(.48+.52*incidence);
   // A narrow object can strike between the original perimeter masses.
   // Return a finite compliant impulse to the real supporting nodes, rather
   // than letting an unbreakable mathematical surface arrest the whole car.
   const kSkin=lam?5.0e4:3.3e4;
   // A dynamic sphere presses the physical shell: implicit normal spring,
   // with the actual reciprocal inertias. A glancing touch cannot spend
   // all its initial stopping energy at nearly zero transferred impulse.
   const j=onlySphere?normalSkinImpulse(vn,reduced,kSkin,hit.depth,h):Math.min(vn/reduced,(lam?23:11)*(.55+.45*incidence),kSkin*hit.depth*share*h);
   // Contact compliance repairs the shared overlap by impulse rather than
   // directly relocating glass corners/door pose; recoil goes to the head.
   if(j<=0)return;didContact=true;
   // Continuing indentation can spend work in a small patch even if no
   // individual increment reaches the brittle release threshold. Do not
   // sum hypothetical impact energies, stationary pressure, or back-face
   // loading after a pass-through. Relative normal energy removed is exact
   // for this impulse; only the share at the pane is available. The max
   // avoids counting that transfer twice against instantaneous demand.
   const continuity=q.contactTime!=null&&sim.time-q.contactTime<=1.55*h&&q.contactN&&
    nx*q.contactN[0]+ny*q.contactN[1]+nz*q.contactN[2]>.5&&Math.abs(u-(q.contactU??u))+Math.abs(v-(q.contactV??v))<.32;
   // With a rigid striker, the pane provides the compliant interface.
   // The laminated equivalent has two plies; only the outer ply's
   // share is used for a surface crack. This is not a measured material.
   q.localWork=(continuity?q.localWork:0)+(onlySphere?(lam?.5:1):share)*Math.max(0,j*(vn-.5*j*reduced));
   q.contactTime=sim.time;q.contactN=q.contactN||[0,0,0];q.contactN[0]=nx;q.contactN[1]=ny;q.contactN[2]=nz;q.contactU=u;q.contactV=v;
   const workDemand=(.48+.52*incidence)*q.localWork,ratio=Math.sqrt((onlySphere?workDemand:Math.max(energy,workDemand))/(lam?21:15));
   queue(p,u,v,Math.atan2(nx*b.vx+ny*b.vy+nz*b.vz,nx*b.ux+ny*b.uy+nz*b.uz),ratio,'glass-contact');
   if(j>0&&sim.energy?.audit)sim.energy.worldImpulse(j,nx,ny,nz,-vn,hit.normalSpeed||0,hit.invMassN||0,reduced,0);
   if(j>0&&hit.react)hit.react(j);
   for(let i=0;i<4;i++){const n=a[i],f=w[i]*n.invMass*j;n.vx+=f*nx;n.vy+=f*ny;n.vz+=f*nz;}
  }
  if(spherePass&&shapes)for(const sphere of shapes){
   let q=p.footprints.get(sphere);if(!q){q={w:[0,0,0,0]};p.footprints.set(sphere,q);}
   if(sphereFootprint(a,sphere,rad,q))apply(q,sphere);
  }
  if(!spherePass)for(const q of p.probe)apply(q);return didContact;
 }
 function motion(p,h,world){
  if(p.material==='laminated'){
   if(!p.host.detached)return;
   for(const n of p.carrier)track(n);
   let dist=0;for(let i=0;i<4;i++)dist+=dis(p.a[i],p.carrier[i]);
   if(dist>4*.115)clear(p);return;
  }
  if(p.stage!==2)return;let displaced=0;
  if(p.winds){
   for(const n of p.carrier)track(n);
   for(let i=0;i<4;i++)if(dis(p.a[i],p.carrier[i])>.073)displaced++;
   if(displaced>=3){clear(p);return;}
  }else{
   for(const n of p.fragments){
    n.vy-=sim.gravity*h;n.x+=n.vx*h;n.y+=n.vy*h;n.z+=n.vz*h;
    if(world?.height){const ground=world.height(n.x,n.z)+.007;if(n.y<ground){n.y=ground;if(n.vy<0)n.vy*=-.12;n.vx*=.93;n.vz*=.93;}}
    if(dis(n,interpolate(p.a,n.u,n.v,null,tmp))>.082)displaced++;
   }
   if(displaced>=5)clear(p);
  }
 }
 function step(h,world){
  if(last===sim.stepIndex||!(h>0))return;
  last=sim.stepIndex;for(const p of list){if(p.open)continue;
   if(p.material==='laminated'||p.stage<2){sampleStress(p);skinContacts(p,world,h);flush(p);}
   motion(p,h,world);
  }
 }
 function reset(){serial=0;last=sim.stepIndex;epoch++;events.length=0;
  for(const p of list){p.stage=p.revision=0;p.open=false;p._glassLost=false;p.peakDemand=0;p.hits.length=p.fragments.length=0;p._queue.clear();p._cells.fill(0);p.footprints.clear();for(const q of p.probe){q.contactTime=null;q.localWork=0;}p._last=null;faceFrame(p.a,p.basis);}
 }
 const api={panes,events,get serial(){return serial;},get epoch(){return epoch;},point(id,u,v,out={}){const p=panes[id];return p?interpolate(p.a,lim(u,0,1),lim(v,0,1),null,out):null;},
  step,reset,summary(){const a={};let open=0;for(const p of list){a[p.id]=p.stage;if(p.open)open++;}return {serial,open,stages:a};}};
 // Keep the 960-Hz contact observer and the irreversible 120-Hz field
 // sampling independent of rendering or the caller's frame interval.
 sim.onGlassForce=()=>{for(let i=0;i<2;i++){const p=list[i];
  if(p.open||p.stage>=2&&p.material==='tempered')continue;
  const scale=p.stage===0?1:p.stage===1?.7:.24;
  for(const q of p.modes)filmMode(q,15500*scale,35*Math.sqrt(scale));
 }};
 // Finite spherical fixtures are small relative to 1/120 s of travel.
 // Observe them at the actual 960 Hz dynamics rate. Bound each *live pane*,
 // not the chassis: a released window may be metres away from the rest of the car.
 sim.onGlassSubstep=(h,world)=>{const bodies=world?.contactSpheres;if(!bodies?.length)return;
  for(const p of list){if(p.open||p.stage>=2&&p.material==='tempered')continue;const a=p.a,
   x0=Math.min(a[0].x,a[1].x,a[2].x,a[3].x),x1=Math.max(a[0].x,a[1].x,a[2].x,a[3].x),
   z0=Math.min(a[0].z,a[1].z,a[2].z,a[3].z),z1=Math.max(a[0].z,a[1].z,a[2].z,a[3].z);
   let near=false;for(const s of bodies){const r=s.r+.014;if(s.x>=x0-r&&s.x<=x1+r&&s.z>=z0-r&&s.z<=z1+r){near=true;break;}}
   // Do not advance queued generic impacts or stress sampling outside this contact.
   if(near&&skinContacts(p,world,h,true))flush(p);
  }};
 sim.onGlassContact=onContact;sim.onGlassStep=step;sim.glass=api;reset();return api;
}
