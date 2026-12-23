/** Read-only instrumentation. Nothing in this module writes to an integrator,
 * contact or attachment. Rest fields define measuring gauges, never targets. */
export const D2R=180/Math.PI;
const norm2=(x,y,z)=>x*x+y*y+z*z;
export const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
export const held=n=>n.fixed===true||n.pinned===true||n.invMass===0;
export const isSeat=b=>b.kind==='seat'||b._pad;
export function unlimited(b){return b.unbreakable===true||b.breakStrain===Infinity||b.breakStrain>=1e5;}
export function faceEnabled(f,sim){
 const labels=sim.materialIslandByNode;
 if(f.pane&&sim.glass?.panes[f.pane]?.open||f.e1?.broken||f.e2?.broken||f.e3?.broken||labels&&(labels[f.a.id]!==labels[f.b.id]||labels[f.a.id]!==labels[f.c.id]))return false;
 const {a,b,c}=f,u=b.x-a.x,v=b.y-a.y,w=b.z-a.z,x=c.x-a.x,y=c.y-a.y,z=c.z-a.z;
 return norm2(v*z-w*y,w*x-u*z,u*y-v*x)>=1e-10;
}
export function checkBeam(b,sim,id=sim.beams.indexOf(b)){
 const a=sim.nodes[b.a],c=sim.nodes[b.b],len=distance(a,c),on=!b.broken&&(!isSeat(b)||len<b.original&&!sim.parts[b.part]?.detached);
 // The fallback is STATIC spring force only, explicitly identified in the UI;
 // it excludes damping, buckling and asymmetric laws. Never invent impulse data.
 const direct=Number.isFinite(b.axialForceN),force=b.broken?0:direct?b.axialForceN:!on?0:b.stiffness*(len-b.rest);
 return {id,part:b.part,zone:b.zone||null,material:b.material||null,kind:b.kind,a:b.a,b:b.b,L:len,L0:b.original,Lp:b.rest,
  elasticStrain:(len-b.rest)/b.original,forceN:force,measured:direct,setM:b.rest-b.original,yieldStrain:b.yieldStrain,
  yieldCompression:b._cy||b.yieldStrain,breakCompression:b._ruptureC||b.breakStrain*(b._isMount?1.16:1.22),breakStrain:b.breakStrain,broken:b.broken,loss:b.breakReason||null,breakForceN:b.broken?b.breakForceN??null:null,breakStep:b.broken?b.breakStep??null:null,oneWay:!!isSeat(b),on};
}
export function materialPoint(q,out={}){out.x=out.y=out.z=0;for(let i=0;i<q.w.length;i++){const n=q.base[i],w=q.w[i];out.x+=w*n.x;out.y+=w*n.y;out.z+=w*n.z;}return out;}
export function socketActive(q,sim){return !(q.off||sim.parts[q.part]?.free||q.legs&&sim.beams[q.legs[0]].broken);}
// Three separated real fastener lands form a local orthonormal measurement frame.
// A degenerate support triangle cannot provide an observable orientation.
function xyz(n,rest=false){return rest?[n.rx,n.ry,n.rz]:[n.x,n.y,n.z];}
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=a=>{const n=Math.sqrt(dot(a,a));return n>1e-9?a.map(x=>x/n):null;};
function triplet(ids,ns){let best=-1,tri=null;for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++)for(let k=j+1;k<ids.length;k++){
 const o=xyz(ns[ids[i]],true),x=sub(xyz(ns[ids[j]],true),o),y=sub(xyz(ns[ids[k]],true),o),z=cross(x,y),area=dot(z,z);
 if(area>best){best=area;tri=[ids[i],ids[j],ids[k]];}}
 if(!(best>1e-8))return null;
 const base=xyz(ns[tri[0]],true),normal=cross(sub(xyz(ns[tri[1]],true),base),sub(xyz(ns[tri[2]],true),base));
 let witness=null,vol=0;for(const id of ids){const d=dot(normal,sub(xyz(ns[id],true),base));if(Math.abs(d)>Math.abs(vol)){vol=d;witness=id;}}
 const area=Math.sqrt(best);return {tri,area,witness:Math.abs(vol)>Math.max(1e-8,area*.003)?witness:null,vol};}
