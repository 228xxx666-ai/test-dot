import {armPull} from './r5-structure-fixture.mjs';
/**
 * Intrinsic shape & panel-seam regression for S4. No rendering, animation,
 * scripted velocity, edits to solver state, or comparison to measurements of a real car.
 * Standalone: node tests/shell-regression.mjs [--root DIR] [--baseline DIR] [--report] [--json]
 * `--root` selects a checked-out revision with the same production entry points.
 */
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {resolve,join} from 'node:path';
const base=fileURLToPath(new URL('../',import.meta.url));
const DT=1/120, FAST=1/960, brake={brake:.68}, coast={}, gas={throttle:1};
const V=(x=0,y=0,z=0)=>({x,y,z}), add=(a,b)=>V(a.x+b.x,a.y+b.y,a.z+b.z), sub=(a,b)=>V(a.x-b.x,a.y-b.y,a.z-b.z),
 mul=(a,s)=>V(a.x*s,a.y*s,a.z*s),dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z,cross=(a,b)=>V(a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x),
 length=a=>Math.hypot(a.x,a.y,a.z),distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z),unit=a=>mul(a,1/Math.max(1e-12,length(a))),
 rest=n=>V(n.rx,n.ry,n.rz),average=arr=>mul(arr.reduce((a,b)=>add(a,b),V()),1/arr.length),
 avg=a=>a.reduce((s,n)=>s+n,0)/Math.max(1,a.length),rms=a=>Math.sqrt(avg(a.map(n=>n*n))),
 quant=(arr,f)=>{if(!arr.length)return 0;const a=[...arr].sort((a,b)=>a-b);return a[Math.floor((a.length-1)*f)];},
 round=(v,d=4)=>Number.isFinite(v)?+v.toFixed(d):null;
