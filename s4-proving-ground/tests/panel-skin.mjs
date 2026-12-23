import {armPull} from './r5-structure-fixture.mjs';
/* Shape of the ACTUALLY RENDERED paint, not a damage meter or rigid pose.
   node tests/panel-skin.mjs [--snapshots /tmp/paint.json]; optional output is
   solver data for matched view renders, never used by the game. */
import * as T from 'three';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {writeFile} from 'node:fs/promises';
import {createVehicle} from '../src/vehicle.js';
import {createSedan} from '../src/sedan.js';
const dt=1/120,fast=1/960,names=['frontBumper','hood','doorFL','doorFR','fenderFL','fenderFR'];
const point=(p,i)=>[p[i*3],p[i*3+1],p[i*3+2]],d2=(p,q)=>(p[0]-q[0])**2+(p[1]-q[1])**2+(p[2]-q[2])**2;
function gauges(sedan){
 const g=sedan.group.children.find(m=>m.name==='live node skin / paint').geometry,p=g.attributes.position.array,labels=g.userData;
 const live=new Set(g.index.array),groups={};
 for(const name of names){const target=labels.partNames.indexOf(name),seen=new Set(),c=[];
  for(const i of live){if(labels.partIndex[i]!==target)continue;const v=point(p,i),key=v.map(val=>Math.round(val*150)).join();if(seen.has(key))continue;seen.add(key);c.push({i,v,min:Infinity});}
  // Deterministic maximum spacing: areas that contain dense decorative geometry do not dominate the reading.
  const points=[c[0]];for(let t=1;t<48;t++){let best=-1,dist=0;for(let j=0;j<c.length;j++){
   const v=c[j];v.min=Math.min(v.min,d2(v.v,points.at(-1).v));if(v.min>dist){best=j;dist=v.min;}}
   if(best<0||dist<.0004)break;points.push(c[best]);}
  const sample=()=>points.map(o=>point(p,o.i)),pairs=data=>{const r=[];for(let i=0;i<data.length;i++)for(let j=i+1;j<data.length;j++)r.push(Math.sqrt(d2(data[i],data[j])));return r;};
  const shape0=pairs(sample());
  groups[name]={size:points.length,before:shape0,read:()=>{const s=pairs(sample()),v=s.map((l,i)=>l-shape0[i]);
   return {rmsCm:100*Math.sqrt(v.reduce((a,b)=>a+b*b,0)/v.length),maxCm:100*Math.max(...v.map(Math.abs))};}};
 }
 return groups;
}
function speed(c){let vx=0,vz=0,m=0;for(const n of c.sim.nodes){vx+=n.mass*n.vx;vz+=n.mass*n.vz;m+=n.mass;}return Math.hypot(vx,vz)*3.6/m;}
function snapshot(c){const s=c.sim;return {nodes:s.nodes.map(n=>[n.x,n.y,n.z]),rest:s.nodes.map(n=>[n.rx,n.ry,n.rz]),mask:s.nodes.map(n=>n.part),
 beams:s.beams.map(b=>[b.rest,+b.broken]),folds:s.folds.map(f=>[f.plastic,+f.broken]),
 detached:Object.keys(s.parts).filter(k=>s.parts[k].detached),wheels:c.gear.wheels.map(w=>({angle:w.angle,right:w.right,up:w.up,forward:w.forward,detached:w.detached})).map(v=>structuredClone(v)),pose:s.pose()};}