function frame(spec,ns,rest){if(!spec)return null;const p=spec.tri.map(i=>xyz(ns[i],rest)),u=sub(p[1],p[0]),v=sub(p[2],p[0]),n=cross(u,v);
 if(Math.sqrt(dot(n,n))<Math.max(1e-6,.03*spec.area))return null;
 if(spec.witness!=null&&dot(n,sub(xyz(ns[spec.witness],rest),p[0]))*Math.sign(spec.vol)<.02*Math.abs(spec.vol))return null;
 const x=unit(u),z=unit(n);return x&&z?[x,cross(z,x),z]:null;}
function centroid(ids,ns,rest){const a=[0,0,0];for(const id of ids){const n=ns[id];a[0]+=rest?n.rx:n.x;a[1]+=rest?n.ry:n.y;a[2]+=rest?n.rz:n.z;}return a.map(v=>v/ids.length);}
function components(v,axes){return axes.map(axis=>dot(axis,v));}
export function createMountGauges(sim){
 const ns=sim.nodes,items=[];
 for(const part of Object.values(sim.parts)){
  // Multiple receivers (e.g. exhaust hangers vs engine flex) are separate
  // gauges. Never average across different material assemblies.
  const groups=new Map();for(const id of part.mounts||[]){const b=sim.beams[id];if(!b)continue;const ca=ns[b.a].part===part.name,ci=ca?b.a:b.b,pi=ca?b.b:b.a,name=ns[pi].part;
   if(!groups.has(name))groups.set(name,{child:new Set(),parent:new Set(),legs:[]});const g=groups.get(name);g.child.add(ci);g.parent.add(pi);g.legs.push(id);}
  for(const [receiver,g] of groups){const ch=[...g.child],pa=[...g.parent],cs=triplet(ch,ns),ps=triplet(pa,ns),cr=frame(cs,ns,true),pr=frame(ps,ns,true),d0=sub(centroid(ch,ns,true),centroid(pa,ns,true));
   const bind=(cr&&pr)?cr.map(axis=>components(axis,pr)):null,delta0=pr?components(d0,pr):null;
   items.push({name:part.name,receiver,legs:g.legs,ch,pa,cs,ps,bind,delta0,part});}
 }
 return ()=>items.map(g=>{const p=frame(g.ps,ns,false),c=frame(g.cs,ns,false),d=sub(centroid(g.ch,ns,false),centroid(g.pa,ns,false));
  const disp=p&&g.delta0?Math.hypot(...sub(components(d,p),g.delta0)):null;
  let deg=null;if(p&&c&&g.bind){let tr=0;for(let i=0;i<3;i++)tr+=dot(components(c[i],p),g.bind[i]);deg=Math.acos(Math.max(-1,Math.min(1,(tr-1)/2)))*D2R;}
  return {part:g.name,receiver:g.receiver,displacementM:disp,rotationDeg:deg,surviving:g.legs.filter(id=>!sim.beams[id].broken).length,total:g.legs.length,detached:g.part.detached};});
}
export function geometryGauges(car){const {sim,gear}=car,ns=sim.nodes,body=sim.parts.chassis?.nodes.map(i=>ns[i])||[];
 // R4/R5 use four rail masses per cross-section. R5 exposes those exact IDs;
 // older fixtures fall back to the four matching mass points, never a mesh.
 const rings=sim.sections?.rings??[-2.015,-1.67,-1.32,-.97,-.68,-.10,.54,.96,1.31,1.66,1.995].map(z=>body.filter(n=>Math.abs(n.rz-z)<1e-6).slice(0,4).map(n=>n.id));
 const center=(r)=>{if(!r?.length)return null;const a={x:0,y:0,z:0,rx:0,ry:0,rz:0};for(const id of r){const n=typeof id==='number'?ns[id]:id;for(const k of Object.keys(a))a[k]+=n[k]/r.length;}return a;};
 const c=rings.map(center),ws=Object.fromEntries(gear.wheels.map(w=>[w.key,ns[w.hub]])),rows=[];
 const add=(name,a,b)=>{if(!a||!b)return;const d=distance(a,b),d0=Math.hypot(a.rx-b.rx,a.ry-b.ry,a.rz-b.rz);rows.push({name,a,b,restM:d0,currentM:d,deltaM:d-d0});};
 add('Крайние сечения',c[0],c.at(-1));add('Передок → моторный щит',c[0],c[4]);add('Щит → задняя переборка',c[4],c[7]);
 const away=Object.fromEntries(gear.wheels.map(w=>[w.key,w.detached]));if(!away.FL&&!away.RL)add('База ступиц слева',ws.FL,ws.RL);if(!away.FR&&!away.RR)add('База ступиц справа',ws.FR,ws.RR);
 const top=sim.sections?.roof?.flat()??body.filter(n=>n.tag==='roof').map(n=>n.id);if(top.length>=6){add('Высота крыши над полом',center(top.slice(2,4)),center(rings[5]?.slice(0,2)));add('Диагональ крыши',ns[top[0]],ns[top.at(-1)]);}
 add('Диагональ пола ячейки',ns[rings[4]?.[0]],ns[rings[7]?.[1]]);
 for(const [side,F,R] of [['L',gear.wheels[0],gear.wheels[2]],['R',gear.wheels[1],gear.wheels[3]]])if(F&&R)add(`База верхних опор ${side}`,ns[F.anchor],ns[R.anchor]);
 return rows;
}
// A reinforcement strand, a torn shoulder bead and an open air seal are different states.
export function beltGauge(l){const finite=typeof l.broken==='boolean',rest=Number.isFinite(l.rest)?l.rest:null;return {nodes:[l.a.id,l.b.id],lengthM:distance(l.a,l.b),designM:l.l,restM:rest,setM:rest===null?null:rest-l.l,k:l.k,forceN:l.forceN??null,finite,broken:finite?l.broken:null,strain:l.strain??null,peakTension:l.peakTension??null,peakCompression:l.peakCompression??null,damage:l.damage??null,reason:l.breakReason??null,breakStep:l.breakStep??null,breakForceN:l.breakForceN??null};}
export const wheelRows=gear=>gear.wheels.map(w=>({id:w.key,brokenCordCount:w.brokenCordCount??null,tornShoulders:w.states.filter(t=>t.beadTorn).length,punctured:!!w.punctured,loadN:w.load,slipMps:w.slip,angleDeg:w.roadLoad>0?w.slipAngle*D2R:null,slipRatio:w.roadLoad>0&&Number.isFinite(w.slipRatio)?w.slipRatio:null,usage:w.roadLoad>0?w.usage:null,antirollN:w.antirollN??null,roadShearWorkJ:w.roadShearWorkJ??null,brakeWorkJ:w.brakeWorkJ??null,rollingWorkJ:w.rollingWorkJ??null,roadLoadN:w.roadLoad,fxN:w.fxLong,fyN:w.fyLat,archNormalN:w.mechanical?.archNormalN,archTorqueNm:w.mechanical?.archTorqueNm,obstacleImpulseNs:w.obstacleImpulseNs,mechanical:w.mechanical?{...w.mechanical}:null,pressureKPa:w.pressureKPa,brakeTorqueNm:w.brakeTorqueNm,travelM:w.travel,compressionM:w.compression,surface:w.surface,attached:!w.detached,grounded:w.grounded}));
