import {makeTorsionSections} from './body-sections-r9.js';
import {distributeBodyMass} from './mass-layout-r9.js';
import {createMaterialPaths} from './r5-material-paths.js';
import {buildBodyPaths,FRAME_MATERIALS} from './structure-r5.js';
/*
 * S4 / Orchard: original point-mass / elastic-plastic truss for one fictional
 * sedan. SI units; +Y up, -Z forward. No code, data, meshes or JBeam files
 * from another simulator. References on the general node/beam principle:
 * https://documentation.beamng.com/modding/vehicle/intro_jbeam/
 * https://documentation.beamng.com/modding/vehicle/sections/beams/
 * Equal/opposite axial forces. No chassis rigid body, commanded vehicle pose,
 * impact-speed damage switch or decorative debris spawner.
 */
import {addExhaust} from './exhaust.js';
import {createEnergyLedger,beamEnergy,socketEnergy,foldEnergy} from './r5-energy.js';
export const STRUCTURE_HZ=960;
export const STRUCTURE_STEP=1/STRUCTURE_HZ;
const H=STRUCTURE_STEP, sat=(x,a,b)=>Math.max(a,Math.min(x,b));
const hypot=(x,y,z)=>Math.sqrt(x*x+y*y+z*z);
const vec=(x=0,y=0,z=0)=>({x,y,z});
const emptyWorld={height:()=>0};

