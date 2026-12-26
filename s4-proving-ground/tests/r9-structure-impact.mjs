// A prescribed wall impact is a lab fixture, not an ordinary played run.
// This probe adds transverse cabin widths and the state of the material torque
// paths to the older independent longitudinal marker reader, without using
// either damage percentages or the API angles for measurement.
import {shoot} from './r5-structure-bench.mjs';import {resolve} from 'node:path';import {fileURLToPath,pathToFileURL} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const span=(l,r)=>Math.hypot(l.x-r.x,l.y-r.y,l.z-r.z),rest=(l,r)=>Math.hypot(l.rx-r.rx,l.ry-r.ry,l.rz-r.rz);
export async function inspectImpact(from,speed,mode){
 let maxBWidth=0,brokenBars=0,yieldedBars=0,cut={},last=0;
 const r=await shoot(from,speed,mode,120,(c,t)=>{
  const s=c.sim,N=s.nodes,R=s.sections.rings[6],w=[N[R[2]],N[R[3]]];
  last=(rest(...w)-span(...w))*1000;maxBWidth=Math.max(maxBWidth,last);
  const b=s.bodyTorsion?.bars||[];
  if(b.length){brokenBars=b.filter(q=>q.broken).length;yieldedBars=b.filter(q=>Math.abs(q.plastic)>1e-4).length;cut={};for(const q of b)if(q.broken)cut[q.breakReason]=(cut[q.breakReason]||0)+1;}
 });
 return{kmh:speed,mode,noseShrinkMm:r.shrinkMm.nose,cellLengthShrinkMm:r.shrinkMm.cell,roofLengthShrinkMm:r.shrinkMm.roof,finalBWidthShrinkMm:+last.toFixed(1),peakBWidthShrinkMm:+maxBWidth.toFixed(1),plasticallyChangedFrameBeams:r.plasticStructural,brokenFrameBeams:r.brokenStructural,yieldedFloorCouples:yieldedBars,brokenFloorCouples:brokenBars,coupleBreaks:cut,guards:r.guard};
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const arg=process.argv.slice(3),spec=arg.length?arg:['30','55','75','105','130','60:offset','42:left'];const result=[];
 for(const row of spec){const[v,m='front']=row.split(':');result.push(await inspectImpact(resolve(process.argv[2]||root),+v,m));}
 console.log(JSON.stringify(result,null,2));
}
