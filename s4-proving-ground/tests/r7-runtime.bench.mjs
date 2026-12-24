// Fixed-work CPU comparison using the sandbox's unmodified world, stock garage,
// pedal interface, 120-Hz fleet control, all 960-Hz material substeps, interpolation
// and (unless --no-mesh) actual body, suspension, tyre, glass and lamp geometry.
// Not a WebGL benchmark, not an FPS estimate: render submission/GPU are measured at the public entry.
// Replace --root to run THIS IDENTICAL INPUT against R6 vs candidate.
import assert from 'node:assert/strict';
import {resolve} from 'node:path';import {pathToFileURL} from 'node:url';import {writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';import {performance} from 'node:perf_hooks';
import * as T from 'three';
const arg=(k,def)=>process.argv.includes(k)?process.argv[process.argv.indexOf(k)+1]:def;
const root=resolve(arg('--root','.')),mesh=!process.argv.includes('--no-mesh'),subset=arg('--case','all');
const load=s=>import(pathToFileURL(resolve(root,'src/'+s+'.js')));
const [{createFleet},{createPedals},{createPresentation},{createSedan}]=await Promise.all(['fleet','pedals','presentation','sedan'].map(load));
const H=1/120,scene=new T.Scene(),cpu=()=>{const r=process.threadCpuUsage?process.threadCpuUsage():process.cpuUsage();return (r.user+r.system)/1000;};
const median=(xs,q)=>[...xs].sort((a,b)=>a-b)[Math.floor((xs.length-1)*q)]??0;
const summarize=xs=>({median:median(xs,.50),p95:median(xs,.95),p99:median(xs,.99),max:Math.max(0,...xs)});
function scenario(id){
 const f=createFleet({createEntry(e){e.display=createPresentation(e.car);if(mesh)e.model=createSedan(scene,e.display.view);},
   beforeStep:e=>e.display.beforeStep(),disposeEntry:e=>e.model?.dispose()});
 const ped=createPedals(),offset=id==='glance'?1.72:0,back={x:-32+offset,z:65,yaw:0};
 const a=f.spawn({},back),b=id==='solo'?null:f.spawn({},{x:id==='parallel'?-40:-32,z:id==='glance'?46:48,yaw:0},{activate:false});
 if(id==='parallel')f.select(b.id);
 let last=0,first=-1,twoAwake=false,lastContact=-1,split=-1;
 const phases={},events={};
 const n=id==='solo'?720:id==='parallel'?960:id==='bumper'?1720:1700;
 for(let i=0;i<n;i++){
   // In parallel lanes the non-driver is coasting on the actual velocity they
   // generated earlier; neither this nor the crash fixtures inject a speed, hit,
   // pose, sleep flag or artificial solver force. No reset in a run.
   if(id==='parallel'&&i===510){f.select(a.id);ped.reset();}
   let raw={};
   if(i>=300){
    if(id==='bumper')raw=i<960?{throttle:1}:{handbrake:1};
    else if(id==='glance')raw=first<0||i<first+40?{throttle:1}:{throttle:.9,steer:.6};
    else raw={throttle:.92};
   }
   const car=f.active.car,p=car.pose(),v=p.velocity,u=ped.update(H,raw,car.gear.forwardSpeed,car.gear.gear,Math.hypot(v.x,v.z));
   const c0=cpu(),t0=performance.now();f.step(H,u,true);const stepMs=performance.now()-t0,stepCpu=cpu()-c0;
   const ips=f.stats().impulses,inc=ips-last;last=ips;if(inc>0){if(first<0){first=i;events.firstContact=i*H;}lastContact=i;}
   if(b&&!a.sleeping&&!b.sleeping&&(i>=510||first>=0))twoAwake=true;
   const pp=b?.car.pose(),pa=a.car.pose(),gap=b?Math.hypot(pp.x-pa.x,pp.z-pa.z):0;
   if(first>=0&&lastContact<i-24&&gap>6&&split<0){split=i;events.clear=i*H;}
   const name=i<330?'warmup':id==='solo'?'oneDriving':id==='parallel'?(i<510?'parkedAndDriving':'twoMovingSeparate'):
     split>=0&&lastContact<i-24&&gap>6?'postImpactClear':first<0?'approachParked':i-first<60?'onset':inc>0?'sustainedContact':'betweenImpulses';
   const row=phases[name]??={ticks:[],model:[],cpu:0,impulses:0,awake:0};
   row.ticks.push(stepMs);row.cpu+=stepCpu;row.awake+=f.entries.reduce((n,e)=>n+!e.sleeping,0);row.impulses+=inc;
   // Exactly one display update per two controls, constant 60 draw callbacks per simulated second.
   // Do not accidentally charge gauge reads or perspective setup to the solver.
   if(i%2===1){
    const t=performance.now();for(const e of f.entries){if(!e.sleeping||!e.wasSleeping){
      if(e.sleeping)e.display.sync();else e.display.sample(.5);e.model?.update(2*H);}e.wasSleeping=e.sleeping;}
    row.model.push(performance.now()-t);
   }
 }
 const cars=f.entries.map(e=>{
   const hc=createHash('sha256');for(const n of e.car.sim.nodes)hc.update(Buffer.from(Float64Array.of(n.x,n.y,n.z,n.vx,n.vy,n.vz).buffer));
   for(const b of e.car.sim.beams)hc.update(Buffer.from(Float64Array.of(+b.broken,b.rest,b.damage).buffer));
   const ss=e.car.sim.stats(),cc=e.car.contacts.stats();
   return {id:e.id,steps:ss.step,clock:e.car.clock,nodes:ss.nodes,beams:ss.beams,broken:ss.broken,yielded:ss.yielded,detached:ss.detached,guardHits:ss.guardHits,
     pose:{...e.car.pose()},glass:e.car.glass.summary(),selfContacts:{checks:cc.checks,impulses:cc.impulses},digest:hc.digest('hex')};});
 for(const e of [...f.entries])f.remove(e.id);
 if(id==='solo'||id==='parallel')assert.equal(first,-1);
 if(id==='parallel')assert.ok(twoAwake,'second car has to be coasting, not parked');
 if(id==='bumper'||id==='glance')assert.ok(first>300&&twoAwake,'real collision must wake the target');
 if(id==='glance')assert.ok(split>first+24,'provide an actual post-separation sample, not a phase label');
 assert.ok(cars.every(c=>c.guardHits===0),'numerical guard intervened');
 return {id,events,cars,phases:Object.fromEntries(Object.entries(phases).filter(([k])=>k!=='warmup').map(([k,r])=>[k,{
   controlTicks:r.ticks.length,tickWallMs:summarize(r.ticks),cpuMsPerSimS:r.cpu/(r.ticks.length*H),modelCpuWallMs:summarize(r.model),modelFrames:r.model.length,
   meanAwake:r.awake/r.ticks.length,peerImpulses:r.impulses,impulsesPerSimS:r.impulses/(r.ticks.length*H)}]))};
}
const results=[];for(const id of ['solo','parallel','bumper','glance'])if(subset==='all'||subset===id){const r=scenario(id);results.push(r);console.log(JSON.stringify({id,events:r.events,phases:r.phases}));}
const result={schema:'s4-r7-runtime/v1',scope:'headless fixed-work solver, presentation and CPU mesh update ONLY, no browser/GPU FPS; no injected motion; OS scheduling and run order affect timings',node:process.version,mesh,controlHz:120,materialHz:960,results};
const dest=arg('--out',null);if(dest)await writeFile(dest,JSON.stringify(result,null,2)+'\n');
