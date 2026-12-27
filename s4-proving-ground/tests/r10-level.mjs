// Gravity on flat ground: seat/crush over time and weld/paint sag relative to
// the two suspension-tower sections. Never confuse pitching/sinking on the
// springs with a change of chassis shape. No artificial leveling force.
import {pathToFileURL,fileURLToPath} from 'node:url';import {resolve} from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url));
export async function level(dir=root,start={x:-32,z:86}){
 const load=k=>import(pathToFileURL(resolve(dir,'src/'+k+'.js')));
 const [{createVehicle},{createWorld}]=await Promise.all(['vehicle','world'].map(load));
 const world=createWorld(),c=createVehicle({world,...start}),s=c.sim,R=s.sections.rings;
 const ring=(row,rest=false)=>{const a=row.map(i=>s.nodes[i]);const k=rest?['rx','ry','rz']:['x','y','z'];return k.map(n=>a.reduce((t,p)=>t+p[n],0)/a.length);};
 const sub=(a,b)=>a.map((x,i)=>x-b[i]),dot=(a,b)=>a.reduce((t,x,i)=>t+x*b[i],0),cross=([a,b,c],[d,e,f])=>[b*f-c*e,c*d-a*f,a*e-b*d],unit=v=>v.map(x=>x/Math.hypot(...v));
 const original=R.map(r=>ring(r,true)),front=original[2],rear=original[8],ref=unit(sub(rear,front)),refUp=unit(cross(ref,[1,0,0]));
 const spans=new Map(Object.entries(s.parts).filter(([k,p])=>p.nodes.length>1&&!k.startsWith('tyre')).map(([name,p])=>[name,p.nodes.flatMap((id,k)=>p.nodes.slice(k+1).map(j=>{const a=s.nodes[id],b=s.nodes[j];return [a,b,Math.hypot(a.rx-b.rx,a.ry-b.ry,a.rz-b.rz)];}))]));
 function sample(){
  const ringNow=R.map(r=>ring(r)),f=ringNow[2],r=ringNow[8],along=unit(sub(r,f)),across=unit(sub(ring([R[5][1]]),ring([R[5][0]]))),up=unit(cross(along,across));
  const bow=ringNow.map((q,i)=>1000*(dot(sub(q,f),up)-dot(sub(original[i],front),refUp)));
  const partSpanMm=Object.fromEntries([...spans].map(([key,v])=>[key,v.reduce((max,[a,b,d])=>Math.max(max,Math.abs(Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)-d)),0)*1000]));
  const intrusion=c.telemetry();return {t:c.clock,z:c.pose().z,speedKmh:intrusion.kmh,bowMm:bow,partSpanMm,plast:intrusion.plastified,plastMm:Math.max(...s.beams.map(b=>Math.abs(b.rest-b.original)))*1000,broken:intrusion.broken,crushCm:intrusion.frontCrushCm,torn:intrusion.detached,guards:s.stats().guardHits,damage:intrusion.damage};
 }
 const res={};for(const [phase,ticks,command] of [['1s',120,{}],['5s',480,{}],['12s',840,{}],['fullGas',420,{throttle:1}],['coast',175,{}],['brake',90,{brake:.7}]]){
  for(let i=0;i<ticks;i++)c.step(1/120,command);res[phase]=sample();
 }
 return res;
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url)console.log(JSON.stringify(await level(process.argv[2]||root),null,2));
