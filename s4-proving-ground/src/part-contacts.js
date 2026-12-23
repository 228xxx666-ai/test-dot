import {exhaustSkin} from './exhaust.js';
/** S4's own deforming contact skin. The triangles below are *physical* surfaces:
 * they address the same moving masses as the beams, not the painted geometry.
 * Nothing is projected to a fixed/undamaged chassis and no crash triggers are used. */
const SKIN=.021, ROAD_TICKS=8, IMPACT_TICKS=4, MIN_AREA2=1e-10;
function skin(name,tri,quad){
 if(name==='exhaust')return exhaustSkin(tri,quad);
 if(name==='chassis'){
  // Floor, firewall, rear bulkhead, roof. No big solid box over the wheelhouses or engine bay.
  for(let i=0;i<10;i++){let k=i*4;quad(k,k+1,k+5,k+4);}
  for(let i of [4,7]){let k=i*4;quad(k,k+1,k+3,k+2);}
  quad(44,45,47,46);quad(46,47,49,48);
 }else if(name.endsWith('Bumper')){
  for(let i=0;i<4;i++){let k=4*i;for(let [a,b] of [[0,2],[2,3],[3,1],[1,0]])quad(k+a,k+b,k+4+b,k+4+a);}
  for(let k of [0,16])quad(k,k+1,k+3,k+2);
 }else if(name==='hood'){
  for(let i=0;i<4;i++)for(let j=0;j<2;j++){let k=i*5+j;quad(k,k+1,k+6,k+5);}
 }else if(name==='trunk'){
  for(let [a,b] of [[0,1],[1,3],[3,5],[5,8],[8,4],[4,2],[2,0]])tri(6,a,b);
 }else if(name.startsWith('door')){
  // Steel below the beltline; the glass surface is removed when its pane opens.
  tri(0,1,7);tri(0,7,10);tri(10,7,3);tri(0,10,2);
  tri(8,9,6);tri(0,1,8);tri(1,9,8);tri(2,3,5,name.slice(4));tri(2,5,4,name.slice(4));
 }else if(name.startsWith('fender')){
  tri(0,1,4);tri(1,2,4);tri(2,5,4);tri(2,3,5);
 }else if(name.startsWith('mirror')){
  tri(0,1,2);tri(0,2,3);tri(0,3,1);tri(1,3,2);
 }else if(name.startsWith('lamp')){
  quad(0,1,2,3);for(let i=0;i<4;i++)tri(i,(i+1)%4,4);
 }else if(name==='engine'){
  for(let [a,b,c,d] of [[0,1,3,2],[4,5,7,6],[0,1,5,4],[2,3,7,6],[0,2,6,4],[1,3,7,5]])quad(a,b,c,d);
 }else if(name==='glassFront'||name==='glassRear'){
  for(let [a,b] of [[0,1],[1,3],[3,2],[2,0]])tri(4,a,b);
 }
}
const allowed=n=>n==='exhaust'||n==='chassis'||n==='engine'||n==='hood'||n==='trunk'||n.endsWith('Bumper')||/^(door|mirror|fender|lamp|glass|tyre_)/.test(n);
const setBox=o=>{o.x0=o.y0=o.z0=Infinity;o.x1=o.y1=o.z1=-Infinity;};
function union(a,b){if(b.x0<a.x0)a.x0=b.x0;if(b.x1>a.x1)a.x1=b.x1;if(b.y0<a.y0)a.y0=b.y0;if(b.y1>a.y1)a.y1=b.y1;if(b.z0<a.z0)a.z0=b.z0;if(b.z1>a.z1)a.z1=b.z1;}
function overlaps(a,b){return a.x0<=b.x1&&a.x1>=b.x0&&a.y0<=b.y1&&a.y1>=b.y0&&a.z0<=b.z1&&a.z1>=b.z0;}
const px=(n,rest)=>rest?n.rx:n.x, py=(n,rest)=>rest?n.ry:n.y, pz=(n,rest)=>rest?n.rz:n.z;
function basis(f,rest=false){
 const {a,b,c}=f,x=px(a,rest),y=py(a,rest),z=pz(a,rest),
  ux=px(b,rest)-x,uy=py(b,rest)-y,uz=pz(b,rest)-z,vx=px(c,rest)-x,vy=py(c,rest)-y,vz=pz(c,rest)-z,
  nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx,det=nx*nx+ny*ny+nz*nz;
 f.ox=x;f.oy=y;f.oz=z;f.lx=ux;f.ly=uy;f.lz=uz;f.mx=vx;f.my=vy;f.mz=vz;
 if(det<MIN_AREA2){f.active=false;return;}
 const k=1/Math.sqrt(det);f.nx=nx*k;f.ny=ny*k;f.nz=nz*k;
 f.uu=(ux*ux+uy*uy+uz*uz)/det;f.vv=(vx*vx+vy*vy+vz*vz)/det;f.uv=(ux*vx+uy*vy+uz*vz)/det;
}
function bary(f,x,y,z,out,tol){
 const u=f.lx*x+f.ly*y+f.lz*z,v=f.mx*x+f.my*y+f.mz*z;
 const wb=f.vv*u-f.uv*v,wc=f.uu*v-f.uv*u,wa=1-wb-wc;
 if(wa< -tol||wb< -tol||wc< -tol)return false;
 const a=Math.max(0,wa),b=Math.max(0,wb),c=Math.max(0,wc),k=1/(a+b+c);out.wa=a*k;out.wb=b*k;out.wc=c*k;return true;
}
// Interpolate both the moving sphere and the triangle at a swept plane crossing.
function sweptBary(f,p,t,out){const q=p.n,A=f.ap,B=f.bp,C=f.cp,u=1-t;
 const ax=u*A.px+t*f.a.x,ay=u*A.py+t*f.a.y,az=u*A.pz+t*f.a.z,
  ux=u*B.px+t*f.b.x-ax,uy=u*B.py+t*f.b.y-ay,uz=u*B.pz+t*f.b.z-az,
  vx=u*C.px+t*f.c.x-ax,vy=u*C.py+t*f.c.y-ay,vz=u*C.pz+t*f.c.z-az,
  dx=u*p.px+t*q.x-ax,dy=u*p.py+t*q.y-ay,dz=u*p.pz+t*q.z-az,
  uu=ux*ux+uy*uy+uz*uz,vv=vx*vx+vy*vy+vz*vz,uv=ux*vx+uy*vy+uz*vz,det=uu*vv-uv*uv;
 if(det<MIN_AREA2)return false;const a=ux*dx+uy*dy+uz*dz,b=vx*dx+vy*dy+vz*dz,wb=(vv*a-uv*b)/det,wc=(uu*b-uv*a)/det,wa=1-wb-wc;
 if(wa<-.009||wb<-.009||wc<-.009)return false;
 const aa=Math.max(0,wa),bb=Math.max(0,wb),cc=Math.max(0,wc),k=1/(aa+bb+cc);out.wa=aa*k;out.wb=bb*k;out.wc=cc*k;return true;
}
function targetSpeed(depth,dt){return depth<0?depth/dt:Math.min(.58,Math.max(0,depth-.002)*.14/dt);}
/** Bilateral by mass, unilateral by contact: an approaching mass gets an impulse
 * against the three mass points at barycentric hit coordinates. The sum of impulses
 * is zero. A separating pair receives no adhesive force or friction impulse. */
