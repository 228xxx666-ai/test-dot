// Cost of the actual simulation, NOT video frame rate. Run on the same host,
// with a warm JS engine, no coverage, rendering, DevTools or per-step telemetry.
import {platform} from './r5-lab.mjs';
import {resolve} from 'node:path';import {writeFile} from 'node:fs/promises';import {performance} from 'node:perf_hooks';
const get=(k,d)=>process.argv.includes(k)?process.argv[process.argv.indexOf(k)+1]:d;
const E=await platform(resolve(get('--root','.'))),h=1/120;
function warmCase(kind,audit){
 const c=E.createVehicle({world:E.createWorld(),x:kind==='wall'?0:-34,z:kind==='wall'?.12:50,y:.002});
 for(let i=0;i<96;i++)c.step(h,{brake:.68});
 if(kind==='wall'){
  const speed=75/3.6;
  for(const n of c.sim.nodes){n.vz-=speed;}
  for(const w of c.gear.wheels){
   const om=(-speed*w.forward.z)/.30;w.omega+=om;
   for(const {n} of w.states){const dx=n.x-w.center.x,dy=n.y-w.center.y,dz=n.z-w.center.z;
    n.vx-=om*(w.right.y*dz-w.right.z*dy);n.vy-=om*(w.right.z*dx-w.right.x*dz);n.vz-=om*(w.right.x*dy-w.right.y*dx);}
  }
 }
 if(audit)c.physicsEnergyBaseline();return c;
}
function sample(kind,audit){
 const c=warmCase(kind,audit),times=[],a=process.cpuUsage(),s=performance.now(),u=kind==='wall'?{}:{throttle:.65,steer:.12};
 for(let i=0;i<240;i++){const start=performance.now();c.step(h,u);times.push(performance.now()-start);}
 const wall=performance.now()-s,cpu=process.cpuUsage(a);
 times.sort((a,b)=>a-b);return {cpuMsPerSimS:(cpu.user+cpu.system)/2000,wallMsPerSimS:wall/2,p50PhysicsTickMs:times[120],p95PhysicsTickMs:times[228],guard:c.sim.stats().guardHits};
}
for(const k of ['road','wall'])sample(k,false);const out={nodeVersion:process.version,measuredSecondsPerCase:2,warmup:'Separate road and impact runs, discarded',cases:{}};
const supported=!!warmCase('road',false).physicsEnergyBaseline;for(const audit of supported?[false,true]:[false])for(const kind of ['road','wall']){
 const samples=[];for(let i=0;i<3;i++)samples.push(sample(kind,audit));
 const med=k=>samples.map(r=>r[k]).sort((a,b)=>a-b)[1];out.cases[kind+(audit?'Audited':'')]={
  medianCpuMsPerSimS:med('cpuMsPerSimS'),medianWallMsPerSimS:med('wallMsPerSimS'),medianP95TickMs:med('p95PhysicsTickMs'),samples};
}
const dest=get('--out',null);if(dest)await writeFile(dest,JSON.stringify(out,null,2)+'\n');console.log(JSON.stringify(out.cases,null,1));
