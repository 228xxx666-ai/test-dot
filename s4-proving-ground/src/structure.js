/*
 * S4 / Orchard: original point-mass / elastic-plastic truss for one fictional
 * sedan. SI units; +Y up, -Z forward. No code, data, meshes or JBeam files
 * from another simulator. References on the general node/beam principle:
 * https://documentation.beamng.com/modding/vehicle/intro_jbeam/
 * https://documentation.beamng.com/modding/vehicle/sections/beams/
 * Equal/opposite axial forces. No chassis rigid body, commanded vehicle pose,
 * impact-speed damage switch or decorative debris spawner.
 */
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
  cell:   {ea:7.0e5,y:.046,br:.58,p:67,dr:.105,lim:.40},
  cabin:  {ea:4.7e5,y:.051,br:.59,p:62,dr:.100,lim:.40},
  rail:   {ea:3.1e5,y:.055,br:.68,p:87,dr:.120,lim:.61},
  tip:    {ea:1.55e5,y:.049,br:.73,p:111,dr:.145,lim:.69},
  sheet:  {ea:5.7e4,y:.055,br:.70,p:91,dr:.135,lim:.64},
  bumper: {ea:4.6e4,y:.10,br:.80,p:77,dr:.155,lim:.66},
  hinge:  {ea:1.05e5,y:.070,br:.34,p:65,dr:.120,lim:.30},
  glass:  {ea:1.2e5,y:.040,br:.090,p:10,dr:.105,lim:.12},
  lamp:   {ea:3.1e4,y:.05,br:.48,p:50,dr:.125,lim:.40},
  casting:{ea:1.9e6,y:.105,br:.90,p:29,dr:.115,lim:.42},
  mount:  {ea:5.3e4,y:.103,br:.36,p:47,dr:.185,lim:.31},
};
export function createStructure(options={}){
  const nodes=[],beams=[],parts=Object.create(null),wheels=[],chassisAll=[];
  let dirty=true,acc=0,steps=0,t=0,guardHits=0,broken=0,touched=0,impactSerial=0,extCount=0;
  let cacheStamp=-1;
  const hitRec={serial:0,speed:0,impulse:0,part:'',time:-10,x:0,y:0,z:0};
  const getPart=(name)=>parts[name]||(parts[name]={
    name,nodes:[],mounts:[],detached:false,tornMounts:0,free:false,
    parent:null,breakStep:-1,mass:0,
  });
  const wheelKey=(x,z)=>(z<0?'F':'R')+(x<0?'L':'R');
  const sim={
    nodes,beams,parts,wheels,hz:STRUCTURE_HZ,gravity:options.gravity??9.81,
    get time(){return t},get stepIndex(){return steps},lastImpact:hitRec,
    addNode,addBeam,nearest,step,pose,stats,reset,setVelocity,applyForce,breakBeam,
  };

  function addNode(o){
    const p=getPart(o.part||'chassis'),m=Math.max(.07,o.mass??1),i=nodes.length;
    const n={id:i,part:p.name,rx:o.x,ry:o.y,rz:o.z,x:o.x,y:o.y,z:o.z,
      vx:0,vy:0,vz:0,fx:0,fy:0,fz:0,mass:m,invMass:1/m,
      radius:o.radius??.054,contact:o.contact!==false,mu:o.friction??.51,
      grounded:false,tag:o.tag||'',_sumK:0,_sumC:0};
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
      a,b,original,rest:o.rest??original,stiffness:0,damping:0,
      _rawK:o.stiffness??(mat.ea*(o.factor??1)/original),
      _rawC:o.damping,_dr:o.dampingRatio??mat.dr,_creep:o.plasticRate??mat.p,
      yieldStrain:o.yieldStrain??mat.y,breakStrain:o.breakStrain??mat.br,
      plasticLimit:o.plasticLimit??mat.lim,kind:o.kind||'panel',part:o.part||n.part,
      broken:false,plastic:0,peakStrain:0,strain:0,yielded:false,damage:0,
      _fa:0,_bolt:null,_isMount:o.kind==='mount',_pad:o.kind==='seat',
    };
    const i=beams.length;beams.push(b0);
    if(b0._isMount)getPart(b0.part).mounts.push(i);
    dirty=true;return i;
  }
  function applyForce(i,fx,fy,fz){const n=nodes[i];n.fx+=fx;n.fy+=fy;n.fz+=fz;}
  function breakBeam(i){
    const b=beams[i];if(!b||b.broken)return false;
    b.broken=true;broken++;
    if(b._isMount){
      const p=parts[b.part];p.tornMounts++;
      // A bolted joint has two or three directional members; losing that
      // fastener removes its remaining directions, not the other bolts.
      if(b._bolt)for(const j of b._bolt)if(!beams[j].broken)breakBeam(j);
      // A set of clips separately carry load. Once all (or all but one of a
      // heavily torn multi-clip seam) have torn, the last unsupported clip goes.
      if(p.tornMounts===p.mounts.length){p.free=p.detached=true;p.breakStep=steps;}
      else if(p.mounts.length>=6&&p.tornMounts===p.mounts.length-1)
        for(const j of p.mounts)if(!beams[j].broken)breakBeam(j);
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
      b.stiffness=b._rawK*Math.min(1,kb*a.mass/a._sumK,kb*c.mass/c._sumK);
      b.damping=b._rawC??(2*b._dr*Math.sqrt(b.stiffness*mu));
      a._sumC+=b.damping;c._sumC+=b.damping;
      b._fa=1-Math.exp(-H*b._creep);
    }
    for(const b of beams){
      const a=nodes[b.a],c=nodes[b.b];
      b.damping*=Math.min(1,cb*a.mass/(a._sumC||1),cb*c.mass/(c._sumC||1));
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
  const mainMat=z=>z< -1.60||z>1.63?'tip':z<-.91||z>1.12?'rail':'cell';
  const beamPair=(a,b,material,factor=1,kind='skeleton',o={})=>addBeam(a,b,{material,factor,kind,part:'chassis',...o});
  for(let j=0;j<rings.length;j++){
    const r=rings[j],z=stations[j],m=mainMat(z);
    for(let a=0;a<4;a++)for(let b=a+1;b<4;b++)beamPair(r[a],r[b],m,(a===0&&b===3||a===1&&b===2)?.66:.96);
    if(!j)continue;const prev=rings[j-1],sm=mainMat((stations[j-1]+z)/2);
    for(let a=0;a<4;a++)for(let b=0;b<4;b++){
      const factor=a===b?(a<2?1.13:.82):a%2===b%2?.79:(a<2)===(b<2)?.53:.34;
      beamPair(prev[a],r[b],sm,factor);
    }
  }
  // Passenger cage and roof monocoque. No rigid rotations imposed.
  const roof=[];
  for(const [z,y,w,j] of [[-.40,1.37,.615,4],[.16,1.415,.625,5],[.72,1.36,.614,6]]){
    const q=[];
    for(const s of [-1,1]){const n=addNode({x:s*w,y,z,mass:.54,part:'chassis',radius:.047,tag:'roof'});q.push(n);chassisAll.push(n);}
    roof.push(q);beamPair(q[0],q[1],'cabin',.97);
    for(let a=0;a<2;a++)for(let b=0;b<4;b++){
      beamPair(q[a],rings[j][b],'cabin',a===b%2?1:.42);
      beamPair(q[a],rings[j+1][b],'cabin',a===b%2?.81:.34);
    }
  }
  for(let q=1;q<roof.length;q++)for(let a=0;a<2;a++)for(let b=0;b<2;b++)beamPair(roof[q-1][a],roof[q][b],'cabin',a===b?.95:.61);
  for(const s of [-1,1])for(const j of [2,8]){
    const i=s<0?0:1;wheels.push({key:wheelKey(s,stations[j]),x:s*.75,y:.31,z:stations[j],
      anchor:rings[j][2+i],lower:rings[j][i],fore:rings[j-1][i],aft:rings[j+1][i]});
  }
  wheels.sort((a,b)=>a.z-b.z||a.x-b.x);

  // Detachable components have independent mass, volume, triangulation and
  // explicit finite-strength mount beams. They never become cosmetic props.
  function component(name,coords,mass,material,mountOptions={}){
    const p=getPart(name),n=coords.length;
    for(const [x,y,z] of coords)addNode({x,y,z,part:name,mass:mass/n,
      radius:mountOptions.nodeRadius??.044,friction:material==='glass'?.34:.53});
    for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){
      if(mountOptions.localSpan&&Math.abs(coords[i][0]-coords[j][0])>mountOptions.localSpan)continue;
      addBeam(p.nodes[i],p.nodes[j],{part:name,kind:'panel',material,
        factor:(i+j)%3===0?.81:1});
    }
    const parent=mountOptions.parent||'chassis';p.parent=parent;
    const ids=mountOptions.indices||coords.map((_,i)=>i);
    for(const index of ids){
      const id=p.nodes[index],node=nodes[id],cand=[];
      for(const aj of getPart(parent).nodes){
        const a=nodes[aj],dx=a.rx-node.rx,dy=a.ry-node.ry,dz=a.rz-node.rz,l=hypot(dx,dy,dz);
        if(l<.088)continue;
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
    }
    return p;
  }
  const xyzBox=(x0,x1,y0,y1,z0,z1)=>{
    const a=[];for(const z of [z0,z1])for(const y of [y0,y1])for(const x of [x0,x1])a.push([x,y,z]);return a;};
  for(const s of [-1,1]){
    const front=s<0,bum=front?'frontBumper':'rearBumper',p=[];
    for(const x of [-.78,0,.78])for(const y of [.39,.575])for(const rearward of [false,true]){
      const z=s*(rearward?2.057:2.218)+(x===0?s*.016:0);
      p.push([x,y,z]);
    }
    component(bum,p,front?15:13,'bumper',{indices:[1,3,9,11],k:.63,yield:.081,br:front?.178:.285,plim:.27,localSpan:.82,nodeRadius:.050});
  }
  function lid(zs,ys,ws,latch){
    const a=[];zs.forEach((z,i)=>{for(const s of [-1,1])a.push([s*ws[i],ys[i],z]);});
    a.push([0,ys[1]+.027,zs[1]],[0,ys[1]-.085,zs[1]+.05],[0,ys[latch]-.027,zs[latch]]);return a;
  }
  component('hood',lid([-2.03,-1.44,-.84],[.815,.855,.91],[.67,.732,.704],0),18,'sheet',
    {indices:[4,5,8],k:1.04,br:.32,reinforce:i=>i===8?.84:1.34,nodeRadius:.034});
  component('trunk',lid([1.13,1.61,2.035],[.93,.915,.842],[.67,.714,.69],2),14,'sheet',
    {indices:[0,1,8],k:1.0,br:.32,reinforce:i=>i===8?.84:1.34,nodeRadius:.034});
  for(const s of [-1,1]){
    const side=s<0?'L':'R';
    for(const front of [true,false]){
      const z=front?-1.32:1.31,key=(front?'F':'R')+side;
      const coords=[[s*.837,.408,z-.54],[s*.86,.653,z-.29],[s*.862,.755,z+.13],[s*.835,.412,z+.55],
        [s*.778,.844,z-.45],[s*.767,.877,z+.51],[s*.676,.686,z+.025]];
      component('fender'+key,coords,front?7:13,'sheet',
        {indices:[0,3,4,5],k:front?.71:1.03,br:front?.32:.41,nodeRadius:.037});
    }
    for(const front of [true,false]){
      const za=front?-.807:.142,zb=front?.119:1.065,key=(front?'F':'R')+side,
        zta=front?-.39:.165,ztb=front?.10:.761;
      const coords=[[s*.826,.388,za],[s*.835,.39,zb],[s*.862,.876,za],[s*.862,.874,zb],
        [s*.628,1.338,zta],[s*.628,1.35,ztb],[s*.738,.65,(za+zb)/2],[s*.842,.69,zb]];
      component('door'+key,coords,front?34:29,'sheet',
        {indices:[0,2,7],k:1.32,br:.375,reinforce:i=>i===7?.87:1.42,nodeRadius:.042});
    }
    const mx=.932;
    component('mirror'+side,[[s*(mx-.041),.943,-.705],[s*(mx+.065),.982,-.647],[s*(mx+.070),1.050,-.693],[s*(mx-.027),1.025,-.774]],1.5,'lamp',
      {parent:'doorF'+side,indices:[0,1,3],k:.42,br:.235,nodeRadius:.024});
    for(const front of [true,false]){
      const zs=front?-1:1,key=(front?'F':'R')+side;
      component('lamp'+key,[[s*.59,.696,zs*2.045],[s*.796,.690,zs*1.989],[s*.793,.791,zs*1.962],[s*.599,.783,zs*2.044],[s*.68,.735,zs*1.927]],front?2.5:2,'lamp',
        {indices:[0,2,4],k:.43,br:.215,yield:.068,nodeRadius:.029});
    }
  }
  component('engine',xyzBox(-.316,.316,.392,.770,-1.59,-1.00),185,'casting',
    {indices:[0,2,5,7],tripod:true,k:2.75,yield:.142,br:.46,plim:.45,creep:24,nodeRadius:.073});
  for(const front of [true,false]){
    const zb=front?-.84:1.15,zt=front?-.41:.74;
    component(front?'glassFront':'glassRear',[[-.725,.913,zb],[.725,.913,zb],[-.60,1.347,zt],[.60,1.347,zt],
      [0,1.164,(zb+zt)*.5+(front?-.040:.040)],[0,1.108,(zb+zt)*.5]],
      front?12:9,'glass',{indices:[0,1,2,3],k:.72,br:.255,plim:.19,nodeRadius:.03});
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
    seat('hood',i,rings[0][2+i],54000,95);
    seat('hood',2+i,rings[2][2+i],38000,70);
    seat('trunk',4+i,rings[10][2+i],45000,84);
    seat('trunk',2+i,rings[9][2+i],34000,64);
    // The top lip of each flexible bumper cover rests against its carrier.
    seat('frontBumper',i?10:2,rings[0][i],41000,65);
    seat('rearBumper',i?10:2,rings[10][i],41000,65);
    seat('fenderF'+side,4,rings[1][2+i],26000,55);
    seat('fenderF'+side,5,rings[3][i],29000,55);
    seat('fenderR'+side,4,rings[7][i],27000,54);
    seat('fenderR'+side,5,rings[9][2+i],26000,54);
  }
  // Mass bookkeeping: distributed seats/floor/fluids/frame go into the
  // skeletal points; visible panels and engine retain their own mass budget.
  const total0=nodes.reduce((s,n)=>s+n.mass,0),ch=getPart('chassis');
  const adjust=(1234-(total0-ch.mass))/ch.mass;
  ch.mass=0;for(const id of ch.nodes){const n=nodes[id];n.mass*=adjust;n.invMass=1/n.mass;ch.mass+=n.mass;}
  extCount=nodes.length;condition();
  const linkedParts=Object.values(parts).filter(p=>p.parent&&p.parent!=='chassis');
  const refIds=[...rings[4],...rings[6]],sides=[rings[4],rings[6]];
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
    const cs=Math.cos(o.yaw||0),sn=Math.sin(o.yaw||0),
      x=o.x||0,y=o.y||0,z=o.z||0,vx=o.vx||0,vy=o.vy||0,vz=o.vz||0;
    for(const n of nodes){
      n.x=x+n.rx*cs+n.rz*sn;n.y=y+n.ry;n.z=z-n.rx*sn+n.rz*cs;
      n.fx=n.fy=n.fz=0;n.vx=vx;n.vy=vy;n.vz=vz;n.grounded=false;
    }
    for(const b of beams){b.rest=b.original;b.broken=b.yielded=false;b.plastic=b.peakStrain=b.strain=b.damage=0;}
    for(const p of Object.values(parts)){p.detached=p.free=false;p.tornMounts=0;p.breakStep=-1;}
    acc=t=steps=guardHits=broken=touched=impactSerial=0;
    Object.assign(hitRec,{serial:0,speed:0,impulse:0,time:-10,part:''});cacheStamp=-1;return sim;
  }
  function resolve(n,nx,ny,nz,depth,mu,e){
    if(!(depth>0))return;
    // Discrete sphere / static-surface contact: one-sided normal impulse,
    // small restitution, Coulomb tangential impulse, with positional repair.
    const l2=nx*nx+ny*ny+nz*nz;
    if(!(l2>.10&&l2<8))return;
    if(Math.abs(l2-1)>.0005){const inv=1/Math.sqrt(l2);nx*=inv;ny*=inv;nz*=inv;}
    n.x+=nx*depth;n.y+=ny*depth;n.z+=nz*depth;
    const vn=n.vx*nx+n.vy*ny+n.vz*nz;
    if(ny>.30)n.grounded=true;
    if(vn>=0)return;
    const j=-vn*(1+e),tx=n.vx-vn*nx,ty=n.vy-vn*ny,tz=n.vz-vn*nz,
      tl2=tx*tx+ty*ty+tz*tz,fr=tl2>1e-14?Math.min(1,(mu*j)/Math.sqrt(tl2)):0;
    n.vx+=nx*j-fr*tx;n.vy+=ny*j-fr*ty;n.vz+=nz*j-fr*tz;
    const impulse=n.mass*j;
    if(-vn>2.7&&(t-hitRec.time>.085||impulse>hitRec.impulse)){
      if(t-hitRec.time>.085)impactSerial++;
      Object.assign(hitRec,{serial:impactSerial,speed:-vn,impulse,part:n.part,time:t,x:n.x,y:n.y,z:n.z});
    }
  }
  function substep(world,external){
    for(let i=0;i<nodes.length;i++){const n=nodes[i];n.fx=0;n.fy=-sim.gravity*n.mass;n.fz=0;n.grounded=false;}
    if(external)external(sim,H,world);
    for(let j=0;j<beams.length;j++){
      const b=beams[j];if(b.broken)continue;
      const a=nodes[b.a],c=nodes[b.b],dx=c.x-a.x,dy=c.y-a.y,dz=c.z-a.z,l2=dx*dx+dy*dy+dz*dz;
      if(l2<1e-13)continue;
      const len=Math.sqrt(l2),inv=1/len,L=b.original;
      if(b._pad&&(len>=L||parts[b.part].detached)){b.strain=0;continue;}
      let ext=len-b.rest;const strain=ext/L,totalStrain=(len-L)/L;
      const peak=Math.abs(totalStrain);b.strain=strain;if(peak>b.peakStrain)b.peakStrain=peak;
      // Break using current length and irreversible overload, never based on
      // speed or object identity. Compression buckling permits larger travel.
      const limit=b.breakStrain*(totalStrain<0?(b._isMount?1.16:1.22):1);
      if(peak>limit||b.damage>b.breakStrain*2.8){breakBeam(j);continue;}
      const over=Math.abs(strain)-b.yieldStrain;
      if(over>0){
        const old=b.rest,dir=strain<0?-1:1;
        b.rest= sat(old+dir*over*L*b._fa,L*(1-b.plasticLimit),L*(1+b.plasticLimit));
        b.plastic=b.rest-L;b.damage+=Math.abs(b.rest-old)/L;
        if(!b.yielded&&Math.abs(b.plastic)>.0022*L){b.yielded=true;touched++;}
        ext=len-b.rest;
      }
      const rate=((c.vx-a.vx)*dx+(c.vy-a.vy)*dy+(c.vz-a.vz)*dz)*inv;
      const axial=b.stiffness*ext+b.damping*rate,mag=(b._pad?Math.min(0,axial):axial)*inv,
        fx=dx*mag,fy=dy*mag,fz=dz*mag;
      a.fx+=fx;a.fy+=fy;a.fz+=fz;c.fx-=fx;c.fy-=fy;c.fz-=fz;
    }
    for(const p of linkedParts){if(parts[p.parent].detached)p.detached=true;}
    for(let i=0;i<nodes.length;i++){
      const n=nodes[i],s=H*n.invMass,ox=n.x,oy=n.y,oz=n.z;
      let vx=n.vx+n.fx*s,vy=n.vy+n.fy*s,vz=n.vz+n.fz*s;
      const v2=vx*vx+vy*vy+vz*vz;
      // Only a numerical fail-safe, never used to place the body upright.
      if(!Number.isFinite(v2)||!Number.isFinite(ox+oy+oz)){
        if(!Number.isFinite(ox+oy+oz)){const p=poseState;n.x=(Number.isFinite(p.x)?p.x:0)+n.rx;n.y=(Number.isFinite(p.y)?p.y:0)+n.ry;n.z=(Number.isFinite(p.z)?p.z:0)+n.rz;}
        n.vx=n.vy=n.vz=0;guardHits++;continue;
      }
      if(v2>240*240){const q=240/Math.sqrt(v2);vx*=q;vy*=q;vz*=q;guardHits++;}
      n.vx=vx;n.vy=vy;n.vz=vz;n.x+=vx*H;n.y+=vy*H;n.z+=vz*H;
      if(!n.contact||n.radius<=0)continue;
      const ground=world.height?world.height(n.x,n.z):0;
      if(n.y-ground<n.radius*2.5){
        const normal=world.normal?.(n.x,n.z),nx=normal?.x??0,ny=normal?.y??1,nz=normal?.z??0,
          depth=n.radius-(n.y-ground)*ny;
        resolve(n,nx,ny,nz,depth,n.mu,.012);
      }
      if(world.contact){const h=world.contact(n.x,n.y,n.z,n.radius,n);
        if(h)resolve(n,h.nx,h.ny,h.nz,h.depth,h.mu??n.mu,h.restitution??.025);}
    }
    steps++;t=steps*H;
  }
  function step(dt,world=emptyWorld,preForces){
    if(!(dt>0)||!Number.isFinite(dt))return 0;
    if(dirty)condition();
    acc+=Math.min(.10,dt);let k=0;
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
      detached:Object.keys(parts).filter(k=>parts[k].detached),guardHits,step:steps,seconds:t,structureNodes:extCount};
  }
  reset(options);return sim;
}
