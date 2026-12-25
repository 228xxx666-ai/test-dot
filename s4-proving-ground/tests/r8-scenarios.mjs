import {fileURLToPath,pathToFileURL} from 'node:url';import {resolve} from 'node:path';import {writeFile} from 'node:fs/promises';import * as THREE from 'three';
import {geometryGauge,geometryGaugeOrthogonal} from './r8-geometry.mjs';
function quietCase(a,b,opt={}){return {a,b,setup:125,duration:500,reverseAt:310,gas:1,...opt};}
export const cases={
 rear:quietCase({x:-32,z:20},{x:-32,z:14.25}),
 front:quietCase({x:-32,z:20},{x:-31.95,z:14.1,yaw:Math.PI}),
 offset:quietCase({x:-32,z:20},{x:-31.29,z:14.1,yaw:Math.PI+.20}),
 angle:quietCase({x:-32,z:20},{x:-32.35,z:13.6,yaw:Math.PI-.79}),
 side:quietCase({x:-32,z:20},{x:-32.20,z:14.5,yaw:Math.PI/2}),
 wallPush:quietCase({x:0,z:5.25},{x:0,z:-.10},{duration:600,reverseAt:340,gas:.9}),
 wallAngle:quietCase({x:.40,z:5.15},{x:-.25,z:.02,yaw:.22},{duration:600,reverseAt:340,gas:.95}),
 fast:quietCase({x:-32,z:20},{x:-31.66,z:11.2,yaw:Math.PI-.24},{duration:200,reverseAt:999,gas:0,velocity:[-12,9]}),
 control:quietCase({x:-32,z:20},{x:-35,z:14.1},{duration:280,reverseAt:999})
};
const dt=1/120;
export async function runCase(root,id,{samples=12,orthogonal=false}={}){
 const src=n=>pathToFileURL(resolve(root,'src/'+n+'.js')).href,[{createFleet},{createPedals},{createSedan}]=await Promise.all([import(src('fleet')),import(src('pedals')),import(src('sedan'))]);
 const s=cases[id];if(!s)throw Error('unknown scenario '+id);const f=createFleet(),a=f.spawn({drive:'awd',engine:'touring'},s.a),b=f.spawn({drive:'rwd',engine:'touring'},s.b);
 if(!a||!b)throw Error('blocked '+id+' '+f.reason);f.select(a.id);
 for(let i=0;i<s.setup;i++)f.step(dt,{});const cars=[a.car,b.car],models=cars.map(c=>createSedan(new THREE.Scene(),c));const pa=createPedals();
 const r={case:id,firstKmh:null,firstTick:null,lastTick:null,maxShell:0,patchShell:0,litresShell:0,minReturnImpulse:null,maxFrame:0,patchFrame:0,litresFrame:0,maxCageKmh:0,peakCrushCm:[0,0],maxDeepRays:0,atPeak:null,records:[]};
 if(s.velocity)cars.forEach((c,i)=>c.sim.setVelocity(0,0,s.velocity[i]));
 let impulses=0;for(let i=0;i<s.duration;i++){
  const c=cars[0],v=c.pose().velocity,km=Math.hypot(v.x,v.z)*3.6;
  const raw=i<s.reverseAt?{throttle:s.gas}:{brake:1};
  f.step(dt,pa.update(dt,raw,c.gear.forwardSpeed,c.gear.gear,km/3.6));
  const J=f.stats().impulses;if(J!==impulses){if(r.firstTick===null){r.firstTick=i;r.firstKmh=km;}r.lastTick=i;}impulses=J;
  if(i%samples===0||i===s.duration-1){
   const g=geometryGauge(cars,models),t=cars.map(c=>c.telemetry());
   if(orthogonal){const o=geometryGaugeOrthogonal(cars,models,true);g.orthogonal=o;for(const k of ['shell','frame','wheel'])for(const q of ['volumeL','diskDiameterM']){const field=k+'_'+q;r[field]=Math.max(r[field]||0,o[k][q]);}}const row={i,...g,crush:t.map(s=>s.frontCrushCm),v:t.map(s=>s.kmh),positions:cars.map(c=>{const p=c.pose();return [p.x,p.y,p.z];})};
   r.records.push(row);if(g.shell.patch>=r.patchShell)r.atPeak=i;
   r.maxShell=Math.max(r.maxShell,g.shell.max);r.patchShell=Math.max(r.patchShell,g.shell.patch);r.maxDeepRays=Math.max(r.maxDeepRays,g.shell.deepRays);
   r.litresShell=Math.max(r.litresShell,g.shell.overlapL);r.maxFrame=Math.max(r.maxFrame,g.frame.max);r.patchFrame=Math.max(r.patchFrame,g.frame.patch);r.litresFrame=Math.max(r.litresFrame,g.frame.overlapL);
   t.forEach((s,j)=>{r.peakCrushCm[j]=Math.max(r.peakCrushCm[j],s.frontCrushCm);r.maxCageKmh=Math.max(r.maxCageKmh,s.kmh);});
  }
 }
 for(const m of models)m.dispose();
 r.end={impulses,guard:cars.map(c=>c.sim.stats().guardHits),plastic:cars.map(c=>c.sim.stats().plasticMetres),gear:cars[0].gear.gear,initialMass:cars.map(c=>c.sim.nodes.reduce((v,n)=>v+n.mass,0)),lastShell:r.records.at(-1).shell.patch,lastFrame:r.records.at(-1).frame.patch,finalVel:cars.map(c=>c.pose().velocity)};return r;
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===resolve(process.argv[1])){
 const args=process.argv.slice(2),pick=(k,d)=>args.includes(k)?args[args.indexOf(k)+1]:d;
 const root=resolve(pick('--root',fileURLToPath(new URL('../',import.meta.url)))),out=pick('--out',null),report={};
 for(const id of pick('--cases',Object.keys(cases).join(',')).split(',')){
  const r=report[id]=await runCase(root,id,{samples:Number(pick('--stride','12')),orthogonal:args.includes('--orthogonal')});
  const {records,end,...summary}=r;console.log(JSON.stringify({...summary,end}));if(out)await writeFile(out,JSON.stringify(report,null,2)+'\n');
 }
}