export function resolvePartContact(p,a,b,c,h,dt){
 const {wa,wb,wc,nx,ny,nz}=h,vx=p.vx-wa*a.vx-wb*b.vx-wc*c.vx,vy=p.vy-wa*a.vy-wb*b.vy-wc*c.vy,vz=p.vz-wa*a.vz-wb*b.vz-wc*c.vz,
  vn=vx*nx+vy*ny+vz*nz,inv=p.invMass+wa*wa*a.invMass+wb*wb*b.invMass+wc*wc*c.invMass;
 // A small bounded separation speed prevents sinking without flinging jammed sheets apart.
 const bias=targetSpeed(h.depth,dt),j=(bias-vn+(h.depth>=0&&vn< -1.5?-vn*.015:0))/inv;
 if(!(j>1e-7))return 0;
 let tx=vx-vn*nx,ty=vy-vn*ny,tz=vz-vn*nz;
 const vt=Math.sqrt(tx*tx+ty*ty+tz*tz),tf=vt>1e-6?Math.min(.27*j/vt,1/inv):0;
 h.energyLossJ=-j*(vn+.5*inv*j)+tf*vt*vt*(1-.5*inv*tf);
 const ix=j*nx-tf*tx,iy=j*ny-tf*ty,iz=j*nz-tf*tz;
 p.vx+=p.invMass*ix;p.vy+=p.invMass*iy;p.vz+=p.invMass*iz;
 const ia=wa*a.invMass,ib=wb*b.invMass,ic=wc*c.invMass;
 a.vx-=ia*ix;a.vy-=ia*iy;a.vz-=ia*iz;b.vx-=ib*ix;b.vy-=ib*iy;b.vz-=ib*iz;c.vx-=ic*ix;c.vy-=ic*iy;c.vz-=ic*iz;
 // For a definite crossing restore the entry side locally. The correction only
 // closes a fraction of an actual penetration. Its mass-weighted distribution
 // preserves both assemblies' combined centre of mass; we never move a whole part.
 if(h.crossDepth>.001){const proj=h.projectionLedger; if(proj)proj.beforeProjection(p,a,b,c);// A shallow crossing gets at most half a skin of geometric recovery.
  // Beyond one physical skin of penetration, allow a progressively larger
  // return to the entry side; the old absolute emergency ceiling remains.
  // Normal/tangential impulses above are not rescaled by a penetration.
  const repair=Math.min(.035,h.crossDepth,.5*SKIN+.30*Math.max(0,h.crossDepth-SKIN))*.78/inv;
  const x=nx*repair,y=ny*repair,z=nz*repair;
  p.x+=p.invMass*x;p.y+=p.invMass*y;p.z+=p.invMass*z;
  a.x-=ia*x;a.y-=ia*y;a.z-=ia*z;b.x-=ib*x;b.y-=ib*y;b.z-=ib*z;c.x-=ic*x;c.y-=ic*y;c.z-=ic*z;if(proj)proj.afterProjection('selfProjectionWorkJ');}
 return j;
}
export function createPartContacts(sim,enabled=true){
 const groups=[],faces=[],points=[],n=sim.nodes.length,pairLog=Object.create(null),edge=new Map(),tmp={},hit={};
 const edgeKey=(a,b)=>a>b?b*n+a:a*n+b;
 for(const b of sim.beams)if(sim.nodes[b.a].part===sim.nodes[b.b].part)edge.set(edgeKey(b.a,b.b),b);
 const wheelById=Object.fromEntries((sim.runningGear?.wheels||[]).map(w=>['tyre_'+w.key,w]));
 for(const part of Object.values(sim.parts)){
  if(!allowed(part.name))continue;
  const g={name:part.name,part,wheel:wheelById[part.name],points:[],faces:[],away:false,pane:part.name==='glassFront'?'front':part.name==='glassRear'?'rear':null};
  groups.push(g);
  for(const id of part.nodes){const p={n:sim.nodes[id],g};g.points.push(p);points[id]=p;}
  function tri(ai,bi,ci,pane=g.pane){const ia=part.nodes[ai],ib=part.nodes[bi],ic=part.nodes[ci];
   if(ic==null||ib==null||ia==null)throw Error('Missing contact skin node on '+part.name+': '+[ai,bi,ci]);
   const f={pane,a:sim.nodes[ia],b:sim.nodes[ib],c:sim.nodes[ic],ap:points[ia],bp:points[ib],cp:points[ic],g,
    e1:edge.get(edgeKey(ia,ib)),e2:edge.get(edgeKey(ia,ic)),e3:edge.get(edgeKey(ib,ic)),ignore:new Uint8Array(n),side:new Int8Array(n),stamp:new Uint32Array(n),active:true};
   faces.push(f);g.faces.push(f);basis(f,true);
  }
  skin(g.name,tri,(a,b,c,d)=>{tri(a,b,c);tri(a,c,d);});
  // Consecutive physical faces of the larger panels form local strips of
  // floor, pipe, lid or bumper. Their swept bounds are exact unions, not a
  // replacement collision skin. Keep face/node/impulse order unchanged.
  g.blocks=[];g.blockStamp=-1;g.index=groups.length-1;
  if(g.faces.length>8)for(let k=0;k<g.faces.length;k+=8){
   const b={points:[...new Set(g.faces.slice(k,k+8).flatMap(f=>[f.ap,f.bp,f.cp]))]};
   setBox(b);g.blocks.push(b);
  }
 }
 for(const g of groups)g.logKeys=groups.map(v=>g.name<v.name?g.name+'/'+v.name:v.name+'/'+g.name);
 // Mating flanges already in contact in the design pose must not fight their own fasteners.
 // Only that *local* node/face pairing is ignored while both components remain attached.
 for(const f of faces)for(const p of points){if(!p||p.g===f.g)continue;const q=p.n,x=q.rx-f.ox,y=q.ry-f.oy,z=q.rz-f.oz;
  if(Math.abs(x*f.nx+y*f.ny+z*f.nz)<.057&&bary(f,x,y,z,tmp,.08))f.ignore[q.id]=1;}
 const stats={triangles:faces.length,groups:groups.length,updates:0,impulses:0,attachedImpulses:0,looseImpulses:0,normalImpulseNs:0,peakImpulseNs:0,checks:0};
 const getStats=()=>({...stats,crossingRmsM:Math.sqrt(stats.crossingSumSqM2/Math.max(1,stats.crossingSamples)),pairs:{...pairLog}});
 let ticks=0,elapsed=0,period=ROAD_TICKS,possibleSlots=0,rejectedSlots=0;
 function reset(){
  stats.crossingSamples=stats.crossingSumSqM2=stats.crossingMaxM=stats.crossing20mm=stats.crossing60mm=0;
  ticks=0;elapsed=0;period=ROAD_TICKS;possibleSlots=rejectedSlots=0;for(const g of groups)g.blockStamp=-1;stats.updates=stats.impulses=stats.attachedImpulses=stats.looseImpulses=stats.normalImpulseNs=stats.peakImpulseNs=stats.checks=0;
  for(const k of Object.keys(pairLog))delete pairLog[k];
  for(const f of faces){f.bounds=f.geometry=-1;f.stamp.fill(0);f.side.fill(0);}
  for(const g of groups)for(const p of g.points){const q=p.n;p.px=q.x;p.py=q.y;p.pz=q.z;}
 }
 function sample(dt){
  if(!enabled)return;
  elapsed+=dt;if(++ticks<period)return;const h=elapsed;elapsed=0;ticks=0;stats.updates++;
  const startCount=stats.impulses,ref=sim.nodes[sim.parts.chassis.nodes[20]];let quick=false;
  for(const g of groups){setBox(g);g.away=g.wheel?g.wheel.detached:g.part.detached;
   g.open=g.pane&&sim.glass?.panes[g.pane].open;if(g.away)quick=true;
   for(const p of g.points){const q=p.n;
    const xx=q.x+h*q.vx,yy=q.y+h*q.vy,zz=q.z+h*q.vz;
    p.x0=Math.min(q.x,p.px,xx)-SKIN;p.x1=Math.max(q.x,p.px,xx)+SKIN;p.y0=Math.min(q.y,p.py,yy)-SKIN;p.y1=Math.max(q.y,p.py,yy)+SKIN;p.z0=Math.min(q.z,p.pz,zz)-SKIN;p.z1=Math.max(q.z,p.pz,zz)+SKIN;
    union(g,p);
    // Broadphase cadence follows motion *relative to the car*, not the speedometer.
    if(!quick&&!g.wheel){const vx=q.vx-ref.vx,vy=q.vy-ref.vy,vz=q.vz-ref.vz;if(vx*vx+vy*vy+vz*vz>9)quick=true;}
   }
  }
  // Do not fill the wheel arches with invisible surfaces. Spinning tyres participate
  // as contact nodes against detached panels, or against the shell once the wheel is loose.
  for(let i=0;i<groups.length;i++)for(let k=0;k<i;k++){
   const g=groups[i],v=groups[k];if(g.open||v.open||(!g.away&&!v.away&&(g.wheel||v.wheel))||!overlaps(g,v))continue;
   if(v.faces.length)groupPair(g,v,h);if(g.faces.length)groupPair(v,g,h);
  }
  period=quick||stats.impulses!==startCount?IMPACT_TICKS:ROAD_TICKS;
  for(const g of groups)for(const p of g.points){const q=p.n;p.px=q.x;p.py=q.y;p.pz=q.z;}
 }
 function groupPair(g,v,dt){
  // The door may be off the car while its mirror is still bolted to that door.
  const joined=(!g.away&&!v.away)||(g.part.parent===v.name&&!g.part.free)||(v.part.parent===g.name&&!v.part.free);
  for(const p of g.points){if(!overlaps(p,v))continue;
   const q=p.n;let best=null,bestScore=-Infinity;
   const count=v.faces.length,blocks=v.blocks;possibleSlots+=count;
   if(blocks.length&&v.blockStamp!==stats.updates){v.blockStamp=stats.updates;
    for(const box of blocks){setBox(box);for(const n of box.points)union(box,n);}
   }
   for(let fi=0;fi<count;){if(blocks.length&&!(fi&7)&&!overlaps(p,blocks[fi>>3])){
     rejectedSlots+=Math.min(8,count-fi);fi+=8;continue;
    }
    const f=v.faces[fi++];if(joined&&f.ignore[q.id])continue;
    if(f.bounds!==stats.updates){f.bounds=stats.updates;const a=f.ap,b=f.bp,c=f.cp;
     f.x0=Math.min(a.x0,b.x0,c.x0);f.x1=Math.max(a.x1,b.x1,c.x1);f.y0=Math.min(a.y0,b.y0,c.y0);f.y1=Math.max(a.y1,b.y1,c.y1);f.z0=Math.min(a.z0,b.z0,c.z0);f.z1=Math.max(a.z1,b.z1,c.z1);
     const islands=sim.materialIslandByNode;
     f.active=!(f.pane&&sim.glass?.panes[f.pane].open||f.e1?.broken||f.e2?.broken||f.e3?.broken||islands&&(islands[f.a.id]!==islands[f.b.id]||islands[f.a.id]!==islands[f.c.id]));}
    if(!f.active||!overlaps(p,f))continue;stats.checks++;
    if(f.geometry!==stats.updates){f.geometry=stats.updates;basis(f);if(!f.active)continue;
     const A=f.ap,B=f.bp,C=f.cp,u=B.px-A.px,w=B.py-A.py,t=B.pz-A.pz,v1=C.px-A.px,v2=C.py-A.py,v3=C.pz-A.pz,
      nx=w*v3-t*v2,ny=t*v1-u*v3,nz=u*v2-w*v1,area=nx*nx+ny*ny+nz*nz;
     if(area>MIN_AREA2){const m=1/Math.sqrt(area);f.pnx=nx*m;f.pny=ny*m;f.pnz=nz*m;}else{f.pnx=f.nx;f.pny=f.ny;f.pnz=f.nz;}}
    const x=q.x-f.ox,y=q.y-f.oy,z=q.z-f.oz,sd=x*f.nx+y*f.ny+z*f.nz;
    const od=(p.px-f.ap.px)*f.pnx+(p.py-f.ap.py)*f.pny+(p.pz-f.ap.pz)*f.pnz;
    const id=q.id,held=f.side[id]!==0&&f.stamp[id]===stats.updates-1&&f.nx*f.pnx+f.ny*f.pny+f.nz*f.pnz>.72;
    const side=held?f.side[id]:od>0?1:od<0?-1:sd>=0?1:-1,d=sd*side;
    // Same physical face remains one-sided for the duration of a contact; if the
    // mass flies around an edge it can touch the *other* side on returning.
    if(d<0&&od*sd<0){if(!sweptBary(f,p,Math.min(1,Math.max(0,od/(od-sd))),tmp))continue;}
    else if(!bary(f,x,y,z,tmp,.009))continue;
    const svx=q.vx-tmp.wa*f.a.vx-tmp.wb*f.b.vx-tmp.wc*f.c.vx,svy=q.vy-tmp.wa*f.a.vy-tmp.wb*f.b.vy-tmp.wc*f.c.vy,svz=q.vz-tmp.wa*f.a.vz-tmp.wb*f.b.vz-tmp.wc*f.c.vz;
    const approach=-(svx*f.nx+svy*f.ny+svz*f.nz)*side,depth=SKIN-d;
    if(depth<0){const t=-depth/approach;if(!(t>=0&&t<dt)||!bary(f,x+svx*t,y+svy*t,z+svz*t,tmp,.009))continue;}
    const score=approach+targetSpeed(depth,dt);if(score<=Math.max(0,bestScore))continue;
    bestScore=score;best=f;hit.wa=tmp.wa;hit.wb=tmp.wb;hit.wc=tmp.wc;hit.nx=side*f.nx;hit.ny=side*f.ny;hit.nz=side*f.nz;hit.depth=depth;hit.approach=approach;hit.crossDepth=Math.max(0,-d);hit.side=side;
   }
   if(best){hit.projectionLedger=sim.energy?.projections?sim.energy:null;const j=resolvePartContact(q,best.a,best.b,best.c,hit,dt);if(j>0){if(sim.energy?.audit)sim.energy.sums.selfContactLossJ+=hit.energyLossJ;if(hit.crossDepth>.001){stats.crossingSamples++;stats.crossingSumSqM2+=hit.crossDepth*hit.crossDepth;stats.crossingMaxM=Math.max(stats.crossingMaxM,hit.crossDepth);if(hit.crossDepth>.020)stats.crossing20mm++;if(hit.crossDepth>.060)stats.crossing60mm++;}best.side[q.id]=hit.side;best.stamp[q.id]=stats.updates;stats.impulses++;if(g.away||v.away)stats.looseImpulses++;else stats.attachedImpulses++;stats.normalImpulseNs+=j;if(j>stats.peakImpulseNs)stats.peakImpulseNs=j;
     if(best.pane&&hit.depth>=0&&hit.approach>.65&&sim.onGlassContact){
      const nx=-hit.nx,ny=-hit.ny,nz=-hit.nz;for(const [n,w] of [[best.a,hit.wa],[best.b,hit.wb],[best.c,hit.wc]])if(w>.05)sim.onGlassContact(n,nx,ny,nz,hit.approach,j*w);}

     const key=g.logKeys[v.index];pairLog[key]=(pairLog[key]||0)+j;}}
  }
 }
 reset();return {step:sample,reset,stats:getStats,broadphaseStats:()=>({possibleFaceSlots:possibleSlots,cullSlots:rejectedSlots}),get faces(){return faces;},get groups(){return groups;}};
}