const kw=(object,d=5)=>JSON.parse(JSON.stringify(object,(k,v)=>typeof v==='number'&&!Number.isInteger(v)?round(v,d):v));
const plane=()=>({height:()=>0,normal:()=>({x:0,y:1,z:0}),grip:()=>1,contact:()=>null});
function run(c,t,input=coast,hook){for(let i=0,N=Math.round(t/DT);i<N;i++){c.step(DT,input);if(hook)hook(i);}}
function com(c){let x=0,y=0,z=0,vx=0,vy=0,vz=0,m=0;for(const p of c.sim.nodes){m+=p.mass;x+=p.x*p.mass;y+=p.y*p.mass;z+=p.z*p.mass;vx+=p.vx*p.mass;vy+=p.vy*p.mass;vz+=p.vz*p.mass;}return{x:x/m,y:y/m,z:z/m,vx:vx/m,vy:vy/m,vz:vz/m,kmh:Math.hypot(vx,vz)*3.6/m};}
function speed(c,v,hook){let q=com(c);for(let i=0;i<30/DT&&q.kmh<v;i++){c.step(DT,gas);q=com(c);if(hook)hook(i);}if(q.kmh<v)throw Error('Target velocity not reached: '+v);return q;}
function begin(c){run(c,70/120,brake);}
// Express each physical seam marker relative to a nearby chassis triangle.
// Local barycentric coordinates follow elastic strain of the reference cell;
// the normal offset and residual axes rotate with it (not a world-point difference).
function makeMarker(c,n){
 const rn=rest(n),pts=c.sim.parts.chassis.nodes.map(i=>c.sim.nodes[i]).sort((a,b)=>distance(rest(a),rn)-distance(rest(b),rn)).slice(0,9);
 let best;
 for(let i=0;i<pts.length;i++)for(let j=i+1;j<pts.length;j++)for(let k=j+1;k<pts.length;k++){
  const a=rest(pts[i]),b=rest(pts[j]),d=rest(pts[k]),u=sub(b,a),v=sub(d,a),d0=sub(rn,a),nu=cross(u,v),area=length(nu),uu=dot(u,u),uv=dot(u,v),vv=dot(v,v),det=uu*vv-uv*uv;
  if(det<1e-8||area/Math.max(uu,vv,distance(b,d)**2)<.13)continue;
  const q=(vv*dot(d0,u)-uv*dot(d0,v))/det,w=(uu*dot(d0,v)-uv*dot(d0,u))/det,h=dot(d0,unit(nu));
  const over=Math.max(0,-q)+Math.max(0,-w)+Math.max(0,q+w-1),span=uu+vv;
  const s=h*h+over*over*span+.12*distance(average([a,b,d]),rn)**2+.010*span;
  if(!best||s<best.score)best={score:s,a:pts[i],b:pts[j],c:pts[k],q,w,h};
 }
 if(!best)throw Error('No chassis triangle near '+n.part);
 const t=best;
 return ()=>{const u=sub(t.b,t.a),v=sub(t.c,t.a),e=unit(u),h=unit(cross(u,v)),side=cross(h,e);
   const predicted=add(t.a,add(mul(u,t.q),add(mul(v,t.w),mul(h,t.h)))),res=sub(n,predicted);
   return V(dot(res,e),dot(res,side),dot(res,h));};
}
function uniqNearest(c,name,coords){const ns=c.sim.parts[name].nodes.map(i=>c.sim.nodes[i]);const ids=coords.map(p=>{const wanted=V(...p);return ns.reduce((a,n)=>distance(rest(n),wanted)<distance(rest(a),wanted)?n:a);});return [...new Set(ids)];}
// Fixed outer locations, not all nodes: increasing the mesh resolution must not alter
// percentiles by adding internal points. Eight door corners and latch edges per side,
// and six outer bumper corners/centre points per end are common to both revisions.
function seamMarkers(c){
 const list=[];
 for(const sign of [-1,1])for(const front of [true,false]){
  const name='door'+(front?'F':'R')+(sign<0?'L':'R'),a=front?-.807:.142,b=front?.119:1.065,ta=front?-.39:.165,tb=front?.10:.761;
  const points=[[.826,.388,a],[.835,.39,b],[.862,.876,a],[.862,.874,b],[.628,1.338,ta],[.628,1.35,tb],[.842,.69,b]].map(([x,y,z])=>[x*sign,y,z]);
  for(const n of uniqNearest(c,name,points))list.push({kind:'door',name,id:n.id,f:makeMarker(c,n)});
 }
 for(const s of [-1,1]){const name=s<0?'frontBumper':'rearBumper',coordinates=[];for(const x of [-.78,0,.78])for(const y of [.39,.575])coordinates.push([x,y,s*(x===0?2.234:2.218)]);
  for(const n of uniqNearest(c,name,coordinates))list.push({kind:'bumper',name,id:n.id,f:makeMarker(c,n)});}
 return list;
}
function seams(createVehicle,createWorld){
 const stages={};let guards=0,detachedBeforeCrash=[],checkedParts;
 for(const mode of ['idle','turn','ripple']){
  const w=mode==='ripple'?createWorld():plane();const c=createVehicle({world:w,x:mode==='ripple'?30:0,z:mode==='ripple'?48:0,y:.002,yaw:0});begin(c);
  const marks=seamMarkers(c);checkedParts=[...new Set(marks.map(p=>p.name))];run(c,1.2,{brake:.68});
  const anchor=marks.map(()=>V());let nBase=0;
  run(c,.45,{brake:.68},()=>{marks.forEach((m,i)=>{anchor[i]=add(anchor[i],m.f());});nBase++;});for(let i=0;i<anchor.length;i++)anchor[i]=mul(anchor[i],1/nBase);
  const measures={door:{abs:[],move:[],peak:{v:0}},bumper:{abs:[],move:[],peak:{v:0}}};let samples=0,minZ=Infinity,maxZ=-Infinity,minKmh=Infinity,maxKmh=0,terrain=0;
  function record(){const m=com(c);if(!Number.isFinite(m.kmh))throw Error('Nonfinite moving vehicle');minZ=Math.min(minZ,m.z);maxZ=Math.max(maxZ,m.z);minKmh=Math.min(minKmh,m.kmh);maxKmh=Math.max(maxKmh,m.kmh);terrain=Math.max(terrain,...c.gear.wheels.map(wc=>w.height(wc.center.x,wc.center.z)));
   marks.forEach((m,i)=>{const a=m.f(),d=1000*distance(a,anchor[i]),g=measures[m.kind];g.abs.push(1000*length(a));g.move.push(d);if(d>g.peak.v)g.peak={v:d,label:m.name,id:m.id};});samples++;}
  if(mode==='idle')run(c,1,{brake:.68},record);
  if(mode==='turn'){speed(c,30);run(c,1.7,{throttle:.28,steer:.40},record);}
  if(mode==='ripple'){
   for(let i=0;i<14/DT;i++){const m=com(c);if(m.z<0)break;
    c.step(DT,{throttle:.6});if(m.z<35)record();}
   if(terrain<.065||minZ>4)throw Error('Did not drive across actual suspension lane');
  }
  if(!samples)throw Error('No runway samples');
  const out={samples,peakKmh:maxKmh,terrainM:terrain,broken:c.sim.stats().broken,yielded:c.sim.stats().yielded};for(const [kind,v] of Object.entries(measures))out[kind]={
   p95DesignMm:quant(v.abs,.95),maxDesignMm:Math.max(...v.abs),p95MovementMm:quant(v.move,.95),maxMovementMm:v.peak.v,peakName:v.peak.label||null};
  stages[mode]=out;guards+=c.sim.stats().guardHits;detachedBeforeCrash=detachedBeforeCrash.concat(c.telemetry().detachedNames);
 }
 return {stages,guards,detachedBeforeCrash,checkedParts};
}
// Shape probes use distances/angles within an object, so neither rigid translation
// nor a component tumbling in the air counts as a dent. Fictitious absolute world angles do not count.
function sectionProbe(c){
 const nodes=c.sim.parts.chassis.nodes.map(i=>c.sim.nodes[i]);
 const pick=z=>nodes.filter(n=>Math.abs(n.rz-z)<1e-5),front=pick(-2.015),firewall=pick(-.68);
 if(front.length<4||firewall.length<4)throw Error('Front rail gauge stations changed');
 return ()=>distance(average(front),average(firewall));
}
function hoodProbe(c){const xs=[.67,.732,.704],ys=[.815,.855,.91],zs=[-2.03,-1.44,-.84];
 const rows=zs.map((z,i)=>uniqNearest(c,'hood',[[-xs[i],ys[i],z],[xs[i],ys[i],z]]));if(rows.some(a=>a.length!==2))throw Error('Hood deck gauge points missing');
 return ()=>{const [f,m,r]=rows.map(average),x=unit(add(sub(rows[0][1],rows[0][0]),sub(rows[2][1],rows[2][0]))),up=unit(cross(sub(r,f),x));return {chord:distance(f,r),crown:dot(sub(m,f),up)};};
}
function outerPoints(c,name){
 if(name==='hood'){const a=[];for(const [z,y,x] of [[-2.03,.815,.67],[-1.44,.855,.732],[-.84,.91,.704]])for(const s of [-1,1])a.push([s*x,y,z]);return uniqNearest(c,name,a);}
 if(name==='frontBumper'){const a=[];for(const x of [-.78,0,.78])for(const y of [.39,.575])for(const z of [-2.218,-2.057])a.push([x,y,z-(x===0?.016:0)]);return uniqNearest(c,name,a);}
 const s=name.endsWith('L')?-1:1,z=-1.32;
 if(name.startsWith('door'))return uniqNearest(c,name,[[s*.826,.388,-.807],[s*.835,.39,.119],[s*.862,.876,-.807],[s*.862,.874,.119],[s*.628,1.338,-.39],[s*.628,1.35,.10]]);
 return uniqNearest(c,name,[[s*.837,.408,z-.54],[s*.86,.653,z-.29],[s*.862,.755,z+.13],[s*.835,.412,z+.55],[s*.778,.844,z-.45],[s*.767,.877,z+.51]]);
}
function partProbe(c,name){const ns=outerPoints(c,name),a=[];for(let i=0;i<ns.length;i++)for(let j=i+1;j<ns.length;j++)a.push([ns[i],ns[j]]);
 const beamIds=c.sim.beams.filter(b=>b.part===name&&b.kind==='panel'),folds=(c.sim.folds||[]).filter(f=>f.part===name);
 return {name,pairs:a,read:()=>a.map(([p,q])=>distance(p,q)),set:()=>Math.max(beamIds.reduce((mx,b)=>Math.max(mx,Math.abs(b.rest/b.original-1)),0),folds.reduce((mx,f)=>Math.max(mx,.012*Math.abs(f.rest-f.original)/.003),0)),
   location:()=>average(ns),detached:()=>c.sim.parts[name].detached};
}
const configs=[{name:'moderate',target:30,offset:false},{name:'severe',target:55,offset:false},{name:'offset',target:62,offset:true},{name:'post-wall-local-peel',target:55,offset:false,pullAfter:true}];
function crash(createVehicle,config){
 const {name,target,offset,overlap,pole}=config;
 // A stationary test face is positioned clear of the moving vehicle after a genuine powered run-up.
 // It is retracted 0.45 s after FIRST contact to separate persistent deformation from contact force.
 const world=plane();let enabled=false,zFace=0,xEdge=1e4,clock=0,first=null,preSpeed=null,entryKmh=null;
 world.contact=(x,y,z,r)=>{
  if(!enabled||y-r>2.8||z-r>zFace)return null;
  if(pole){const dx=x-xEdge,dz=z-(zFace-pole),d=Math.hypot(dx,dz);if(d>=pole+r)return null;
   if(first===null){first=clock;entryKmh=preSpeed;}return {nx:d>1e-8?dx/d:0,ny:0,nz:d>1e-8?dz/d:1,depth:pole+r-d,type:'fixture-post'};}
  if(x-r>xEdge)return null;
  const dx=Math.max(0,x-xEdge),dz=Math.max(0,z-zFace),d=Math.hypot(dx,dz);if(d>=r)return null;
  if(first===null){first=clock;entryKmh=preSpeed;}
  if(d>1e-8)return {nx:dx/d,ny:0,nz:dz/d,depth:r-d,type:'fixture'};
  return zFace-z<xEdge-x?{nx:0,ny:0,nz:1,depth:r+zFace-z,type:'fixture'}:{nx:1,ny:0,nz:0,depth:r+xEdge-x,type:'fixture'};
 };
 const c=createVehicle({world,x:0,z:0,y:.002,yaw:config.yaw??(offset?.22:0)});begin(c);run(c,1.3,brake);const reached=speed(c,target);
 const rail=sectionProbe(c),hood=hoodProbe(c),parts=['frontBumper','hood','fenderFL','fenderFR','doorFL','doorFR'].map(n=>partProbe(c,n));
 const rail0=rail(),h0=hood(),base=Object.fromEntries(parts.map(p=>[p.name,p.read()]));
 zFace=Math.min(...c.sim.nodes.map(n=>n.z-(n.radius??0)))-.26;xEdge=offset?reached.x+.06:1e6;
 if(Number.isFinite(overlap)){const ns=c.sim.parts.frontBumper.nodes.map(i=>c.sim.nodes[i]),left=Math.min(...ns.map(n=>n.x)),right=Math.max(...ns.map(n=>n.x));xEdge=left+(right-left)*overlap;}
 enabled=true;
 let railOn=null,hoodOn=null,onRemove=null,bodySetOn=null,hoodSetOn=null,railPeak=0,hoodFoldPeak=0,hoodChordPeak=0;
 const railBeams=c.sim.beams.filter(b=>b.kind==='skeleton'&&c.sim.nodes[b.a].rz<-.68&&c.sim.nodes[b.b].rz<-.68);
 const state={};for(const p of parts)state[p.name]={maxRms:0,onsetMs:null,plasticMs:null,detachMs:null,whenDetach:null,atRetract:null,early:[],tail:[]};
 const tailR=[],tailH=[],tailC=[],paths=[],releaseTimes={};const jaw=config.pullAfter?armPull(c):null;let trials=0;
 for(let i=0;i<3200;i++){
  clock=i*FAST;const t=first===null?null:clock-first;
  if(t!==null&&t>=.45&&enabled){enabled=false;onRemove=t;}
  if(jaw&&t!==null&&t>=.50)jaw.on=true;preSpeed=com(c).kmh;c.step(FAST,coast);
  if(first===null)continue;const at=(i+1)*FAST-first;
  if(at>2.55)break;
  const rs=rail0-rail(),hh=hood(),hs=hh.crown-h0.crown,cs=h0.chord-hh.chord;
  if(railOn===null&&rs>=.02)railOn=at*1000;
  if(hoodOn===null&&(Math.abs(hs)>.015||cs>.025))hoodOn=at*1000;
  if(enabled){railPeak=Math.max(railPeak,rs);hoodFoldPeak=Math.max(hoodFoldPeak,Math.abs(hs));hoodChordPeak=Math.max(hoodChordPeak,cs);}
  const hPlastic=parts[1].set();if(hoodSetOn===null&&hPlastic>.012)hoodSetOn=at*1000;
  if(bodySetOn===null&&railBeams.some(b=>Math.abs(b.rest/b.original-1)>.012))bodySetOn=at*1000;
  if(at>=2.2){tailR.push(rs);tailH.push(hs);tailC.push(cs);}
  for(const p of parts){const st=state[p.name],de=p.read(),errs=de.map((x,j)=>x-base[p.name][j]),distortion=rms(errs);
   if(enabled)st.maxRms=Math.max(st.maxRms,distortion);
   if(st.onsetMs===null&&distortion>.01)st.onsetMs=1000*at;
   if(st.plasticMs===null&&p.set()>.012)st.plasticMs=1000*at;
   if((at<.65&&i%2===0)||(!st.whenDetach&&p.detached()))st.early.push({ms:at*1000,de});
   if(st.detachMs===null&&p.detached()){st.detachMs=at*1000;st.whenDetach=de;}
   if(!enabled&&!st.atRetract)st.atRetract=de;
   if(at>=2.2&&i%5===0)st.tail.push(de);
  }
  const current=c.sim.parts;for(const [key,p] of Object.entries(current))if(p.detached&&releaseTimes[key]===undefined)releaseTimes[key]=at*1000;
  if(++trials%16===0&&at<.31)paths.push([Math.round(at*1000),round(rs*100,1),round(cs*100,1),round(hs*100,1)]);
 }
 if(!onRemove||tailR.length<100)throw Error('Fixture did not hit / unload');
 const pp={};for(const p of parts){const st=state[p.name],pre=base[p.name],fin=pre.map((_,j)=>avg(st.tail.map(e=>e[j]))),err=fin.map((v,j)=>v-pre[j]),endRms=rms(err),finalIdx=err.reduce((a,b,i)=>Math.abs(b)>Math.abs(err[a])?i:a,0);
  const eu=p.pairs[finalIdx],tail=st.tail.map(a=>a[finalIdx]),beforeVector=(st.whenDetach||pre).map((v,j)=>v-pre[j]),releaseRms=rms(beforeVector);
  const shapeSimilarity=st.whenDetach&&endRms*releaseRms>1e-10?avg(beforeVector.map((v,j)=>v*err[j]))/(endRms*releaseRms):null;
  // Retrospective witness: the same pair that has the largest final change must
  // already have moved in that direction before release. Require a 5 ms window,
  // so a one-step contact spike does not count as a persistent change.
  let firstAligned=null,streak=null;const sign=Math.sign(err[finalIdx]),threshold=Math.max(.005,Math.abs(err[finalIdx])*.40);
  for(const sample of st.early){const shift=sign*(sample.de[finalIdx]-pre[finalIdx]);if(shift>=threshold){if(streak===null)streak=sample.ms;if(sample.ms-streak>=5){firstAligned=streak;break;}}else streak=null;}
  const pair=(v)=>Number.isFinite(v)?100*v:null;
  pp[p.name]={peakShapeRmsCm:100*st.maxRms,afterShapeRmsCm:100*endRms,shapeRmsAtDetachCm:st.whenDetach?100*releaseRms:null,detachToFinalShapeCosine:shapeSimilarity,onsetMs:st.onsetMs,plasticMs:st.plasticMs,detachMs:st.detachMs,
   pair:{firstAlignedMs:firstAligned,ids:eu.map(n=>n.id),restPositions:eu.map(n=>[n.rx,n.ry,n.rz]),beforeCm:pair(pre[finalIdx]),atDetachCm:pair(st.whenDetach?.[finalIdx]),atRetractCm:pair(st.atRetract?.[finalIdx]),afterCm:pair(fin[finalIdx]),afterOscillationCm:100*(Math.max(...tail)-Math.min(...tail))}};
 }
 return {name,target,entryKmh,afterWallRemovalS:onRemove,rail:{beforeCm:100*rail0,onsetMs:railOn,plasticMs:bodySetOn,peakShortCm:100*railPeak,afterShortCm:100*avg(tailR),afterOscillationCm:100*(Math.max(...tailR)-Math.min(...tailR))},
  hood:{beforeChordCm:100*h0.chord,geometricOnsetMs:hoodOn,plasticMs:hoodSetOn,peakChordShortCm:100*hoodChordPeak,afterChordShortCm:100*avg(tailC),peakAbsFoldCm:100*hoodFoldPeak,afterSignedFoldCm:100*avg(tailH)},
  parts:pp,releaseTimes,guards:c.sim.stats().guardHits,allFinite:c.sim.nodes.every(n=>[n.x,n.y,n.z,n.vx,n.vy,n.vz].every(Number.isFinite)),paths};
}
function releasedWithScar(p){return p.detachMs!==null&&p.onsetMs!==null&&p.plasticMs!==null&&p.onsetMs+4<p.detachMs&&p.plasticMs<p.detachMs&&p.afterShapeRmsCm>=1.15&&Math.abs(p.pair.afterCm-p.pair.beforeCm)>=2&&p.pair.afterOscillationCm<4&&p.detachToFinalShapeCosine>.28&&p.pair.firstAlignedMs!==null&&p.pair.firstAlignedMs+4<p.detachMs;}
function gate(r){const T=[],check=(name,ok)=>T.push({name,pass:!!ok});const b=r.seams.stages;
 check('Кромки исправных дверей в покое: 95-й процентиль отклонения от проектной посадки ≤8 мм',b.idle.door.p95DesignMm<=8);
 check('Лицевые точки исправных бамперов в покое: 95-й процентиль отклонения от проектной посадки ≤12 мм',b.idle.bumper.p95DesignMm<=12);
 check('Двери на повороте и реальной гребёнке: 95-й процентиль движения от нагруженной посадки ≤12 мм',Math.max(b.turn.door.p95MovementMm,b.ripple.door.p95MovementMm)<=12);
 check('Бамперы на повороте и гребёнке: 95-й процентиль движения ≤18 мм',Math.max(b.turn.bumper.p95MovementMm,b.ripple.bumper.p95MovementMm)<=18);
 check('На обычной дороге и гребёнке крепления не отделяются',r.seams.detachedBeforeCrash.length===0);
 const [m,s,o]=r.crashes,hm=m.parts.hood,bm=m.parts.frontBumper;
 check('Умеренный удар: бампер и капот остаются на автомобиле',hm.detachMs===null&&bm.detachMs===null);
 check('Умеренный удар: после разгрузки передок короче не менее чем на 7 см, капот имеет ≥1 см собственной остаточной формы',m.rail.afterShortCm>=7&&hm.afterShapeRmsCm>=1);
 check('У сильного прямого удара остаточный ход передка больше умеренного; хвост наблюдения устойчив (<2 см размаха)',s.rail.afterShortCm>m.rail.afterShortCm+4&&s.rail.afterOscillationCm<2);
 check('Измеримый шрам есть до и после реального локального отрыва, в том числе под последующей нагрузкой съёмника', r.crashes.some(a=>Object.values(a.parts).some(releasedWithScar)));
 check('Бампер хотя бы в одном ударе сохраняет ≥1 см изменения собственных размеров и ≥25% от пика при нагрузке',r.crashes.some(a=>{const b=a.parts.frontBumper;return b.afterShapeRmsCm>=1&&b.afterShapeRmsCm>=.25*b.peakShapeRmsCm;}));
 check('Перед первым отделением крупной передней панели в двух сильных сериях уже смята силовая секция', [s,o].every(a=>{const ds=Object.values(a.parts).flatMap(p=>p.detachMs===null?[]:[p.detachMs]);return !ds.length||(a.rail.onsetMs!==null&&a.rail.plasticMs!==null&&Math.min(...ds)>Math.max(a.rail.onsetMs,a.rail.plasticMs));}));
 check('Во всех прогонах числа конечны, аварийного ограничения скорости узлов нет',r.seams.guards===0&&r.crashes.every(x=>x.allFinite&&x.guards===0));
 return T;
}
export async function probeCrash(config,path=base){const {createVehicle}=await import(pathToFileURL(join(resolve(path),'src/vehicle.js')));return kw(crash(createVehicle,config));}
export async function inspectShell(path=base){
 const dir=resolve(path),{createVehicle}=await import(pathToFileURL(join(dir,'src/vehicle.js'))),{createWorld}=await import(pathToFileURL(join(dir,'src/world.js')));
 const hashes={};for(const name of ['structure','running-gear','vehicle','world'])hashes[name]=createHash('sha256').update(await readFile(join(dir,'src',name+'.js'))).digest('hex');
 const r=kw({hashes,seams:seams(createVehicle,createWorld),crashes:configs.map(x=>crash(createVehicle,x))});r.checks=gate(r);return r;
}
const partLabels={frontBumper:'передний бампер',hood:'капот',fenderFL:'левое переднее крыло',fenderFR:'правое переднее крыло',doorFL:'левая передняя дверь',doorFR:'правая передняя дверь',lampFL:'левая фара',lampFR:'правая фара',lampRL:'левый задний фонарь',lampRR:'правый задний фонарь',mirrorL:'левое зеркало',mirrorR:'правое зеркало'};
const lab=n=>partLabels[n]||n;
const fmt=(x,k=1)=>Number.isFinite(x)?x.toLocaleString('ru-RU',{useGrouping:false,maximumFractionDigits:k,minimumFractionDigits:0}):'—';
function overlayChart(before,now){
 // No schematic vehicle damage or embellishment: these bars and polylines are built from the measurements.
 const bg='#10202a',fg='#eff4f1',low='#a9bbc1',grid='#35505c',bcol='#e5a56d',ncol='#65d9c2';
 const R=before.seams.stages.ripple,U=now.seams.stages.ripple,maxBar=Math.ceil(Math.max(R.door.p95MovementMm,U.door.p95MovementMm,R.bumper.p95MovementMm,U.bumper.p95MovementMm)/10)*10;
 const old=before.crashes.find(a=>a.name==='severe'),cur=now.crashes.find(a=>a.name==='severe'),ys=Math.ceil(Math.max(...[...old.paths,...cur.paths].map(p=>p[1]))/20)*20;
 let t='';const text=(x,y,v,color=fg,size=13,weight=450)=>`<text x="${x}" y="${y}" fill="${color}" font-size="${size}" font-weight="${weight}" font-family="system-ui, sans-serif">${v}</text>`;
 t+=text(26,35,'S4  /  Проверка панелей',fg,22,650)+text(27,58,'Физические измерения, не нормы серийного автомобиля',low,12);
 for(const [x,col,label] of [[636,bcol,'95565692'],[749,ncol,'Обновление']])t+=`<rect x="${x}" y="28" width="13" height="7" rx="3" fill="${col}"/>`+text(x+19,36,label,fg,12);
 t+=text(26,96,'Ход кромки на гребёнке',fg,17,600)+text(26,116,'95-й процентиль, мм',low,12);
 const bars=[[R.door.p95MovementMm,U.door.p95MovementMm,'Двери'],[R.bumper.p95MovementMm,U.bumper.p95MovementMm,'Бамперы']];
 bars.forEach(([bv,nv,label],i)=>{const yp=157+i*69;t+=text(27,yp-9,label,fg,13);[[bv,bcol],[nv,ncol]].forEach(([v,col],j)=>{const w=220*v/maxBar,y=yp+j*18;t+=`<rect x="28" y="${y}" width="${Math.max(.7,w)}" height="9" rx="3" fill="${col}"/>`+text(35+w,y+8,fmt(v,1),col,11);});});
 t+=text(370,96,'Лобовой удар: как сжимается передок',fg,17,600)+text(370,116,'Укорочение силовой секции, см; вход около 55 км/ч',low,12);
 const left=404,w=439,top=142,bottom=258;for(let i=0;i<4;i++){const y=bottom-i*(bottom-top)/3;t+=`<path d="M${left} ${y}h${w}" fill="none" stroke="${grid}" stroke-width="1"/>`+text(369,y+4,fmt(ys*i/3,0),low,11);}
 for(const [a,col] of [[old,bcol],[cur,ncol]]){const pts=[[0,0],...a.paths.filter(q=>q[0]<=300)].map(q=>`${(left+w*q[0]/300).toFixed(2)},${(bottom-(bottom-top)*q[1]/Math.max(1,ys)).toFixed(2)}`).join(' ');t+=`<polyline fill="none" stroke="${col}" stroke-width="3" points="${pts}"/>`;}
 for(const ms of [0,100,200,300])t+=text(left+w*ms/300-4,279,String(ms),low,11);t+=text(370,301,'Время после первого контакта, мс',low,12);
 return `<svg xmlns="http://www.w3.org/2000/svg" role="img" viewBox="0 0 890 322"><title>Сравнение игры до и после обновления</title><rect width="890" height="322" rx="12" fill="${bg}"/>${t}</svg>\n`;
}
function report(old,r,sourceLabel){
 const rows=[];const emit=(...s)=>rows.push(...s);
 emit('# Осталась ли деталь смятой?','','Сопоставление первой опубликованной версии [95565692](https://github.com/228xxx666-ai/test-dot/commit/95565692) и проверенного обновления. Один седан и одинаковые команды. Вращение или отлёт всей детали **не** засчитываются как изменение формы. Это инженерные проверки игры, не воспроизведение испытаний настоящей машины.','','![Сравнение двух версий по физическим измерениям](shell-comparison.svg)','','## Посадка на ходу','',
 'Для четырёх дверей и обоих бамперов выбраны неизменные наружные точки. Рядом с каждой точкой три узла несущего кузова задают местную систему координат. Измеряется, сколько миллиметров **кромка сдвинулась относительно своего участка кузова**, а не подвески или мира. В таблице — 95-й процентиль по одинаковому набору меток и шагов. Положение на стоянке сравнивается с проектной формой; в повороте и на гребёнке — с уже нагруженной стоянкой. Число не обозначает абсолютную ширину дверного зазора.','','| Режим | Двери: было → стало, мм | Бамперы: было → стало, мм |','|---|---:|---:|');
 const pairs=(a,b,key,what)=>fmt(a[what][key])+' → '+fmt(b[what][key]);
 for(const [kind,title,metric] of [['idle','Покой, отклонение от проектного положения','p95DesignMm'],['turn','Поворот, вход 30 км/ч, 40% руля','p95MovementMm'],['ripple','Реальная гребёнка полигона','p95MovementMm']]){
  const a=old.seams.stages[kind],b=r.seams.stages[kind];emit(`| ${title} | ${pairs(a,b,metric,'door')} | ${pairs(a,b,metric,'bumper')} |`);
 }
 const rip=r.seams.stages.ripple;emit('',`Гребёнка: индикатор высоты под ступицей достиг ${fmt(rip.terrainM*100)} см, скорость — ${fmt(rip.peakKmh)} км/ч. На этом проезде в новой версии разорвано связей: ${rip.broken}; пластически изменено: ${rip.yielded}.`,
 '','## Сжатие и разгрузка','',
 'На каждом заезде седан разгоняется мотором с нуля, а не получает начальную скорость. После достижения цели неподвижная испытательная грань ставится в 26 см от носа. У смещённого удара край закрывает только часть ширины, начальный угол — 0,22 рад. Через 450 мс после первого касания грань убирается. Позднее состояние — среднее на интервале 2,20–2,55 с после касания; дорога и гравитация продолжают действовать. Временное разрешение вблизи удара — примерно 1 мс. Это управляемый измерительный стенд, а не исчезающая стена в игре.','',
 '- **Силовой передок** — прямое расстояние между центрами двух поперечин каркаса (исходные сечения z = −2,015 и −0,68 м). Изменение на 10 см означает, что эти поперечины стали на 10 см ближе. Вращение или отлёт машины целиком показание не изменят.',
 '- **Капот** — хорда от середины передней кромки до середины задней. Она измеряется между точками самого металла, а не по высоте капота над асфальтом. Знак «минус» в графе укорочения означает удлинение.',
 '- **Бампер, RMS** — среднеквадратичное изменение попарных расстояний между одним и тем же набором наружных точек детали. Это показатель изменения собственной формы в сантиметрах, **не глубина одиночной вмятины**. Суммы изменений длин тысяч балок в этой таблице не используются.','',
 '| Версия / удар | Вход, км/ч | Передок: пик → после, см | Капот, хорда: пик → после, см | Бампер, RMS: пик → после, см |','|---|---:|---:|---:|---:|');
 const val=(a,b)=>fmt(a,1)+' → '+fmt(b,1);
 for(let i=0;i<r.crashes.length;i++)for(const [v,lab] of [[old,'Было'],[r,'Стало']]){const a=v.crashes[i],b=a.parts.frontBumper;emit(`| ${lab} / ${a.name==='offset'?'со смещением':'прямой'} | ${fmt(a.entryKmh)} | ${val(a.rail.peakShortCm,a.rail.afterShortCm)} | ${val(a.hood.peakChordShortCm,a.hood.afterChordShortCm)} | ${val(b.peakShapeRmsCm,b.afterShapeRmsCm)} |`);}
 emit('','Измерения под нагрузкой, после возврата и в разных направлениях — разные величины. В настоящих расследованиях остаточный профиль тоже измеряют по конкретным точкам, а не суммируют длины всех элементов ([пример обследования NHTSA, рис. 5](https://crashstats.nhtsa.dot.gov/Api/Public/Publication/813365#page=10)). Мы не используем этот отчёт как калибровку седана.','',
 '## В какой момент меняется форма, а в какой деталь отрывается?','',
 '«Начало изменения собственной формы» ниже отмечается, когда RMS расстояний панели впервые превысило 1 см; «пластика» — когда рабочая длина одной из её балок необратимо изменилась более чем на 1,2% либо ненагруженный изгиб собственной четырёхточечной складки изменился более чем на 3 мм. Отрыв фиксируется решателем креплений. Для уже отделённой детали показана **одна и та же пара точек до, в момент отрыва и после освобождения**. Пара выбирается по максимальному позднему изменению среди фиксированных контрольных точек.');
 const B=old.crashes[1].parts.frontBumper;emit('',`В первой версии при ${fmt(old.crashes[1].entryKmh)} км/ч бампер отделялся через ${fmt(B.detachMs)} мс; под нагрузкой RMS менялось до ${fmt(B.peakShapeRmsCm,2)} см, а после оставалось ${fmt(B.afterShapeRmsCm,2)} см. Сама несущая рама при этом уже имела остаточное смятие.`, '');
 let found=false;for(const a of r.crashes.filter(x=>x.name!=='moderate')){
  const list=Object.entries(a.parts).filter(([,p])=>p.detachMs!==null);if(!list.length){emit(`- При ${fmt(a.entryKmh)} км/ч ни одна из отслеживаемых крупных передних панелей не оторвалась.`);continue;}
  for(const [n,p] of list){const b=p.pair;emit(`- ${lab(n)}, ${fmt(a.entryKmh)} км/ч: начало изменения формы ${fmt(p.onsetMs)} мс; пластика ${fmt(p.plasticMs)} мс; отрыв ${fmt(p.detachMs)} мс. Расстояние между узлами ${b.ids.join(' и ')}: **${fmt(b.beforeCm,2)} → ${fmt(b.atDetachCm,2)} → ${fmt(b.afterCm,2)} см**. Размах последнего измерения за последние 0,35 с: ${fmt(b.afterOscillationCm,2)} см.`);
   if(releasedWithScar(p)){found=true;emit(`  Та же пара прошла 40% итогового изменения в том же направлении уже через ${fmt(b.firstAlignedMs)} мс. Её изменение продержалось не один шаг; поворот всего обломка этот результат объяснить не может.`);}
  }
 }
 if(!found)emit('В этих сценариях испытание не подтвердило отделение уже устойчиво деформированной крупной панели.');
 const m=r.crashes[0],h=m.parts.hood;emit('',`При умеренном ударе ${fmt(m.entryKmh)} км/ч капот ${h.detachMs===null?'остался на креплениях':'отделился'}. До удара его хорда была ${fmt(m.hood.beforeChordCm)} см. Позднее она короче на ${fmt(m.hood.afterChordShortCm)} см; ориентированный изгиб средней части относительно хорды изменился на ${fmt(m.hood.afterSignedFoldCm)} см.`,
 '','## Как повторить','',
 '```sh','node tests/shell-regression.mjs --report', 'node --test tests/shell-regression.test.mjs','```','',
 'Первый запуск пересчитывает физику этой версии и сравнивает со снимком старого измерения в `tests/fixtures/shell-95565692.json`. Для полного повторного измерения старой версии (`<исходник>` — каталог проекта, внутри которого лежит `src/vehicle.js`):','',
 '```sh','node tests/shell-regression.mjs --baseline <исходник-95565692> --report','node tests/shell-regression.mjs --root <исходник-95565692> --json','```','',
 `В опубликованном отчёте исходное измерение: ${sourceLabel}. При самостоятельной проверке старой версии ожидаются красные тесты. Старое ядро: \`${old.hashes.structure}\`; новое: \`${r.hashes.structure}\`.`,
 '','| Критерий прототипа | Было | Стало |','|---|:---:|:---:|',...r.checks.map((v,i)=>`| ${v.name} | ${old.checks[i]?.pass?'✓':'×'} | ${v.pass?'✓':'×'} |`),'',
 'Пределы в таблице — критерии устранения замечания к игре, а не обязательные значения для настоящих автомобилей. Число групп, которые отделятся при другом угле или на другой скорости, не фиксировано.');
 return rows.join('\n')+'\n';
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const a=process.argv.slice(2),get=k=>a.includes(k)?a[a.indexOf(k)+1]:null,cur=await inspectShell(get('--root')||base),old=get('--baseline')?await inspectShell(get('--baseline')):null;
 if(a.includes('--report')){
  const ref=old||JSON.parse(await readFile(join(base,'tests/fixtures/shell-95565692.json'),'utf8')).measurement;
  if(ref.hashes.structure!=='5e85822076db95437cf2bcfd6dc1a3bdab06b839904628b708a3305719cef8a7')throw Error('The comparison report requires the released 95565692 baseline');
  await writeFile(join(base,'docs/SHELL-TESTS.md'),report(ref,cur,old?'повторно исполнено тем же сценарием':'сохранённый воспроизводимый замер'));
  await writeFile(join(base,'docs/shell-comparison.svg'),overlayChart(ref,cur));
 }
 console.log(JSON.stringify({current:cur,baseline:old},null,a.includes('--json')?0:2));
 if(cur.checks.some(c=>!c.pass))process.exitCode=1;
}
