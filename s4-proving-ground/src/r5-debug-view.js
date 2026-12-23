import * as T from 'three';
import {wheelSpec} from './running-gear.js';
import {held,isSeat,unlimited,faceEnabled,materialPoint,socketActive,geometryGauges} from './r5-debug-data.js';
// One GL submission per primitive type. Reuse typed buffers; a changing or torn
// assembly has no enclosing rest-pose box and is deliberately never frustum culled.
function batch(root,name,points,size=3){let capacity=0,i=0,pos,col;
 const geo=new T.BufferGeometry(),mat=points?new T.PointsMaterial({size,sizeAttenuation:false}):new T.LineBasicMaterial();
 Object.assign(mat,{depthTest:false,depthWrite:false,vertexColors:true,toneMapped:false,fog:false,transparent:false});
 const obj=points?new T.Points(geo,mat):new T.LineSegments(geo,mat);obj.name=name;obj.renderOrder=points?12:11;obj.frustumCulled=false;root.add(obj);
 function grow(n){if(n<=capacity)return;const l=2**Math.ceil(Math.log2(Math.max(256,n))),p=new Float32Array(l*3),c=new Float32Array(l*3);if(pos){p.set(pos.array);c.set(col.array);geo.dispose();}
  pos=new T.BufferAttribute(p,3).setUsage(T.DynamicDrawUsage);col=new T.BufferAttribute(c,3).setUsage(T.DynamicDrawUsage);geo.setAttribute('position',pos);geo.setAttribute('color',col);capacity=l;}
 grow(points?1024:16384);
 return {start(){i=0;},v(x,y,z,c){grow(i+1);pos.setXYZ(i,x,y,z);col.setXYZ(i++,c.r,c.g,c.b);},end(){geo.setDrawRange(0,i);if(i){pos.clearUpdateRanges();col.clearUpdateRanges();pos.addUpdateRange(0,i*3);col.addUpdateRange(0,i*3);pos.needsUpdate=col.needsUpdate=true;}obj.visible=!!i;},get count(){return i;}};
}
const css={frame:0x26a6e5,sheet:0x3c9c8b,mount:0xffac37,seat:0xd368e4,fold:0xb89cde,rubber:0x297967,pressure:0x708e91,strut:0xeda35b,glass:0x568cb5,node:0xeefff2,locked:0xff3282,off:0xe5424b,face:0x0792a0,sphere:0x466acb,world:0x315858,patch:0xff9d13,foldDead:0xe1359c,quiet:0x52757b,plus:0xee3011,minus:0x163eff,plastic:0xf78e14,mark:0xfff13b,ground:0x738a85,aux:0xb6ccc5,ref:0xebcd5b,unbound:0xa945b7};
const C=Object.fromEntries(Object.entries(css).map(([k,v])=>[k,new T.Color(v)]));
const color=new T.Color(),detPos={x:0,y:0,z:0},probePos={},point=(x,y,z)=>({x,y,z});
const heat=(f,scale=60000)=>Number.isFinite(f)?color.copy(C.quiet).lerp(f>=0?C.plus:C.minus,Math.min(1,Math.log1p(Math.abs(f)/300)/Math.log1p(scale/300))):C.aux;
const names=['chassis','bumperReinforcement','crashBox','rail','subframe','firewall','sill','floor','tunnel','pillar','roof','bootFloor','rearRail'];
const zoneColors=names.map((_,i)=>new T.Color().setHSL((.54+i*.119)%1,.74,.43));
const cir=Array.from({length:11},(_,i)=>[Math.cos(i*Math.PI/5),Math.sin(i*Math.PI/5)]);
export function createDebugView(scene,car){const root=new T.Group();root.name='R5 / physical instrumentation, not a contact body';root.visible=false;scene.add(root);
 const L=batch(root,'Topology / colliders / gauges',false),P=batch(root,'Mass and contact sample positions',true,3.8),S=batch(root,'Probe / released endpoints / pins',true,6.6);
 const {sim,gear,world}=car,N=sim.nodes,B=sim.beams,F=sim.folds,Qs=sim.sockets;let last={};
 const liveZones=[...new Set(B.filter(b=>b.part==='chassis').map(b=>b.zone))];const palette=new Map(liveZones.map((z,i)=>[z,zoneColors[i%zoneColors.length]])),zones=new Map();
 for(const b of B){if(!zones.has(b.zone))zones.set(b.zone,new Set());zones.get(b.zone).add(b.a).add(b.b);}
 const v=(a,c,b=L)=>b.v(a.x,a.y,a.z,c),line=(a,b,c)=>{v(a,c);v(b,c);},seg=(a,b,c,t,u)=>{L.v(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t,a.z+(b.z-a.z)*t,c);L.v(a.x+(b.x-a.x)*u,a.y+(b.y-a.y)*u,a.z+(b.z-a.z)*u,c);};
 function broken(a,b){const t=Math.min(.28,.11/Math.max(.0001,Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)));seg(a,b,C.off,0,t);seg(a,b,C.off,1-t,1);}
 function circle(x,y,z,r,axis,c){for(let j=0;j<10;j++)for(let u=j;u<j+2;u++){const k=cir[u];L.v(x+(axis===0?0:r*k[0]),y+(axis===1?0:r*(axis===0?k[0]:k[1])),z+(axis===2?0:r*k[1]),c);}}
 function sphere(x,y,z,r,c){for(let a=0;a<3;a++)circle(x,y,z,r,a,c);}
 function box(a){const p=[];for(const z of [a.minZ,a.maxZ])for(const y of [a.minY,a.maxY])for(const x of [a.minX,a.maxX])p.push(point(x,y,z));for(let i=0;i<8;i++)for(const bit of [1,2,4])if(!(i&bit))line(p[i],p[i|bit],C.world);}
 function environment(s){for(const a of world.boxes||[]){box(a);s.worldBoxes++;}const p=world.pole;if(p){circle(p.x,0,p.z,p.r,1,C.world);circle(p.x,p.h,p.z,p.r,1,C.world);for(let i=0;i<10;i+=2){const x=p.x+p.r*cir[i][0],z=p.z+p.r*cir[i][1];line(point(x,0,z),point(x,p.h,z),C.world);}s.poles++;}
  for(const a of world.rigs||[]){sphere(a.x,a.y,a.z,a.r,C.world);s.rigHeads++;}
  // Analytic height field sampled for DISPLAY locally; no collider is built.
  const p0=car.pose(),x0=Math.round(p0.x),z0=Math.round(p0.z);for(let x=x0-4;x<=x0+4;x++)for(let z=z0-4;z<=z0+4;z++){
   const a=point(x,world.height(x,z),z);if(x<x0+4)line(a,point(x+1,world.height(x+1,z),z),C.ground);if(z<z0+4)line(a,point(x,world.height(x,z+1),z+1),C.ground);}
 }
 const belts=gear.wheels.flatMap(w=>w.links),shoulders=gear.wheels.flatMap(w=>w.states.map(st=>({w,st}))),members=gear.wheels.flatMap(w=>(Array.isArray(w.members)?w.members:Object.values(w.members||{})).map(q=>({w,q}))),films=Object.values(car.glass?.panes||{}).flatMap(p=>p.modes||[]);
 function update(mode,scope,pick){if(!root.visible)return;const all=scope==='all',partOk=p=>all||p===scope,zone=scope.startsWith('zone:')?scope.slice(5):null,
  match=(b)=>partOk(b.part)||!!zone&&b.zone===zone,core=(mode==='topology'||mode==='limits'),contacts=mode==='contact',mounts=mode==='mounts',fails=mode==='broken',dims=mode==='geometry';
  L.start();P.start();S.start();const s={mode,scope,nodes:0,pinned:0,totalNodes:N.length,beams:0,totalBeams:B.length,breaks:0,conditionalSeats:0,unlimitedOther:0,folds:0,sockets:0,belts:0,finiteBelts:0,brokenBelts:0,beadPaths:0,suspensionPaths:0,antirollPairs:0,filmModes:0,worldSpheres:0,treadSpheres:0,rimEllipsoids:0,archTests:0,activeArchPairs:0,idleSeats:0,brokenFolds:0,inactiveSockets:0,brokenMembers:0,tornBeads:0,contactFaces:0,inactiveFaces:0,glassSamples:0,roadSamples:0,worldBoxes:0,rigHeads:0,poles:0};
  const zoneNodes=zones.get(zone);
  for(const n of N){if(!partOk(n.part)&&!zoneNodes?.has(n.id))continue;s.nodes++;if(held(n)){s.pinned++;v(n,C.locked,S);}else if(!contacts&&!dims&&!fails&&(!mounts||n.part==='chassis'))v(n,C.node,P);
   if(contacts&&n.contact&&n.radius>0){sphere(n.x,n.y,n.z,n.radius,C.sphere);s.worldSpheres++;}}
  for(const b of B){if(!match(b))continue;const a=N[b.a],d=N[b.b];s.beams++;if(b.broken)s.breaks++;if(unlimited(b)){if(isSeat(b))s.conditionalSeats++;else s.unlimitedOther++;}
   if(contacts||dims||mounts&&!b._isMount&&!isSeat(b))continue;
   if(b.broken){broken(a,d);continue;}if(fails)continue;
   if(isSeat(b)&&(sim.parts[b.part]?.detached||!(b.axialForceN<0))){s.idleSeats++;if(mode==='limits'||mounts){v(a,C.seat,P);v(d,C.seat,P);}continue;}
   let c=b._isMount?C.mount:isSeat(b)?C.seat:b.part==='chassis'?C.frame:C.sheet;
   if(mode==='load'){const f=Number.isFinite(b.axialForceN)?b.axialForceN:b.stiffness*(Math.hypot(a.x-d.x,a.y-d.y,a.z-d.z)-b.rest),rel=Math.min(1,Math.log1p(Math.abs(f)/300)/Math.log1p(60000/300));
    c=color.copy(C.quiet).lerp(f>=0?C.plus:C.minus,isSeat(b)&&f>0?0:rel);}
   else if(mode==='plastic'){const q=(b.rest-b.original)/b.original;c=color.copy(C.quiet).lerp(q>=0?C.plus:C.minus,Math.min(1,Math.abs(q)/.22));}
   else if(mode==='limits')c=unlimited(b)?C.unbound:C.quiet;
   line(a,d,c);
  }
  if(!contacts&&!dims){for(const q of F){if(!partOk(q.part)&&!zoneNodes?.has(q.b))continue;s.folds++;if(mounts)continue;
   const dead=q.broken;if(dead){s.brokenFolds++;broken(N[q.a],N[q.b]);broken(N[q.b],N[q.c]);continue;}if(fails)continue;
   let c=mode==='plastic'?color.copy(C.quiet).lerp(q.plastic>=0?C.plus:C.minus,Math.min(1,Math.abs(q.plastic)/.11)):mode==='load'&&Number.isFinite(q.forceN)?color.copy(C.quiet).lerp(q.forceN>=0?C.plus:C.minus,Math.min(1,Math.abs(q.forceN)/30000)):C.fold;
   line(N[q.a],N[q.b],c);line(N[q.b],N[q.c],c);if(core)seg(N[q.b],N[q.w],C.aux,.36,.65);
  }
  for(const q of Qs){if(!partOk(q.part))continue;const on=socketActive(q,sim);s.sockets++;if(!on)s.inactiveSockets++;materialPoint(q,detPos);if(fails&&!on){broken(q.node,detPos);v(q.node,C.off,S);}
   if(mounts||core||mode==='load'){if(on){const c=mode==='load'?heat(q.forceN):C.mount;line(q.node,detPos,c);v(detPos,c,P);}else{broken(q.node,detPos);v(q.node,C.off,S);}
    if(mounts)for(const b of q.base)seg(detPos,b,on?C.aux:C.off,0,.37);}
  }}
  if(contacts){for(const w of gear.wheels){const name='fender'+w.key;if(w.detached||sim.parts[name]?.detached||!(partOk(name)||scope==='tyre_'+w.key||scope==='wheel_'+w.key))continue;
   if(Number.isFinite(w.archClearanceM))for(const a of w.archProbes||[]){sphere(a.x,a.y,a.z,w.archClearanceM,C.seat);s.archTests++;}
   for(const hit of w.archHits||[]){line(hit.a,hit.n,C.mark);v(hit.n,C.mark,S);s.activeArchPairs++;}}
   if(all)environment(s);const h=sim.lastImpact;if(h.serial&&sim.time-h.time<.5&&partOk(h.part))v(h,C.foldDead,S);for(const f of car.contacts.faces||[]){if(!partOk(f.g.name)&&!(zoneNodes?.has(f.a.id)&&zoneNodes?.has(f.b.id)&&zoneNodes?.has(f.c.id)))continue;
   if(!faceEnabled(f,sim)){s.inactiveFaces++;continue;}s.contactFaces++;line(f.a,f.b,C.face);line(f.b,f.c,C.face);line(f.c,f.a,C.face);}
  }
  for(const w of gear.wheels){if(!all&&scope!=='wheel_'+w.key&&scope!=='tyre_'+w.key)continue;
   if(core||fails||mode==='load'||mode==='plastic')for(const l of w.links){s.belts++;const finite=typeof l.broken==='boolean';if(finite)s.finiteBelts++;
    if(l.broken){s.brokenBelts++;broken(l.a,l.b);continue;}if(fails)continue;const c=mode==='limits'?(finite?C.quiet:C.unbound):mode==='load'?heat(l.forceN):mode==='plastic'?color.copy(C.quiet).lerp(C.plastic,Math.min(1,Math.abs((l.rest??l.l)-l.l)/(l.l*.22))):C.rubber;line(l.a,l.b,c);}
   if(core||mode==='load'||mode==='plastic'){
    // These are force paths to a rotating bead, NOT new axial chassis beams.
    for(const st of w.states){line(w.center,st.n,st.beadTorn?C.foldDead:mode==='load'?heat(st.radialN):mode==='plastic'?color.copy(C.quiet).lerp(C.plastic,Math.min(1,(st.cordSet||0)/.038)):C.pressure);s.beadPaths++;}}
    if(fails||core){for(const st of w.states)if(st.beadTorn){s.tornBeads++;v(st.n,C.foldDead,S);}}
   if(!contacts&&!dims&&(core||fails||mounts||mode==='load'||mode==='plastic')){const sections=Array.isArray(w.members)?w.members:Object.values(w.members||{});
    if(sections.length){for(const q of sections){const a=N[q.anchor];if(!a)continue;const c=mode==='plastic'?color.copy(C.quiet).lerp(C.plastic,Math.min(1,Math.abs(q.plastic||0)/.055)):mode==='load'?color.copy(C.quiet).lerp(q.force>=0?C.plus:C.minus,Math.min(1,Math.abs(q.force||0)/20000)):C.strut;
      if(q.broken||w.detached){s.brokenMembers++;broken(a,w.center);}else if(!fails)line(a,w.center,c);s.suspensionPaths++;}}
    else for(const i of [w.anchor,w.fore,w.aft,w.lower]){if(w.detached)broken(w.center,N[i]);else line(w.center,N[i],C.strut);s.suspensionPaths++;}}
   if(contacts){const hub=w.center;if(hub.tyreObstacleContact&&hub.tyreRimAxis){
    const axes=[w.right,w.up,w.forward],rad=[hub.tyreRimHalfWidth,hub.tyreRadius,hub.tyreRadius];
    for(const [a,b] of [[0,1],[0,2],[1,2]])for(let j=0;j<10;j++)for(let k=j;k<=j+1;k++){
     const u=rad[a]*cir[k][0],v=rad[b]*cir[k][1];L.v(hub.x+axes[a].x*u+axes[b].x*v,hub.y+axes[a].y*u+axes[b].y*v,hub.z+axes[a].z*u+axes[b].z*v,C.mount);}
    s.rimEllipsoids++;}
    for(const st of w.states){const n=st.n;if(n.tyreObstacleContact){sphere(n.x,n.y,n.z,n.tyreRadius??wheelSpec.treadNodeRadius,C.pressure);s.treadSpheres++;}}
    for(let i=0;i<w.patchN;i++){const o=w.patch[i];if(!Number.isFinite(o.x+o.y+o.z))continue;
      v(o,C.patch,S);const sf=Math.min(.35,Math.max(.022,o.fn/2500));L.v(o.x,o.y,o.z,C.patch);L.v(o.x+o.nx*sf,o.y+o.ny*sf,o.z+o.nz*sf,C.patch);s.roadSamples++;}}}
  if((core||mode==='load')&&all){for(const [a,b] of [[gear.wheels[0],gear.wheels[1]],[gear.wheels[2],gear.wheels[3]]]){if(!a||!b||a.detached||b.detached||a.members?.[3]?.broken||b.members?.[3]?.broken)continue;s.antirollPairs++;
   for(const w of [a,b])seg(w.center,N[w.anchor],mode==='load'?heat(w.antirollN,10000):C.plastic,.25,.72);}}
  for(const g of Object.values(car.glass?.panes||{})){if(!partOk(g.hostName)||g.open||g.stage>=2&&g.material==='tempered')continue;
   if(contacts){for(const q of g.probe){car.glass.point(g.id,q.u,q.v,probePos);v(probePos,C.glass,P);s.glassSamples++;}}
   if(core||mode==='load')for(const q of g.modes||[]){s.filmModes++;for(const a of [q.a,q.b,q.c])seg(q.p,a,mode==='load'?heat(q.forceN,2000):C.glass,.12,.87);}}
  if(dims){if(all||scope==='chassis'||zone){for(const b of B){if(b.part!=='chassis'||zone&&b.zone!==zone)continue;const a=N[b.a],d=N[b.b];if(b.broken)broken(a,d);else line(a,d,(palette.get(b.zone)||C.frame));}}
   if(all||scope==='chassis')for(const g of geometryGauges(car)){line(g.a,g.b,C.ref);v(g.a,C.mark,S);v(g.b,C.mark,S);}}
  if(mounts&&pick?.family==='socket'){const q=Qs[pick.id];if(q){materialPoint(q,detPos);v(detPos,C.mark,S);for(const a of q.base)line(detPos,a,C.ref);}}
  if(pick){const id=pick.id;if(pick.family==='beam'&&B[id]){const b=B[id];if(match(b)){v(N[b.a],C.mark,S);v(N[b.b],C.mark,S);if(!b.broken)line(N[b.a],N[b.b],C.mark);}}
   else if(pick.family==='node'&&N[id]&&(partOk(N[id].part)||zoneNodes?.has(id)))v(N[id],C.mark,S);
   else if(pick.family==='fold'&&F[id]&&(partOk(F[id].part)||zoneNodes?.has(F[id].b)))for(const k of ['a','b','c','w'])v(N[F[id][k]],C.mark,S);
   else if(pick.family==='socket'&&Qs[id]){const q=Qs[id];v(q.node,C.mark,S);v(materialPoint(q,detPos),C.ref,S);}
   else if(pick.family==='member'&&members[id]){const {w,q}=members[id];v(w.center,C.mark,S);v(N[q.anchor],C.mark,S);if(!q.broken&&!w.detached)line(w.center,N[q.anchor],C.mark);}
   else if(pick.family==='belt'&&belts[id]){const l=belts[id];if(!l.broken)line(l.a,l.b,C.mark);v(l.a,C.mark,S);v(l.b,C.mark,S);}
   else if(pick.family==='bead'&&shoulders[id]){const {w,st}=shoulders[id];line(w.center,st.n,C.mark);v(st.n,C.mark,S);}
   else if(pick.family==='film'&&films[id]){const q=films[id];for(const n of [q.p,q.a,q.b,q.c])v(n,C.mark,S);}}

  L.end();P.end();S.end();s.lineSegments=L.count/2;s.drawPoints=P.count+S.count;last=s;
 }
 let disposed=false;return {dispose(){if(disposed)return;disposed=true;root.removeFromParent();root.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});},set(v){root.visible=!!v;},update,get stats(){return last;},get visible(){return root.visible;}};
}