// Original material parameters for this coarse discretisation, *not* measured
// material certifications. EA in N, yield and break expressed as length ratios.
// k = EA / rest length, then mass-conditioned for this explicit integrator.
const M={
  ...FRAME_MATERIALS,
  cell:   {ea:9.5e5,y:.079,br:.61,p:83,dr:.16,lim:.31,hard:.22},
  cabin:  {ea:6.4e5,y:.076,br:.62,p:79,dr:.16,lim:.35,hard:.19},
  rail:   {ea:6.9e5,y:.066,br:.82,p:170,dr:.17,lim:.48,hard:.25},
  tip:    {ea:3.15e5,y:.055,br:.84,p:190,dr:.18,lim:.59,hard:.20},
  sheet:  {ea:5.7e4,y:.055,br:.70,p:91,dr:.135,lim:.64},
  bumper: {ea:8.1e4,y:.021,br:.94,p:530,dr:.16,lim:.77,hard:.023},
  skin:   {ea:9.1e4,y:.018,br:.84,p:480,dr:.14,lim:.70,hard:.026},
  door:   {ea:1.95e5,y:.036,br:.79,p:310,dr:.16,lim:.57,hard:.058},
  hinge:  {ea:1.05e5,y:.070,br:.34,p:65,dr:.120,lim:.30},
  glass:  {ea:1.2e5,y:.040,br:.090,p:10,dr:.105,lim:.12},
  mirrorCase:{ea:1.75e5,y:.10,br:2.8,p:95,dr:.17,lim:.12,hard:.19},
  lamp:   {ea:1.55e5,y:.065,br:.45,p:170,dr:.17,lim:.37,hard:.075},
  casting:{ea:1.9e6,y:.105,br:.90,p:29,dr:.115,lim:.42},
  mount:  {ea:5.3e4,y:.103,br:.36,p:47,dr:.185,lim:.31},
};
export function createStructure(options={}){
  const nodes=[],beams=[],parts=Object.create(null),wheels=[],chassisAll=[],sockets=[],folds=[],pedestals=[];
  let dirty=true,acc=0,steps=0,t=0,guardHits=0,broken=0,touched=0,impactSerial=0,extCount=0;
  let cacheStamp=-1;
  let guardCounts=Object.create(null),maxGuardSpeed=0,ccdHits=0;
  let inputTimeDiscarded=0;
  function guard(n,speed,category){const key=n.part+':'+category;guardCounts[key]=(guardCounts[key]||0)+1;
    if(Number.isFinite(speed))maxGuardSpeed=Math.max(maxGuardSpeed,speed);guardHits++;}
  const hitRec={serial:0,speed:0,impulse:0,part:'',time:-10,x:0,y:0,z:0};
  const getPart=(name)=>parts[name]||(parts[name]={
    name,nodes:[],mounts:[],detached:false,tornMounts:0,free:false,
    parent:null,breakStep:-1,mass:0,
  });
  const wheelKey=(x,z)=>(z<0?'F':'R')+(x<0?'L':'R');
  const sim={
    nodes,beams,parts,wheels,folds,sockets,hz:STRUCTURE_HZ,gravity:options.gravity??9.81,
    get time(){return t},get stepIndex(){return steps},lastImpact:hitRec,
    addNode,addBeam,nearest,step,pose,stats,reset,setVelocity,applyForce,breakBeam,observeImpact,
  };

  const en=sim.energy=createEnergyLedger(sim);
  const materialPaths=createMaterialPaths(sim,releaseFold,releaseSocket);
  function addNode(o){
    const p=getPart(o.part||'chassis'),m=Math.max(.07,o.mass??1),i=nodes.length;
    const n={id:i,part:p.name,rx:o.x,ry:o.y,rz:o.z,x:o.x,y:o.y,z:o.z,
      vx:0,vy:0,vz:0,fx:0,fy:0,fz:0,mass:m,invMass:1/m,
      radius:o.radius??.054,contact:o.contact!==false,mu:o.friction??.51,
      grounded:false,tag:o.tag||'',_sumK:0,_sumC:0,
      // Every material point has the same layout before and after touching
      // the ground, a wall, or both in either order. Adding normals on first
      // impact left the 960-Hz beam/tyre loops handling mixed layouts on later ticks.
      _ws:-100,_wnx:0,_wny:0,_wnz:0,_gs:-100,_gnx:0,_gny:0,_gnz:0,
      tyreObstacleContact:false,tyreRadius:0,tyreRimAxis:null,tyreRimHalfWidth:0,tyreObstacleSpeedMps:0,tyreObstacleImpulseNs:0};
    nodes.push(n);p.nodes.push(i);p.mass+=m;dirty=true;
    return i;
  }
  function nearest(x,y,z,part='chassis'){
    let id=-1,best=Infinity;const p=parts[part];if(!p)return -1;
    for(const i of p.nodes){const n=nodes[i],dx=x-n.rx,dy=y-n.ry,dz=z-n.rz,d=dx*dx+dy*dy+dz*dz;
      if(d<best){best=d;id=i;}}
    return id;
  }
  function addBeam(a,b,o={}){
    const n=nodes[a],m=nodes[b];if(!n||!m||a===b)throw Error('invalid truss endpoints');
    const original=o.original??hypot(n.rx-m.rx,n.ry-m.ry,n.rz-m.rz);if(original<.009)throw Error('zero-length member: '+a+' '+b);
    const mat=(typeof o.material==='string'?M[o.material]:o.material)||M.sheet;
    const b0={
      a,b,original,rest:o.rest??original,stiffness:0,damping:0,material:typeof o.material==='string'?o.material:(o.kind==='seat'?'contact':'custom'),zone:o.zone||o.part||n.part,
      _cy:mat.cy||0,_ruptureC:mat.crush||0,_drop:mat.drop||0,_fatigue:mat.fatigue||0,
      _rawK:o.stiffness??(mat.ea*(o.factor??1)/original),
      _hard:o.hardening??mat.hard??0,_rawC:o.damping,_dr:o.dampingRatio??mat.dr,_creep:o.plasticRate??mat.p,
      yieldStrain:o.yieldStrain??mat.y,breakStrain:o.breakStrain??mat.br,
      plasticLimit:o.plasticLimit??mat.lim,kind:o.kind||'panel',part:o.part||n.part,
      broken:false,plastic:0,peakStrain:0,strain:0,yielded:false,damage:0,
      _fa:0,_bolt:null,_isMount:o.kind==='mount',_pad:o.kind==='seat',
    };
    // Raising the elastic slope must not silently raise every crash-yield
    // force by 50%. Keep the initial buckling/flow force of a stamped cell:
    // daily loads see a stiffer section; overload still goes into plastic work.
    if(b0.kind==='skeleton'&&Math.max(Math.abs(n.rz),Math.abs(m.rz))<=1.40){
      b0.yieldStrain/=1.50;b0._cy/=1.50;b0._hard/=1.50;
    }
    const i=beams.length;beams.push(b0);
    if(b0._isMount)getPart(b0.part).mounts.push(i);
    dirty=true;return i;
  }
  function applyForce(i,fx,fy,fz){const n=nodes[i];n.fx+=fx;n.fy+=fy;n.fz+=fz;}
  function breakBeam(i,cause='manual'){
    const b=beams[i];if(!b||b.broken)return false;
    materialPaths.tear(b);
    if(en.audit)en.sums.fractureJ+=beamEnergy(sim,b,true);
    const na=nodes[b.a],nb=nodes[b.b],dx=nb.x-na.x,dy=nb.y-na.y,dz=nb.z-na.z,len=hypot(dx,dy,dz);
    const rate=len>1e-8?((nb.vx-na.vx)*dx+(nb.vy-na.vy)*dy+(nb.vz-na.vz)*dz)/len:0;
    b.breakReason=cause;b.breakStep=steps;b.lastAppliedForceN=b.axialForceN??null;
    // A neighbouring leg, injected cut or glass material event is not a
    // measured failure at that member's own axial threshold.
    b.breakDemandN=b.stiffness*(len-b.rest)+b.damping*rate;
    b.breakForceN=cause==='local-compressive-fold'||cause==='local-tensile-tear'||cause==='ductile-exhaustion'?b.breakDemandN:null;
    b.axialForceN=0;b.broken=true;broken++;
    if(b._isMount){
      const p=parts[b.part];p.tornMounts++;
      // A bolted joint has two or three directional members; losing that
      // fastener removes its remaining directions, not the other bolts.
      if(b._bolt)for(const j of b._bolt)if(!beams[j].broken)breakBeam(j,'same-fastener');
      // A grouped axial direction shares the same physical bolt, but another
      // foot cannot tear just because its neighbours have gone. Its own load
      // continues to act (including the moment left by a missing fastener).
      if(p.tornMounts===p.mounts.length){p.free=p.detached=true;p.breakStep=steps;}
    }
    return true;
  }
  function condition(){
    for(const n of nodes){n._sumK=0;n._sumC=0;n.invMass=1/n.mass;}
    for(const b of beams){nodes[b.a]._sumK+=b._rawK;nodes[b.b]._sumK+=b._rawK;}
    // A conservative per-node diagonal stiffness and damping budget keeps the
    // smallest lamp/mirror masses stable at the same fixed rate as the rails.
    // The correction acts on paired force coefficients, never on a node pose.
    const kb=.76/(H*H),cb=.27/H;
    for(const b of beams){
      const a=nodes[b.a],c=nodes[b.b],mu=a.mass*c.mass/(a.mass+c.mass);
      // Gain acts on the final, mass-conditioned elastic section. Scaling raw EA
      // before conditioning would simply soften the other beams at the same nodes.
      // End rails, bumpers, glass and welded tear lengths keep their own rates.
      const cabinSection=b.kind==='skeleton' && Math.max(Math.abs(a.rz),Math.abs(c.rz))<=1.40;
      b.stiffness=b._rawK*Math.min(1,kb*a.mass/a._sumK,kb*c.mass/c._sumK)*(cabinSection?1.50:1);
      b.damping=b._rawC??(2*b._dr*Math.sqrt(b.stiffness*mu));
      a._sumC+=b.damping;c._sumC+=b.damping;
      b._fa=1-Math.exp(-H*b._creep);
    }
    for(const b of beams){
      const a=nodes[b.a],c=nodes[b.b];
      b.damping*=Math.min(1,cb*a.mass/(a._sumC||1),cb*c.mass/(c._sumC||1));
    }
    for(const q of sockets){
      let im=q.node.invMass;for(let j=0;j<4;j++)im+=q.w[j]*q.w[j]*q.base[j].invMass;
      q.k=Math.min(q.rawK,.35/(H*H*im));q.c=2*(q.dampingRatio??.285)*Math.sqrt(q.k/im);
    }
    for(const q of folds){
      const im=nodes[q.b].invMass+(1-q.t)**2*nodes[q.a].invMass+q.t*q.t*nodes[q.c].invMass+.08*nodes[q.w].invMass;
      q.k=Math.min(q.rawK,.22/(H*H*im));q.damping=.38*Math.sqrt(q.k/im);
    }
    dirty=false;
  }

  // Floor pan / rails, triangulated transverse sections, crush zones, pillars.
  // Lower X±.63 and tower X±.67 serve as genuine reaction points at both axles.
  const stations=[-2.015,-1.67,-1.32,-.97,-.68,-.10,.54,.96,1.31,1.66,1.995],rings=[];
  for(let j=0;j<stations.length;j++){
    const z=stations[j],end=j===0||j===stations.length-1,ax=j===2||j===8;
    const wing=end?.57:(j>=4&&j<=7?.74:.63),
      topW=ax?.67:(end?.69:j>=4&&j<=7?.78:.72),
      floorY=end?.405:.32,topY=ax?.68:end?.68:(j===3||j===4||j===7?.86:j===5||j===6?.885:.73);
    const ring=[];
    for(const [x,y,weight] of [[-wing,floorY,1.15],[wing,floorY,1.15],[-topW,topY,.88],[topW,topY,.88]]){
      const id=addNode({x,y,z,mass:weight*(end?.62:1),part:'chassis',radius:end?.072:.061});
      ring.push(id);chassisAll.push(id);
    }
    rings.push(ring);
  }
  const beamPair=(a,b,material,factor=1,kind='skeleton',o={})=>addBeam(a,b,{material,factor,kind,part:'chassis',...o});
  // Preserve the published chassis ring and roof marker addresses for physical
  // gauges, surface triangles, glazing, and the four live wheel hardpoints.
  const roof=[];
  for(const [z,y,w] of [[-.40,1.37,.615],[.16,1.415,.625],[.72,1.36,.614]]){
    const two=[];for(const sign of [-1,1]){const n=addNode({x:sign*w,y,z,mass:.54,part:'chassis',radius:.047,tag:'roof'});two.push(n);chassisAll.push(n);}roof.push(two);
  }
  sim.sections=buildBodyPaths({stations,rings,roof,beamPair,addNode,fold,nodes});
  for(const s of [-1,1])for(const j of [2,8]){
    const i=s<0?0:1;wheels.push({key:wheelKey(s,stations[j]),x:s*.75,y:.31,z:stations[j],
      anchor:rings[j][2+i],lower:rings[j][i],fore:rings[j-1][i],aft:rings[j+1][i]});
  }
  wheels.sort((a,b)=>a.z-b.z||a.x-b.x);

  // A fastener's receiving land is a material point of an adjoining local
  // tetrahedron of shell/frame nodes. Shape-function weights are fixed in the
  // undeformed material: its target moves and crushes WITH the local frame.
  // A shear bushing removes the free sideways swing of a long two-link pin.
  // Distribute the opposite force across exactly the same four nodes.
  function embedding(id,parent,cell=null){
    const p=nodes[id],arr=(cell||parts[parent].nodes).map(i=>nodes[i]).sort((a,b)=>
      (a.rx-p.rx)**2+(a.ry-p.ry)**2+(a.rz-p.rz)**2-
      ((b.rx-p.rx)**2+(b.ry-p.ry)**2+(b.rz-p.rz)**2)).slice(0,16);
    let best=null,low=Infinity;
    for(let i=0;i<arr.length;i++)for(let j=i+1;j<arr.length;j++)for(let k=j+1;k<arr.length;k++)for(let l=k+1;l<arr.length;l++){
      const a=arr[i],b=arr[j],c=arr[k],d=arr[l],bx=b.rx-a.rx,by=b.ry-a.ry,bz=b.rz-a.rz,cx=c.rx-a.rx,cy=c.ry-a.ry,cz=c.rz-a.rz,
        dx=d.rx-a.rx,dy=d.ry-a.ry,dz=d.rz-a.rz,xx=p.rx-a.rx,yy=p.ry-a.ry,zz=p.rz-a.rz,
        nx=cy*dz-cz*dy,ny=cz*dx-cx*dz,nz=cx*dy-cy*dx,det=bx*nx+by*ny+bz*nz;
      if(Math.abs(det)<(cell?.length===4?.00018:.012))continue;
      const wb=(xx*nx+yy*ny+zz*nz)/det,
        wc=(bx*(yy*dz-zz*dy)+by*(zz*dx-xx*dz)+bz*(xx*dy-yy*dx))/det,
        wd=(bx*(cy*zz-cz*yy)+by*(cz*xx-cx*zz)+bz*(cx*yy-cy*xx))/det,wa=1-wb-wc-wd;
      const weights=[wa,wb,wc,wd],set=[a,b,c,d],sumAbs=weights.reduce((s,n)=>s+Math.abs(n),0);
      if(sumAbs>4.5)continue;
      let local=0,spread=0;for(let h=0;h<4;h++){
        const n=set[h],r2=(n.rx-p.rx)**2+(n.ry-p.ry)**2+(n.rz-p.rz)**2;
        local+=r2*(.05+weights[h]*weights[h]);spread+=r2;
      }
      const score=local+.20*(sumAbs-1)**2+.013*spread+.0007/Math.abs(det);
      if(score<low){low=score;best={base:set,w:weights};}
    }
    if(!best)throw new Error('poor fastener support cell: '+p.part);
    return best;
  }
  function socket(part,id,parent,k,gap,legs,cell=null){
    const e=embedding(id,parent,cell),n=nodes[id],j={part,node:n,base:e.base,w:e.w,rawK:k,gap,legs,
      role:legs?'bracket':'guide',guide:!legs,off:false,peak:0,work:0,fretting:0,prev:0,k:0,c:0,
      bumper:part==='frontBumper'?-1:part==='rearBumper'?1:0};
    sockets.push(j);return j;
  }
  function guide(part,id,k,gap){return socket(part,id,parts[part].parent||'chassis',k,gap,null);}
  function releaseSocket(q,reason,force=null){if(q.off)return;
    if(en.audit)en.sums.fractureJ+=socketEnergy(sim,q,true);
    q.lastAppliedForceN=q.forceN??null;q.breakReason=reason;q.breakStep=steps;q.breakForceN=force;q.forceN=0;q.off=true;}
  function releaseFold(q,reason){if(en.audit)en.sums.fractureJ+=foldEnergy(sim,q,true);
    q.lastAppliedForceN=q.forceN??null;q.breakReason=reason;q.breakStep=steps;q.breakForceN=null;q.forceN=0;q.broken=true;}
  function computeSockets(){
    // The stalk is a short casting: excessive bending of its measured neck
    // tears the foot as a unit before the snagged housing can unravel. This
    // is local material strain, independent of body speed or crash flags.
    for(const j of pedestals){if(j.part.free)continue;
      if(j.neck.some(b=>b.peakStrain>.12))for(const i of j.part.mounts)breakBeam(i,'local-cast-pedestal-neck');
    }
    for(let i=0;i<sockets.length;i++){
      // A mirror bolted to a torn-off door follows that door, not the car.
      // detached means disconnected from the chassis; free means its own bolts tore.
      const q=sockets[i],p=parts[q.part];if(q.off)continue;
      if(p.free){releaseSocket(q,'part-fasteners-released');continue;}
      if(q.legs&&beams[q.legs[0]].broken){releaseSocket(q,'support-leg-fractured');continue;}
      const n=q.node,b=q.base,w=q.w;
      let x=n.x,y=n.y,z=n.z,vx=n.vx,vy=n.vy,vz=n.vz;
      for(let j=0;j<4;j++){const h=b[j],v=w[j];x-=h.x*v;y-=h.y*v;z-=h.z*v;vx-=h.vx*v;vy-=h.vy*v;vz-=h.vz*v;}
      const d2=x*x+y*y+z*z;
      // Carrier feet are backed in compression. Opening/peel and lateral
      // shear expend a short cohesive stroke; repeated positive work tears it.
      // Carrier normal is the local cross-section, never the pose of the car.
      // The end panel can twist independently of the passenger cell. Degenerate
      // supports are allowed to fail; no last-world-frame force is substituted.
      let outward=0,normalRate=0,along=0,alongRate=0;
      if(q.bumper){const rr=rings[q.bumper<0?0:10],l=nodes[rr[0]],r=nodes[rr[1]],u=nodes[rr[q.node.rx<0?2:3]],v=q.node.rx<0?l:r,
        ax=r.x-l.x,ay=r.y-l.y,az=r.z-l.z,bx=u.x-v.x,by=u.y-v.y,bz=u.z-v.z,
        nx=ay*bz-az*by,ny=az*bx-ax*bz,nz=ax*by-ay*bx,L=Math.sqrt(nx*nx+ny*ny+nz*nz);
        if(L>.015){const orient=q.bumper/L;outward=orient*(nx*x+ny*y+nz*z);normalRate=orient*(nx*vx+ny*vy+nz*vz);}
        const al=Math.hypot(ax,ay,az);if(al>.12){along=(ax*x+ay*y+az*z)/al;alongRate=(ax*vx+ay*vy+az*vz)/al;}}
      // A seated carrier is backed in compression; its cross-car sliding slot
      // tolerates more displacement along the flange than in pull-out/peel.
      // Both ends use exactly the same material law, even on a reversed car.
      const comp=outward<0?outward:0,d=Math.sqrt(Math.max(0,d2-.953*comp*comp-.51*along*along));
      if(d>q.peak)q.peak=d;
      // A cohesive fracture envelope depends on maximum available opening
      // energy. Elastic vibration cannot count the same stored energy on every cycle.
      const open=Math.max(0,d-.34*q.gap);
      // Beyond elastic seating travel only *actual dissipated dashpot work*
      // on outward sliding may increment cohesive wear. Ordinary oscillation
      // inside the elastic range is reversible; no repeated elastic energy is
      // assigned to fracture. This is a share of damping, not another heat sink.
      if(q.legs&&d>.45*q.gap&&d2>1e-14){const vr=(x*vx+y*vy+z*vz-.953*comp*normalRate-.51*along*alongRate)/d;
        if(vr>0)q.fretting+=.48*q.c*vr*vr*H*Math.min(1,(d/q.gap-.45)/.45);}
      q.work=Math.max(q.work,.5*q.k*open*open+q.fretting);
      q.prev=d;
      if(d>q.gap*1.17||q.work>q.k*q.gap*q.gap*.23){
        releaseSocket(q,d>q.gap*1.17?'local-opening-limit':'local-cohesive-work',
          hypot(q.k*x+q.c*vx,q.k*y+q.c*vy,q.k*z+q.c*vz));if(q.legs)breakBeam(q.legs[0],'local-'+q.role+'-opening/shear');continue;
      }
      const fx=-(q.k*x+q.c*vx),fy=-(q.k*y+q.c*vy),fz=-(q.k*z+q.c*vz);
      q.forceN=hypot(fx,fy,fz);n.fx+=fx;n.fy+=fy;n.fz+=fz;
      if(en.audit){const cx=-q.c*vx,cy=-q.c*vy,cz=-q.c*vz;
        n._dfx+=cx;n._dfy+=cy;n._dfz+=cz;en.sums.nominalDampingJ+=q.c*(vx*vx+vy*vy+vz*vz)*H;
        for(let j=0;j<4;j++){const h=b[j],v=w[j];h._dfx-=v*cx;h._dfy-=v*cy;h._dfz-=v*cz;}}

      for(let j=0;j<4;j++){const h=b[j],v=w[j];h.fx-=v*fx;h.fy-=v*fy;h.fz-=v*fz;}
    }
  }

  // A signed sheet-fold coordinate: normal offset of b from the a--c chord.
  // w is a local transverse witness. The exact four point gradients make this
  // mode invariant to any translation or rotation (even on flying debris).
  // Under overload the stress-free curvature changes permanently; small
  // vibrations see the original elastic stiffness about that new curvature.
  function fold(part,a,b,c,w,k,yieldM,limit,foam=false){
    const A=nodes[a],B=nodes[b],C=nodes[c],W=nodes[w],ux=C.rx-A.rx,uy=C.ry-A.ry,uz=C.rz-A.rz,
      vx=W.rx-(foam?A.rx:B.rx),vy=W.ry-(foam?A.ry:B.ry),vz=W.rz-(foam?A.rz:B.rz),du=ux*ux+uy*uy+uz*uz,
      f=sat(((B.rx-A.rx)*ux+(B.ry-A.ry)*uy+(B.rz-A.rz)*uz)/du,.02,.98),
      nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx,area=hypot(nx,ny,nz),
      h=((B.rx-A.rx-f*ux)*nx+(B.ry-A.ry-f*uy)*ny+(B.rz-A.rz-f*uz)*nz)/area;
    if(area<.002)return;
    const mu=1/(1/B.mass+(1-f)**2/A.mass+f*f/C.mass+.07/W.mass);
    folds.push({part,a,b,c,w,foam,original:h,rest:h,plastic:0,peak:0,yielded:false,broken:false,t:f,k,
      rawK:k,damping:.38*Math.sqrt(k*mu),area,yieldM,limit,last:h});
  }
  function computeFolds(){
    for(let j=0;j<folds.length;j++){
      const q=folds[j];if(q.broken)continue;
      const A=nodes[q.a],B=nodes[q.b],C=nodes[q.c],W=nodes[q.w],f=q.t,uf=1-f,
        ux=C.x-A.x,uy=C.y-A.y,uz=C.z-A.z,vx=W.x-(q.foam?A.x:B.x),vy=W.y-(q.foam?A.y:B.y),vz=W.z-(q.foam?A.z:B.z),
        rx=B.x-A.x-f*ux,ry=B.y-A.y-f*uy,rz=B.z-A.z-f*uz;
      let nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx,area=hypot(nx,ny,nz);
      if(area<q.area*.07){releaseFold(q,'degenerate-fold-area');continue;}const inv=1/area;nx*=inv;ny*=inv;nz*=inv;
      const h=nx*rx+ny*ry+nz*rz;
      q.last=h;q.peak=Math.max(q.peak,Math.abs(h-q.original));
      const initialRest=q.rest;
      let dh=h-q.rest,over=Math.abs(dh)-(q.yieldM+.038*Math.abs(q.plastic));
      if(q.foam&&dh*q.original>=0){q.forceN=0;continue;}
      if(over>0){
        const next=q.rest+Math.sign(dh)*over*.52;
        if(q.part==='chassis'&&Math.abs(next-q.original)>q.limit){releaseFold(q,'plastic-curvature-exhaustion');continue;}
        q.rest=sat(next,q.original-q.limit,q.original+q.limit);q.plastic=q.rest-q.original;
        q.yielded=Math.abs(q.plastic)>.002;dh=h-q.rest;
      }
      const gx=(rx-h*nx)*inv,gy=(ry-h*ny)*inv,gz=(rz-h*nz)*inv,
        hx=vy*gz-vz*gy,hy=vz*gx-vx*gz,hz=vx*gy-vy*gx,wx=gy*uz-gz*uy,wy=gz*ux-gx*uz,wz=gx*uy-gy*ux,
        ax=-uf*nx-hx-(q.foam?wx:0),ay=-uf*ny-hy-(q.foam?wy:0),az=-uf*nz-hz-(q.foam?wz:0),bx=nx-(q.foam?0:wx),by=ny-(q.foam?0:wy),bz=nz-(q.foam?0:wz),cx=-f*nx+hx,cy=-f*ny+hy,cz=-f*nz+hz,
        rate=ax*A.vx+ay*A.vy+az*A.vz+bx*B.vx+by*B.vy+bz*B.vz+cx*C.vx+cy*C.vy+cz*C.vz+wx*W.vx+wy*W.vy+wz*W.vz,
        soften=Math.min(1,area/(q.area*.60)),
        effectiveDamping=q.foam&&rate*q.original>=0?0:q.damping,
        F=-(q.k*dh+effectiveDamping*rate)*soften*soften;
      q.forceN=F;
      if(en.audit){const coef=soften*soften,FD=-effectiveDamping*rate*coef;
        if(q.rest!==initialRest)en.sums.plasticJ+=.5*q.k*coef*((h-initialRest)**2-dh*dh);
        en.sums.nominalDampingJ+=effectiveDamping*rate*rate*coef*H;
        A._dfx+=FD*ax;A._dfy+=FD*ay;A._dfz+=FD*az;B._dfx+=FD*bx;B._dfy+=FD*by;B._dfz+=FD*bz;
        C._dfx+=FD*cx;C._dfy+=FD*cy;C._dfz+=FD*cz;W._dfx+=FD*wx;W._dfy+=FD*wy;W._dfz+=FD*wz;}
      A.fx+=F*ax;A.fy+=F*ay;A.fz+=F*az;B.fx+=F*bx;B.fy+=F*by;B.fz+=F*bz;
      C.fx+=F*cx;C.fy+=F*cy;C.fz+=F*cz;W.fx+=F*wx;W.fy+=F*wy;W.fz+=F*wz;
    }
  }
  // Detachable components have independent mass, volume, triangulation and
  // explicit finite-strength mount beams. They never become cosmetic props.
  function component(name,coords,mass,material,mountOptions={}){
    const p=getPart(name),n=coords.length;
    for(const [x,y,z] of coords)addNode({x,y,z,part:name,mass:mass/n,
      radius:mountOptions.nodeRadius??.044,friction:material==='glass'?.34:.53});
    for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){
      if(mountOptions.localSpan&&Math.abs(coords[i][0]-coords[j][0])>mountOptions.localSpan)continue;
      const link=mountOptions.link?mountOptions.link(i,j,coords):1;if(!link)continue;
      addBeam(p.nodes[i],p.nodes[j],{part:name,kind:'panel',material,
        factor:((i+j)%3===0?.81:1)*link});
    }
    const parent=mountOptions.parent||'chassis';p.parent=parent;
    const ids=mountOptions.indices||coords.map((_,i)=>i);
    for(const index of ids){
      const id=p.nodes[index],node=nodes[id],cand=[],land=typeof mountOptions.bindCell==='function'?mountOptions.bindCell(index,node):mountOptions.bindCell;
      for(const aj of land||getPart(parent).nodes){
        const a=nodes[aj],dx=a.rx-node.rx,dy=a.ry-node.ry,dz=a.rz-node.rz,l=hypot(dx,dy,dz);
        if(l<(land?.length===4?.015:.088))continue;
        cand.push({id:aj,l,x:dx/l,y:dy/l,z:dz/l});
      }
      cand.sort((a,b)=>a.l-b.l);
      const near=cand[0],selected=[near];
      if(!near)throw Error('missing anchor for '+name);
      // Select a second attachment axis not almost parallel to the first.
      let ib=-1,score=Infinity;
      for(let j=1;j<Math.min(cand.length,21);j++){
        const c=cand[j],dot=Math.abs(c.x*near.x+c.y*near.y+c.z*near.z),
          cost=c.l*(1+.70*dot*dot);
        if(cost<score){score=cost;ib=j;}
      }
      if(ib>=0)selected.push(cand[ib]);
      // Four rubber drivetrain brackets need vertical, transverse and fore/aft
      // reaction paths. Two nearly horizontal links alone let a heavy engine
      // roll downward like a pendulum despite small axial extension.
      if(mountOptions.tripod&&ib>=0){
        const q=cand[ib],cx=near.y*q.z-near.z*q.y,cy=near.z*q.x-near.x*q.z,cz=near.x*q.y-near.y*q.x;
        let third=null,rank=-1;
        for(let j=1;j<Math.min(cand.length,32);j++){if(j===ib)continue;
          const c=cand[j],volume=Math.abs(cx*c.x+cy*c.y+cz*c.z);
          const merit=volume*(.5+.65*Math.abs(c.y))/(.20+c.l);
          if(merit>rank){rank=merit;third=c;}
        }
        if(third)selected.push(third);
      }
      const strong=typeof mountOptions.reinforce==='function'?mountOptions.reinforce(index,node):1;
      const bolt=[];
      for(const c of selected){
        bolt.push(addBeam(id,c.id,{part:name,kind:'mount',material:'mount',
          factor:(mountOptions.k??1)*strong,
          yieldStrain:(mountOptions.yield??.083)*Math.sqrt(strong),
          breakStrain:(mountOptions.br??.31)*Math.sqrt(strong),
          plasticRate:mountOptions.creep??55,plasticLimit:mountOptions.plim??.29}));
      }
      for(const id of bolt)beams[id]._bolt=bolt;
      if(mountOptions.socket){
        const def=mountOptions.socket(index,node);
        const jnt=socket(name,id,parent,def[0],def[1],bolt,land);
        jnt.role=def[2]||'bracket';if(def[3]!=null)jnt.dampingRatio=def[3];
      }
    }
    return p;
  }
  const xyzBox=(x0,x1,y0,y1,z0,z1)=>{
    const a=[];for(const z of [z0,z1])for(const y of [y0,y1])for(const x of [x0,x1])a.push([x,y,z]);return a;};
  // The bumper is a box-section crash beam with five cross-car stations,
  // not a single rigid shell. The opening can fold locally between stations.
  for(const s of [-1,1]){
    const front=s<0,bum=front?'frontBumper':'rearBumper',p=[];
    for(const x of [-.78,-.40,0,.40,.78])for(const y of [.39,.575])for(const inner of [false,true]){
      const z=s*(inner?2.057:2.218)+s*(1-Math.abs(x)/.78)*.023;
      p.push([x,y,z]);
    }
    const ids=[1,3,9,11,17,19]; // outer sliding clips plus central upper/lower receiver; not a free 1.6 m ribbon.
    const bk=component(bum,p,front?15:13,'bumper',{indices:ids,k:1.06,yield:.065,br:.92,plim:.03,bindCell:i=>(i<4||i>16)?sim.sections.bumperCells[front?0:1][i<4?0:1]:[...rings[front?0:10],...rings[front?1:9],...sim.sections.bridge[front?0:1],...sim.sections.barCenter[front?0:1]],
      // Short polymer/steel clip stack: roughly one centimetre of
      // shear/peel travel, rather than a rubber tether spanning the crush box.
      // Pure compression first loads the backing; accumulating peel work at
      // the flange can finally release a cover which has already folded.
      socket:i=>[(i===9||i===11)?1.85e5:2.9e5,(i===9||i===11)?.025:.023,'carrier'],link:(i,j)=>{
        const k=Math.floor(i/4),l=Math.floor(j/4);
        return (l-k>1)?0:k===l?((i%2)!==(j%2)?1.05:1.29):i%4===j%4?1.32:.58;
      },nodeRadius:.05});
    for(let i=1;i<4;i++)for(let row=0;row<4;row++){
      const n=bk.nodes;fold(bum,n[(i-1)*4+row],n[i*4+row],n[(i+1)*4+row],n[i*4+(row^2)],
        63000,.008,.28);
    }
    // Cellular core between the cover's two skins. A few flexible axial ribs
    // alone admit an inside-out section: their lengths grow again on the wrong
    // side. This signed compression coordinate has a finite crush stroke, then
    // densifies. It cannot pull either layer in tension or anchor the bumper to
    // the car. Equal and opposite gradients follow the same four panel masses.
    for(let i=0;i<5;i++)for(let row=0;row<2;row++){
      const n=bk.nodes,k=4*i+2*row,other=4*(i<4?i+1:i-1)+2*row;
      fold(bum,n[k+1],n[k],n[other+1],n[(k^2)+1],138000,.021,.057,true);
    }
    // Compression taken by two inner carrier feet, not stretched bungee fibres.
    for(let i=0;i<2;i++){
      seat(bum,i?12:4,sim.sections.bridge[front?0:1][i],89000,110);
      seat(bum,i?14:6,rings[front?0:10][2+i],54000,82);
    }
  }
  function lid(zs,ys,ws,latch){
    const a=[];zs.forEach((z,i)=>{for(const s of [-1,1])a.push([s*ws[i],ys[i],z]);});
    a.push([0,ys[1]+.027,zs[1]],[0,ys[1]-.085,zs[1]+.05],[0,ys[latch]-.027,zs[latch]]);return a;
  }
  // Two-dimensional stamped bonnet: three top gauge points and two channel
  // flanges per longitudinal section. No long diagonals bypass the fold zone.
  {
    const p=[],zs=[-2.03,-1.765,-1.44,-1.14,-.84],ws=[.67,.711,.732,.729,.704],ys=[.815,.841,.855,.884,.91];
    for(let i=0;i<5;i++){
      const w=ws[i],z=zs[i],y=ys[i];
      p.push([-w,y,z],[0,y+.024+(i===2?.014:0),z],[w,y,z],
        [-w*.53,y-.043,z+.012],[w*.53,y-.043,z+.012]);
    }
    const hood=component('hood',p,18,'skin',{
      indices:[20,22,1],k:1.43,yield:.075,br:.98,plim:.025,reinforce:i=>i===1?.9:1.28,
      socket:i=>[i===1?2.6e5:3.7e5,i===1?.082:.095,i===1?'latch':'hinge'],
      link:(i,j)=>{
        const a=Math.floor(i/5),b=Math.floor(j/5);
        if(b-a>1||Math.abs(p[i][0]-p[j][0])>1.08)return 0;
        // Turned-over and bonded longitudinal edge flange: doubled sheet
        // load path, separate from the thin single-skin middle of the lid.
        const hem=j-i===5&&(i%5===0||i%5===2);
        return a===b?.96:hem?1.22*1.55:i%5===j%5?1.22:.64;
      },nodeRadius:.034});
    for(let i=1;i<4;i++)for(let j=0;j<3;j++){
      const n=hood.nodes;fold('hood',n[(i-1)*5+j],n[i*5+j],n[(i+1)*5+j],n[i*5+(j===2?1:j+1)],
        j===1?52000:67000,.009,.32);
    }
    for(let i=0;i<5;i++){
      const n=hood.nodes;fold('hood',n[i*5],n[i*5+1],n[i*5+2],n[(i===4?i-1:i+1)*5+1],51000,.008,.26);
    }
  }
  // Boot: paired forward hinges and an actual centre striker. Two separated
  // elastomer locators suppress diagonal rocking on the closed opening; they
  // release on excessive travel or when a real fastener tears. No world anchor.
  {
    const boot=component('trunk',lid([1.13,1.61,2.035],[.93,.915,.842],[.67,.714,.69],2),14,'skin',
      {indices:[0,1,8],k:1.43,yield:.078,br:.96,plim:.037,reinforce:i=>i===8?.91:1.28,
        socket:i=>[i===8?3.5e5:4.7e5,i===8?.070:.090,i===8?'latch':'hinge'],nodeRadius:.034});
    const n=boot.nodes;
    for(let i=0;i<2;i++){
      guide('trunk',n[4+i],1.2e5,.032).dampingRatio=.43;guide('trunk',n[2+i],1.04e5,.026).dampingRatio=.43;
      fold('trunk',n[i],n[2+i],n[4+i],n[6],5.3e4,.012,.27);
      // The centre underside is a folded inner stamping, not a freely
      // flapping point under the lid. These modes join only lid masses.
      fold('trunk',n[i],n[7],n[4+i],n[3-i],96000,.011,.20);
    }
    fold('trunk',n[2],n[6],n[3],n[8],7.9e4,.012,.23);
    fold('trunk',n[4],n[8],n[5],n[6],8.4e4,.013,.21);
  }
  for(const s of [-1,1]){
    const side=s<0?'L':'R';
    for(const front of [true,false]){
      const z=front?-1.32:1.31,key=(front?'F':'R')+side;
      const coords=[[s*.837,.408,z-.54],[s*.86,.653,z-.29],[s*.862,.755,z+.13],[s*.835,.412,z+.55],
        [s*.778,.844,z-.45],[s*.767,.877,z+.51],[s*.676,.686,z+.025]];
      // The rear quarter belongs to the shell: sill, C-pillar base, rear
      // apron and inner wheelhouse form a flange around the wheel opening.
      // The arch between those lands is free to bend and retain a crease.
      if(front){
        const name='fender'+key,wing=component(name,coords,7,'skin',{indices:[0,3,4,5],k:.78,yield:.096,br:.69,plim:.17,nodeRadius:.037,
          socket:()=>[1.22e5,.066,'bolted flange'],link:(i,j)=>[[1,4],[2,4,6],[3,4,5,6],[5,6],[6],[6]][i]?.includes(j)?1:0});
        const n=wing.nodes;fold(name,n[0],n[1],n[2],n[4],47000,.012,.20);fold(name,n[1],n[2],n[3],n[5],47000,.012,.20);
      }
      else{
        const name='fender'+key,quarter=component(name,coords,13,'skin',
          {indices:[0,3,4,5,6],k:1.58,yield:.085,br:1.04,plim:.055,
            socket:i=>[i===6?3.2e5:4.4e5,i===6?.078:.098,'weld flange'],nodeRadius:.037});
        const n=quarter.nodes;
        fold(name,n[0],n[1],n[2],n[4],5.4e4,.013,.19);
        fold(name,n[1],n[2],n[3],n[5],5.4e4,.013,.19);
      }
    }
    for(const front of [true,false]){
      const za=front?-.807:.142,zb=front?.119:1.065,key=(front?'F':'R')+side,
        zta=front?-.39:.165,ztb=front?.10:.761;
      const coords=[[s*.826,.388,za],[s*.835,.39,zb],[s*.862,.876,za],[s*.862,.874,zb],
        [s*.628,1.338,zta],[s*.628,1.35,ztb],[s*.710,.65,(za+zb)/2],[s*.842,.69,zb],
        [s*.678,.455,za+.11],[s*.682,.742,zb-.09],[s*.777,.900,(za+zb)/2]];
      const name='door'+key;
      const door=component(name,coords,front?34:29,'door',
        {indices:[0,2,7],k:1.70,yield:.074,br:.98,plim:.032,reinforce:i=>i===7?.90:1.40,
          socket:i=>[i===7?4.8e5:6.1e5,i===7?.048:.063,i===7?'latch':'hinge'],
          nodeRadius:.042});
      // Seated door: compliant locating wedges and the window-frame rebates
      // transmit small loads to the adjoining aperture. They unlatch on
      // excessive local travel or when the actual latch fastener has opened.
      for(const j of [1,3,4,5])guide(name,door.nodes[j],j<4?1.9e5:1.05e5,j<4?.026:.030);

    }
    const mx=.932;
    // Keep the 1.5 kg moving housing, but carry it on the sail panel of
    // its actual door. The broad cast collar bears against the sail at both upper and lower edges;
    // the two extremities of the housing are NOT pinned to an invisible body.
    const mirror=component('mirror'+side,[[s*(mx-.041),.943,-.705],[s*(mx+.065),.982,-.647],[s*(mx+.070),1.050,-.693],[s*(mx-.027),1.025,-.774],
      [s*.852,.947,-.765],[s*.841,1.005,-.730]],1.5,'mirrorCase',
      {parent:'doorF'+side,indices:[0,4,5],k:.72,yield:.080,br:.88,plim:.040,
        socket:()=>[9.5e4,.016,'sail plate',.48],nodeRadius:.024});
    // The inboard upper lip seats on a local elastomer wedge. It takes
    // ordinary shake, can open on a sideswipe, and is not another retaining bolt.
    guide('mirror'+side,mirror.nodes[3],8.0e4,.014);
    mirror.castPedestal=true;
    {const n=mirror.nodes,head=new Set([n[1],n[2]]),foot=new Set([n[4],n[5]]);
     pedestals.push({part:mirror,neck:beams.filter(b=>head.has(b.a)&&foot.has(b.b))});}

    for(const front of [true,false]){
      const zs=front?-1:1,key=(front?'F':'R')+side;
      const lamp=component('lamp'+key,[[s*.59,.696,zs*2.045],[s*.796,.690,zs*1.989],[s*.793,.791,zs*1.962],[s*.599,.783,zs*2.044],[s*.68,.735,zs*1.927]],front?2.5:2,'lamp',
        {indices:[0,2,4],k:.80,br:1.06,yield:.112,plim:.075,nodeRadius:.029,bindCell:sim.sections.optical[front?0:1][s<0?0:1],
         socket:i=>[i===4?1.54e5:1.86e5,i===4?.038:.031,'optical foot']});
      // Signed casing depth: an intact lens cannot invert around its rim as
      // a coplanar bar net can. This local shell mode moves with flying glass.
      const l=lamp.nodes;
      // A seated housing has a perimeter gasket as well as retaining feet. Its
      // finite displacement limit releases these locations individually; no
      // locator survives the loss of the housing's fasteners or its receiver.
      for(const i of [1,3]){const q=socket('lamp'+key,l[i],'chassis',81000,.024,null,sim.sections.optical[front?0:1][s<0?0:1]);q.role='perimeter gasket';}
      fold('lamp'+key,l[0],l[4],l[2],l[1],79000,.007,.063);
      fold('lamp'+key,l[1],l[4],l[3],l[0],79000,.007,.063);
    }
  }
  component('engine',xyzBox(-.316,.316,.392,.770,-1.59,-1.00),185,'casting',
    {indices:[0,2,5,7],tripod:true,k:2.75,yield:.142,br:.46,plim:.40,creep:34,nodeRadius:.073,
      socket:()=>[1.16e5,.112,'powertrain isolator']});
  for(const front of [true,false]){
    const zb=front?-.84:1.15,zt=front?-.41:.74;
    component(front?'glassFront':'glassRear',[[-.725,.913,zb],[.725,.913,zb],[-.60,1.347,zt],[.60,1.347,zt],
      [0,1.164,(zb+zt)*.5+(front?-.040:.040)],[0,1.108,(zb+zt)*.5]],
      front?12:9,'glass',{indices:[0,1,2,3],k:.72,br:.37,plim:.16,nodeRadius:.03,
        socket:()=>[9.2e4,.072,'glazing adhesive']});
  }
  // Bonnet/boot are held shut by hinges and a latch, but their unstressed
  // sheets physically *rest* on elastomer stops along the aperture edges.
  // These node-pair compression seats can push only; they cannot hold a lid
  // down or retain detached bodywork. They follow actual deforming rails.
  function seat(part,j,k,stiffness,damping){
    addBeam(parts[part].nodes[j],k,{part,kind:'seat',stiffness,damping,
      yieldStrain:1e6,breakStrain:1e6,plasticRate:0});
  }
  for(const [side,i] of [['L',0],['R',1]]){
    seat('hood',i*2,rings[0][2+i],54000,95);
    seat('hood',10+i*2,rings[2][2+i],38000,70);
    seat('hood',5+i*2,rings[1][2+i],27000,60);
    seat('hood',15+i*2,rings[3][i],27000,60);
    seat('trunk',4+i,rings[10][2+i],45000,84);
    seat('trunk',2+i,rings[9][2+i],34000,64);
    // The top lip of each flexible bumper cover rests against its carrier.
    seat('frontBumper',i?18:2,rings[0][i],41000,65);
    seat('rearBumper',i?18:2,rings[10][i],41000,65);
    seat('fenderF'+side,4,rings[1][2+i],26000,55);
    seat('fenderF'+side,5,rings[3][i],29000,55);
    seat('fenderR'+side,4,rings[7][i],27000,54);
    seat('fenderR'+side,5,rings[9][2+i],26000,54);
  }
  const updateExhaust=addExhaust({component,addBeam,nodes,beams,parts,fold});
  // Mass bookkeeping: distributed seats/floor/fluids/frame go into the
  // skeletal points; visible panels and engine retain their own mass budget.
  const total0=nodes.reduce((s,n)=>s+n.mass,0),ch=getPart('chassis');
  distributeBodyMass(sim,1234-(total0-ch.mass));
  const torsion=sim.bodyTorsion=makeTorsionSections(sim);
  extCount=nodes.length;condition();
  const linkedParts=Object.values(parts).filter(p=>p.parent&&p.parent!=='chassis');
  const refIds=[...rings[4],...rings[6]];
  const poseState={x:0,y:0,z:0,right:vec(1,0,0),up:vec(0,1,0),forward:vec(0,0,-1),velocity:vec()};
  const refY=refIds.reduce((s,i)=>s+nodes[i].ry,0)/refIds.length,refZ=refIds.reduce((s,i)=>s+nodes[i].rz,0)/refIds.length;
  function pose(){
    if(cacheStamp===steps)return poseState;
    const p=poseState,r=p.right,f=p.forward,u=p.up,v=p.velocity;
    let cx=0,cy=0,cz=0,rx=0,ry=0,rz=0,fx=0,fy=0,fz=0,vx=0,vy=0,vz=0;
    for(let k=0;k<8;k++){const n=nodes[refIds[k]],lr=k%2?1:-1,fb=(k<4?1:-1)*((k&3)<2?1:0);
      cx+=n.x;cy+=n.y;cz+=n.z;rx+=lr*n.x;ry+=lr*n.y;rz+=lr*n.z;
      fx+=fb*n.x;fy+=fb*n.y;fz+=fb*n.z;vx+=n.vx;vy+=n.vy;vz+=n.vz;}
    const rl=hypot(rx,ry,rz);
    if(rl>.05){r.x=rx/rl;r.y=ry/rl;r.z=rz/rl;}
    const ux=r.y*fz-r.z*fy,uy=r.z*fx-r.x*fz,uz=r.x*fy-r.y*fx,ul=hypot(ux,uy,uz);
    if(ul>.05){u.x=ux/ul;u.y=uy/ul;u.z=uz/ul;}
    f.x=u.y*r.z-u.z*r.y;f.y=u.z*r.x-u.x*r.z;f.z=u.x*r.y-u.y*r.x;
    p.x=cx*.125-u.x*refY+f.x*refZ;p.y=cy*.125-u.y*refY+f.y*refZ;p.z=cz*.125-u.z*refY+f.z*refZ;
    v.x=vx*.125;v.y=vy*.125;v.z=vz*.125;cacheStamp=steps;return p;
  }
  function setVelocity(vx=0,vy=0,vz=0){
    for(const n of nodes){n.vx=vx;n.vy=vy;n.vz=vz;}cacheStamp=-1;
  }
  function reset(o={}){
    materialPaths.reset();torsion.reset();
    const cs=Math.cos(o.yaw||0),sn=Math.sin(o.yaw||0),
      x=o.x||0,y=o.y||0,z=o.z||0,vx=o.vx||0,vy=o.vy||0,vz=o.vz||0;
    for(const n of nodes){
      n.x=x+n.rx*cs+n.rz*sn;n.y=y+n.ry;n.z=z-n.rx*sn+n.rz*cs;
      n.fx=n.fy=n.fz=0;n.vx=vx;n.vy=vy;n.vz=vz;n.grounded=false;n._ws=n._gs=-100;n.tyreObstacleImpulseNs=n.tyreObstacleSpeedMps=0;
    }
    for(const b of beams){b.breakReason=null;b.breakStep=-1;b.lastAppliedForceN=b.breakDemandN=b.breakForceN=null;b.axialForceN=0;b.rest=b.original;b.broken=b.yielded=false;b.plastic=b.peakStrain=b.strain=b.damage=0;}
    for(const q of sockets){q.breakReason=null;q.breakStep=-1;q.breakForceN=null;q.forceN=0;q.off=false;q.fretting=q.peak=q.work=q.prev=0;}
    for(const q of folds){q.breakReason=null;q.breakStep=-1;q.breakForceN=null;q.forceN=0;q.rest=q.last=q.original;q.peak=q.plastic=0;q.broken=q.yielded=false;}
    for(const p of Object.values(parts)){p.detached=p.free=false;p.tornMounts=0;p.breakStep=-1;}
    acc=t=steps=guardHits=broken=touched=impactSerial=0;guardCounts=Object.create(null);maxGuardSpeed=ccdHits=inputTimeDiscarded=0;
    if(en.audit)en.baseline();
    Object.assign(hitRec,{serial:0,speed:0,impulse:0,time:-10,part:''});cacheStamp=-1;return sim;
  }
  function observeImpact(n,nx,ny,nz,speed,impulse){
    if(speed>.65&&sim.onGlassContact)sim.onGlassContact(n,nx,ny,nz,speed,impulse);
    if(speed>2.7&&(t-hitRec.time>.085||impulse>hitRec.impulse)){
      if(t-hitRec.time>.085)impactSerial++;
      Object.assign(hitRec,{serial:impactSerial,speed,impulse,part:n.part,time:t,x:n.x,y:n.y,z:n.z});
    }
  }
  function resolve(n,nx,ny,nz,depth,mu,e,surface=null,atTOI=false){
    if(!(depth>0)&&!atTOI)return;
    // Discrete sphere / static-surface contact: one-sided normal impulse,
    // small restitution, Coulomb tangential impulse, with positional repair.
    const l2=nx*nx+ny*ny+nz*nz;
    if(!(l2>.10&&l2<8))return;
    if(Math.abs(l2-1)>.0005){const inv=1/Math.sqrt(l2);nx*=inv;ny*=inv;nz*=inv;}
    const otherIM=Math.max(0,surface?.invMassN||0),sumIM=n.invMass+otherIM,
      share=otherIM?n.invMass/sumIM:1,repair=depth*share;
    if(en.audit)en.sums.projectionMaxM=Math.max(en.sums.projectionMaxM,repair);
    const watch=repair>1e-10&&en.projections;if(watch)en.beforeProjection(n);
    n.x+=nx*repair;n.y+=ny*repair;n.z+=nz*repair;if(watch)en.afterProjection('worldProjectionWorkJ');
    const ownVN=n.vx*nx+n.vy*ny+n.vz*nz,vn=ownVN-(surface?.normalSpeed||0);
    if(ny>.30)n.grounded=true;
    if(vn>=0)return;
    // A held constraint reacts to a force, not to another collision. An
    // inward trial kick at a node already resting on the same static face
    // must not repeatedly trigger restitution, glazing impacts or impact heat.
    const ds=H*n.invMass,dvx=n.fx*ds,dvy=n.fy*ds,dvz=n.fz*ds,
      was=surface?n._ws:n._gs,align=surface?nx*n._wnx+ny*n._wny+nz*n._wnz:nx*n._gnx+ny*n._gny+nz*n._gnz,
      held=!otherIM&&was>=steps-1&&align>.98&&Math.abs(vn-nx*dvx-ny*dvy-nz*dvz)<.45;
    if(surface){n._ws=steps;n._wnx=nx;n._wny=ny;n._wnz=nz;}else{n._gs=steps;n._gnx=nx;n._gny=ny;n._gnz=nz;}
    // J = -relative_normal_speed (1+e) / (invMass_node + invMass_surface).
    // For a pendulum the second term is rotational at the contact point.
    const j=-vn*(1+(!held&&-vn>.45?sat(e,0,1):0))*share,tx=n.vx-ownVN*nx,ty=n.vy-ownVN*ny,tz=n.vz-ownVN*nz,
      tl2=tx*tx+ty*ty+tz*tz,fr=tl2>1e-14?Math.min(1,(mu*j)/Math.sqrt(tl2)):0;
    n.vx+=nx*j-fr*tx;n.vy+=ny*j-fr*ty;n.vz+=nz*j-fr*tz;
    const impulse=n.mass*j;
    if(en.audit)en.worldImpulse(impulse,nx,ny,nz,vn,surface?.normalSpeed||0,otherIM,sumIM,
      n.mass*fr*tl2*(1-.5*fr),-n.mass*fr*tx,-n.mass*fr*ty,-n.mass*fr*tz);
    if(held&&en.audit)en.supportImpulse(n,impulse,nx,ny,nz,-n.mass*fr*tx,-n.mass*fr*ty,-n.mass*fr*tz,dvx,dvy,dvz,H);
    if(n.tyreObstacleContact){n.tyreObstacleImpulseNs+=impulse;
      if(!held)n.tyreObstacleSpeedMps=Math.max(n.tyreObstacleSpeedMps,-vn);}
    if(surface?.react)surface.react(impulse);
    // Optional glazing observer receives the *local* physical impulse, not
    // the vehicle-wide strongest-hit UI record. No callback on static support.
    if(!held&&vn<-.65)observeImpact(n,nx,ny,nz,-vn,impulse);
  }
  function rimRadius(n,r,c){
    const a=n.tyreRimAxis;if(!a)return r;const v=Math.min(1,(a.x*c.nx+a.y*c.ny+a.z*c.nz)**2);
    return Math.sqrt(r*r*(1-v)+n.tyreRimHalfWidth*n.tyreRimHalfWidth*v);
  }
  function substep(world,external){
    materialPaths.refresh();
    for(let i=0;i<nodes.length;i++){const n=nodes[i];n.fx=0;n.fy=-sim.gravity*n.mass;n.fz=0;n.grounded=false;}
    if(external)external(sim,H,world);
    if(sim.onGlassForce)sim.onGlassForce(); // transverse rigidity of intact glazing only
    const audit=en.audit;if(audit)en.forceStart();
    computeSockets();computeFolds();torsion.update(H);
    for(let j=0;j<beams.length;j++){
      const b=beams[j];if(b.broken)continue;
      const a=nodes[b.a],c=nodes[b.b],dx=c.x-a.x,dy=c.y-a.y,dz=c.z-a.z,l2=dx*dx+dy*dy+dz*dz;
      if(l2<1e-13)continue;
      const len=Math.sqrt(l2),inv=1/len,L=b.original;
      if(b._pad&&(len>=L||parts[b.part].detached)){b.strain=b.axialForceN=0;continue;}
      const initialRest=b.rest;let ext=len-b.rest;const strain=ext/L,totalStrain=(len-L)/L;
      const peak=Math.abs(totalStrain);b.strain=strain;if(peak>b.peakStrain)b.peakStrain=peak;
      // Break using current length and irreversible overload, never based on
      // speed or object identity. Compression buckling permits larger travel.
      const compression=totalStrain<0,limit=compression?(b._ruptureC||b.breakStrain*(b._isMount?1.16:1.22)):b.breakStrain;
      if(peak>limit||b.damage>(b._fatigue||b.breakStrain*2.8)){breakBeam(j,peak>limit?(compression?'local-compressive-fold':'local-tensile-tear'):'ductile-exhaustion');continue;}
      // Forming a plastic hinge initially costs more force than continuing the
      // local fold. Compacting a stacked section progressively costs more again.
      // Differentiate that mode from drawing a section out in tension.
      let y=b.yieldStrain+b._hard*Math.abs(b.plastic)/L;
      if(b._cy&&strain<0){const u=Math.max(0,-b.plastic/L),folded=Math.min(1,u/.14),stack=Math.max(0,(u-.57)/.29);
        y=b._cy*(1-b._drop*folded+1.65*stack*stack);}
      const over=Math.abs(strain)-y;
      if(over>0){
        const old=b.rest,dir=strain<0?-1:1;
        b.rest= sat(old+dir*over*L*b._fa,L*(1-b.plasticLimit),L*(1+b.plasticLimit));
        b.plastic=b.rest-L;b.damage+=Math.abs(b.rest-old)/L;
        if(!b.yielded&&Math.abs(b.plastic)>.0022*L){b.yielded=true;touched++;}
        ext=len-b.rest;
      }
      if(audit&&b.rest!==initialRest)en.sums.plasticJ+=.5*b.stiffness*((len-initialRest)**2-ext*ext);
      const rate=((c.vx-a.vx)*dx+(c.vy-a.vy)*dy+(c.vz-a.vz)*dz)*inv;
      const axial=b.stiffness*ext+b.damping*rate,mag=(b._pad?Math.min(0,axial):axial)*inv,
        fx=dx*mag,fy=dy*mag,fz=dz*mag;
      b.axialForceN=b._pad?Math.min(0,axial):axial;
      if(audit){const d=b._pad?b.axialForceN-b.stiffness*ext:b.damping*rate;
        const c0=d*inv,x=c0*dx,y=c0*dy,z=c0*dz;a._dfx+=x;a._dfy+=y;a._dfz+=z;c._dfx-=x;c._dfy-=y;c._dfz-=z;
        en.sums.nominalDampingJ+=d*rate*H;}
      a.fx+=fx;a.fy+=fy;a.fz+=fz;c.fx-=fx;c.fy-=fy;c.fz-=fz;
    }
    for(const p of linkedParts){if(parts[p.parent].detached)p.detached=true;}
    updateExhaust();
    for(let i=0;i<nodes.length;i++){
      const n=nodes[i],s=H*n.invMass,ox=n.x,oy=n.y,oz=n.z;
      let vx=n.vx+n.fx*s,vy=n.vy+n.fy*s,vz=n.vz+n.fz*s;
      const v2=vx*vx+vy*vy+vz*vz;
      if(audit&&Number.isFinite(v2))en.integrated(n,vx,vy,vz,H);
      // Only a numerical fail-safe, never used to place the body upright.
      if(!Number.isFinite(v2)||!Number.isFinite(ox+oy+oz)){
        if(!Number.isFinite(ox+oy+oz)){const p=poseState;n.x=(Number.isFinite(p.x)?p.x:0)+n.rx;n.y=(Number.isFinite(p.y)?p.y:0)+n.ry;n.z=(Number.isFinite(p.z)?p.z:0)+n.rz;}
        n.vx=n.vy=n.vz=0;guard(n,Infinity,'nonfinite');if(audit)en.sums.nonfiniteResetCount++;continue;
      }
      if(v2>240*240){const speed=Math.sqrt(v2),q=240/speed;if(audit){en.sums.guardWorkJ+=.5*n.mass*(240*240-v2);
        const j=en.sums.externalImpulseVectorNs,k=n.mass*(q-1);j.x+=k*vx;j.y+=k*vy;j.z+=k*vz;}vx*=q;vy*=q;vz*=q;guard(n,speed,'speed');}
      n.vx=vx;n.vy=vy;n.vz=vz;n.x+=vx*H;n.y+=vy*H;n.z+=vz*H;
      const tread=!!n.tyreObstacleContact,r=tread?n.tyreRadius:n.radius;
      if(tread){n.tyreObstacleImpulseNs=n.tyreObstacleSpeedMps=0;}
      if((!n.contact&&!tread)||!(r>0)){if(audit)en.drift(n,n.x-ox,n.y-oy,n.z-oz);continue;}
      // Sphere sweep into *world obstacles* using the material point's own
      // previous position. Resolve once at first impact, drift remaining time
      // with the post-impulse velocity. No velocity from position repair.
      if(world.sweep&&(v2*H*H>.16*r*r)){
        let c=world.sweep(ox,oy,oz,n.x,n.y,n.z,r,n);
        if(c&&n.tyreRimAxis){let probe=r;
          for(let k=0;k<3&&c;k++){const next=rimRadius(n,r,c);if(Math.abs(next-probe)<1e-6)break;
            probe=next;c=world.sweep(ox,oy,oz,n.x,n.y,n.z,probe,n);}}

        if(c&&c.toi>=0&&c.toi<1){
          const th=H*c.toi;n.x=ox+th*n.vx;n.y=oy+th*n.vy;n.z=oz+th*n.vz;
          resolve(n,c.nx,c.ny,c.nz,0,c.mu??n.mu,c.restitution??0,c,true);
          const rem=H-th;n.x+=rem*n.vx;n.y+=rem*n.vy;n.z+=rem*n.vz;
          ccdHits++;if(audit)en.sums.sweptContactCount++;
        }
      }
      const ground=!tread?(world.height?world.height(n.x,n.z):0):-Infinity;
      if(!tread&&n.y-ground<r*2.5){
        const normal=world.normal?.(n.x,n.z),nx=normal?.x??0,ny=normal?.y??1,nz=normal?.z??0,
          depth=r-(n.y-ground)*ny;
        resolve(n,nx,ny,nz,depth,n.mu,.012);
      }
      if(world.contact){const h=world.contact(n.x,n.y,n.z,r,n);
        if(h)resolve(n,h.nx,h.ny,h.nz,h.depth-(n.tyreRimAxis?r-rimRadius(n,r,h):0),h.mu??n.mu,h.restitution??0,h);}
      if(audit)en.drift(n,n.x-ox,n.y-oy,n.z-oz);
    }
    steps++;t=steps*H;
    // Sample the frame and glazing at a fixed 120 Hz, independent of FPS.
    if(sim.onGlassSubstep)sim.onGlassSubstep(H,world);
    if((steps&7)===0&&sim.onGlassStep)sim.onGlassStep(8*H,world);
  }
  function step(dt,world=emptyWorld,preForces){
    if(!(dt>0)||!Number.isFinite(dt))return 0;
    if(dirty)condition();
    const admitted=Math.min(.25,dt);inputTimeDiscarded+=dt-admitted;
    acc+=admitted;let k=0;
    while(acc+1e-11>=H){substep(world||emptyWorld,preForces);acc-=H;k++;}
    if(acc<0)acc=0;return k;
  }
  function stats(){
    let mass=0,plasticMetres=0,mountBreaks=0,maxPlastic=0;
    for(const n of nodes)mass+=n.mass;
    for(const b of beams){
      if(b.broken&&b._isMount)mountBreaks++;
      if(b.plastic){plasticMetres+=Math.abs(b.plastic);maxPlastic=Math.max(maxPlastic,Math.abs(b.plastic)/b.original);}
    }
    return {mass,nodes:nodes.length,beams:beams.length,broken,yielded:touched,mountBreaks,plasticMetres,maxPlastic,
      folds:folds.length,yieldedFolds:folds.reduce((n,q)=>n+Number(q.yielded),0),sockets:sockets.length,
      detached:Object.keys(parts).filter(k=>parts[k].detached),guardHits,guardByPart:{...guardCounts},maxGuardSpeedMps:maxGuardSpeed,
      sweptWorldContacts:ccdHits,discardedTimeS:inputTimeDiscarded,step:steps,seconds:t,structureNodes:extCount};
  }
  reset(options);return sim;
}