export function paintTrial({target=30,offset=false,snapshots=false,pullAfter=false}={}){
 let enabled=false,face=0,edge=1e5,first=null,clock=0,entry=0,preSpeed=null;
 const world={height:()=>0,normal:()=>({x:0,y:1,z:0}),grip:()=>1,contact:(x,y,z,r)=>{
  if(!enabled||y-r>2.8||z-r>face||x-r>edge)return null;const dx=Math.max(0,x-edge),dz=Math.max(0,z-face),d=Math.hypot(dx,dz);if(d>=r)return null;
  if(first===null){first=clock;entry=preSpeed;}
  if(d>1e-8)return {nx:dx/d,ny:0,nz:dz/d,depth:r-d,type:'fixture'};
  return face-z<edge-x?{nx:0,ny:0,nz:1,depth:r+face-z,type:'fixture'}:{nx:1,ny:0,nz:0,depth:r+edge-x,type:'fixture'};
 }};
 const v=createVehicle({world,x:0,z:0,y:.002,yaw:offset?.22:0}),s=v.sim,sedan=createSedan(new T.Scene(),v);
 for(let i=0;i<226;i++)v.step(dt,{brake:.68});
 const healthy=snapshots?snapshot(v):null;let i=0;while(speed(v)<target&&i++<3800)v.step(dt,{throttle:1});
 if(i>=3800)throw Error('Insufficient run-up');sedan.update();const gg=gauges(sedan);
 face=Math.min(...s.nodes.map(n=>n.z-(n.radius??0)))-.26;
 if(offset){let x=0,m=0;for(const n of s.nodes){x+=n.mass*n.x;m+=n.mass;}edge=x/m+.06;}
 enabled=true;const pull=pullAfter?armPull(v):null;const peak={},attached={},releaseAtMs={},atRelease={},tail=Object.fromEntries(names.map(k=>[k,[]]));
 let peakShape=null,previouslyDetached=[],n=0;
 function capture(gmap){for(const k of names){const d=gg[k].read().rmsCm;gmap[k]=Math.max(gmap[k]||0,d);}}
 for(;n<3200;n++){
  clock=n*fast;const t=first===null?null:clock-first;if(t!==null&&t>=.45)enabled=false;if(pull&&t!==null&&t>=.50)pull.on=true;preSpeed=speed(v);v.step(fast,{});
  if(first===null)continue;const at=(n+1)*fast-first,detach=names.filter(name=>s.parts[name].detached&&!previouslyDetached.includes(name));
  if(at>2.55)break;
  if(n%32===0||detach.length||n%24===0&&at<.45){
   sedan.update();if(enabled)capture(peak);
   for(const k of names){const r=gg[k].read();if(!s.parts[k].detached)attached[k]=Math.max(attached[k]||0,r.rmsCm);
    if(at>=2.2)tail[k].push(r.rmsCm);if(detach.includes(k)){releaseAtMs[k]=at*1000;atRelease[k]=r.rmsCm;}}
   if(snapshots&&!peakShape&&at>.12)peakShape=snapshot(v);
  }
  previouslyDetached=previouslyDetached.concat(detach);
 }
 if(first===null||tail.hood.length<7)throw Error('Missing unloaded measurements');sedan.update();
 const rows={};for(const k of names){const t=tail[k],final=gg[k].read();rows[k]={points:gg[k].size,loadedPeakCm:peak[k],maxWhileAttachedCm:attached[k],detachAtMs:releaseAtMs[k]??null,atDetachCm:atRelease[k]??null,
  afterRmsCm:t.reduce((a,b)=>a+b,0)/t.length,afterRmsRangeCm:Math.max(...t)-Math.min(...t),maxSingleDistanceChangeCm:final.maxCm,detached:s.parts[k].detached};}
 const report={target,offset,pullAfter,pullPeakN:pull?.peakN??0,entryKmh:entry,parts:rows,guards:s.stats().guardHits};
 const pictures=snapshots?{healthy,peak:peakShape,released:snapshot(v)}:null;sedan.dispose();return {report,pictures};
}
if(resolve(process.argv[1]||'')===fileURLToPath(import.meta.url)){
 const args=process.argv.slice(2),sample=args.includes('--snapshots'),ix=args.indexOf('--snapshots'),data={};
 for(const options of [{target:30},{target:55},{target:62,offset:true}]){const r=paintTrial({...options,snapshots:sample});data[options.target]=r;console.log(JSON.stringify(r.report));}
 if(sample)await writeFile(args[ix+1],JSON.stringify(data));
}
