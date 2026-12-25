// Cost of the actual fixed fleet tick in the original + repaired physical material.
// Run on Linux/Node >=24.10: node tests/r8-cost.mjs --baseline /path/to/clean/R7 --candidate . --out /tmp/physics.json
// With --stages: SEPARATE diagnostic run, counting inclusive time in prep / solveTrafficPair.
// No timing hook is inserted in the unprofiled run. Never a raster FPS benchmark.
import {fork} from 'node:child_process';
import {registerHooks} from 'node:module';
import {readFile,readdir,mkdir,writeFile} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';import {pathToFileURL,fileURLToPath} from 'node:url';
import os from 'node:os';import {performance} from 'node:perf_hooks';import {createHash} from 'node:crypto';import assert from 'node:assert/strict';
const argv=process.argv.slice(2),has=k=>argv.includes(k),arg=(k,d)=>has(k)?argv[argv.indexOf(k)+1]:d;
const self=fileURLToPath(import.meta.url),cwdGame=fileURLToPath(new URL('../',import.meta.url));
const dt=1/120,settle=285,staging=has('--stages');
// [x, z, yaw, initial FORWARD speed m/s]; inputs held only by the active vehicle; no maintenance of velocities, contacts or sleeping state.
const cases={
 single:{cars:[[-32,20,0,12]],end:150,win:[40,140]},
 lanes:{cars:[[-32,20,0,12],[-40,20,0,12]],end:150,win:[40,140]},
 rear:{cars:[[-32,20,0,12],[-32,12]],end:180,win:[40,140]},
 headon:{cars:[[-32,20,0,10],[-32,11.8,Math.PI,10]],end:160,win:[28,128]},
 oblique:{cars:[[-35,20,-.41,12],[-32,12,1.08]],end:195,win:[48,148]},
 // Low-speed drive starts an actual two-body contact, with the receiver near a barrier. Keep pushing even when stopped.
 push:{cars:[[0,4.83,0,.9],[0,-.05]],gas:.60,reverseAt:310,end:440,win:[70,305]},
 // Includes faster impact then constant throttle; includes ticks when a better solver has already unloaded a panel.
 hardPush:{cars:[[0,5.25,0,5.5],[0,-.10]],gas:.85,reverseAt:260,end:420,win:[60,240]},
 chain4:{cars:[[-32,24.8,0,16],[-32,18],[-32,13.05],[-32,8.10]],end:175,win:[80,160]},
};
const sel=arg('--cases',Object.keys(cases).join(',')).split(',');for(const key of sel)assert.ok(cases[key],key);
const threadsCPU=()=>process.threadCpuUsage(),deltaCPU=(a,b)=>a.user+a.system-b.user-b.system;
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const rank=(a,p)=>a[Math.max(0,Math.ceil(p*a.length)-1)];
const round=x=>Math.round(x*1000)/1000;
const eps=x=>Math.abs(x)<1e-12?0:x;
async function rootInfo(root){
 const source=await readdir(resolve(root,'src'));const entries={};for(const f of source.filter(x=>x.endsWith('.js')).sort())entries[f]=sha(await readFile(resolve(root,'src',f)));
 return {name:JSON.parse(await readFile(resolve(root,'package.json'),'utf8')).version,physicsSha256:entries['fleet-contacts.js'],srcFingerprint:sha(JSON.stringify(entries)),r8Modules:Object.fromEntries(Object.entries(entries).filter(([f])=>f.startsWith('r8-')))};
}
async function worker(root){
 const src=name=>pathToFileURL(resolve(root,'src',name+'.js')).href;
 const meter={prepCpuUs:0,kernelCpuUs:0,prep:0,kernel:0};let active=false;
 if(staging){
  // Optional diagnostics in an isolated run; wrappers time the existing exported functions without altering material state.
  globalThis.__s4r8Stage=(kind,fn,args)=>{if(!active)return fn(...args);const before=threadsCPU();try{return fn(...args);}finally{meter[kind+'CpuUs']+=deltaCPU(threadsCPU(),before);meter[kind]++;}};
  const orig=src('fleet-contacts'),wrapped='import * as p from '+JSON.stringify(orig)+'; export * from '+JSON.stringify(orig)+';'+
   [['prepareTrafficSkin','prep'],['solveTrafficPair','kernel']].map(([n,k])=>'export const '+n+'=(...a)=>globalThis.__s4r8Stage("'+k+'",p.'+n+',a);').join('');
  registerHooks({resolve(s,ctx,next){if(ctx.parentURL===src('fleet')&&/fleet-contacts\.js$/.test(s))return {url:'data:text/javascript,'+encodeURIComponent(wrapped),shortCircuit:true};return next(s,ctx);}});
 }
 const [{createFleet},{createPedals}]=await Promise.all([import(src('fleet')),import(src('pedals'))]);const info=await rootInfo(root);process.send({ready:info});
 function one(key){
  const c=cases[key],f=createFleet(),es=c.cars.map(([x,z,yaw=0],i)=>f.spawn({drive:i%2?'rwd':'awd',engine:'touring',tyres:'road'},{x,z,yaw}));assert.ok(es.every(Boolean),'spawn '+key+' '+f.reason);
  f.select(es[0].id);for(let t=0;t<settle;t++)f.step(dt,{});
  c.cars.forEach(([x,z,yaw=0,s=0],i)=>{if(s)es[i].car.sim.setVelocity(eps(-Math.sin(yaw)*s),0,eps(-Math.cos(yaw)*s));});
  let beforeJ=f.stats().impulses;const pad=createPedals(),rows=[],indices=[],car=es[0].car;
  for(let t=0;t<c.end;t++){
   const pv=car.pose().velocity,raw=c.gas===undefined?{}:t<c.reverseAt?{throttle:c.gas}:{brake:1},input=pad.update(dt,raw,car.gear.forwardSpeed,car.gear.gear,Math.hypot(pv.x,pv.z));
   meter.prepCpuUs=meter.kernelCpuUs=meter.prep=meter.kernel=0;
   active=true;const u=threadsCPU(),s=performance.now();f.step(dt,input);const wall=performance.now()-s,cpu=deltaCPU(threadsCPU(),u)/1000;active=false;
   const stat=f.stats(),j=stat.impulses-beforeJ;beforeJ=stat.impulses;if(j>0)indices.push(t);
   rows.push([cpu,wall,j,es.length-stat.sleeping,meter.prepCpuUs/1000,meter.kernelCpuUs/1000,meter.prep,meter.kernel]);
  }
  const h=createHash('sha256'),state=[];for(const e of es){
   const b=e.car.sim.stats(),q=e.car.pose();
   state.push({x:round(q.x),z:round(q.z),broken:b.broken,yielded:b.yielded,plasticM:round(b.plasticMetres),guards:b.guardHits});
   for(const n of e.car.sim.nodes){assert.ok(Number.isFinite(n.x+n.y+n.z+n.vx+n.vy+n.vz));h.update(Buffer.from(new Float64Array([n.x,n.y,n.z,n.vx,n.vy,n.vz]).buffer));}
   for(const b of e.car.sim.beams)h.update(Buffer.from(new Float64Array([b.rest,+b.broken]).buffer));
  }
  return {rows,hash:h.digest('hex'),state,first:indices[0]??null,last:indices.at(-1)??null,fleet:f.stats()};
 }
 process.on('message',({key})=>{try{process.send(one(key));}catch(e){process.send({error:e.stack});}});return;
}
if(has('--worker'))await worker(resolve(arg('--worker')));
else{
 const roots={baseline:resolve(arg('--baseline',cwdGame))};
 if(!has('--baseline-only'))roots.candidate=resolve(arg('--candidate',cwdGame));
 const workers={},rootsInfo={},runs={},scratch=[];const rounds=Number(arg('--rounds',3)),warmup=Number(arg('--warmup',1)),out=arg('--out',null),rawOut=arg('--raw',null);
 assert.ok(rounds>0&&Number.isInteger(rounds));assert.ok(warmup>=0&&Number.isInteger(warmup));
 const request=(w,msg=null)=>new Promise((yes,no)=>{const done=reply=>{w.removeListener('exit',died);reply?.error?no(Error(reply.error)):yes(reply);},died=(code,signal)=>{w.removeListener('message',done);no(Error('benchmark worker exited '+code+' '+signal));};w.once('message',done);w.once('exit',died);if(msg)w.send(msg);});
 const stageOf=(t,r,c,phase)=>phase==='fixed'?t>=c.win[0]&&t<c.win[1]:phase==='approach'?r.first!==null&&t<r.first:phase==='liveImpulse'?r.rows[t][2]>0:t>=r.first&&t<=r.last&&r.first!==null;
 function aggregate(vs,c){
  const full={},repeatMeans=vs.map(r=>round(r.rows.slice(...c.win).reduce((a,v)=>a+v[0],0)/(c.win[1]-c.win[0])));
  for(const phase of ['fixed','approach','contactSpan','liveImpulse']){
   const rs=vs.flatMap(r=>r.rows.filter((row,t)=>stageOf(t,r,c,phase)));if(!rs.length){full[phase]=null;continue;}
   const sum=k=>rs.reduce((x,r)=>x+r[k],0),quant=(k,p)=>rank(rs.map(r=>r[k]).sort((a,b)=>a-b),p);
   full[phase]={ticks:rs.length,cpuMeanMs:round(sum(0)/rs.length),cpuP50Ms:round(quant(0,.5)),cpuP95Ms:round(quant(0,.95)),wallP95Ms:round(quant(1,.95)),
      hitTicks:rs.filter(v=>v[2]>0).length,impulses:sum(2),awakeMean:round(sum(3)/rs.length)};
   if(staging)Object.assign(full[phase],{prepCpuMeanMs:round(sum(4)/rs.length),kernelCpuMeanMs:round(sum(5)/rs.length),prepCallsPerTick:round(sum(6)/rs.length),kernelCallsPerTick:round(sum(7)/rs.length)});
  }
  return {phases:full,fixedCpuMeansByRepeatMs:repeatMeans,deterministic:vs.every(r=>r.hash===vs[0].hash),firstHitTick:vs[0].first,lastHitTick:vs[0].last,stateHash:vs[0].hash,finalCars:vs[0].state,impulses:vs[0].fleet.impulses};
 }
 async function save(p,x){if(!p)return;await mkdir(dirname(resolve(p)),{recursive:true});await writeFile(p,JSON.stringify(x,null,2)+'\n');}
 try{
  for(const [k,root] of Object.entries(roots)){const w=fork(self,['--worker',root,...(staging?['--stages']:[])],{stdio:['ignore','inherit','inherit','ipc']});scratch.push(w);workers[k]=w;rootsInfo[k]=(await request(w)).ready;}
  const labels=Object.keys(roots),meta={protocol:'s4-r8-fleet-120hz-v1',date:new Date().toISOString(),mode:staging?'separate-instrumented-stages':'unmodified-main-thread',node:process.version,v8:process.versions.v8,cpu:os.cpus()[0].model,benchSha256:sha(await readFile(self)),roots:rootsInfo,hostAffinity:await readFile('/proc/self/status','utf8').then(s=>s.match(/^Cpus_allowed_list:\s*(.+)$/m)?.[1]).catch(()=>null),rounds,warmup,settle,dt,order:'Measured paired in alternating order by round and case; independent long-lived Node processes, same OS CPU affinity, one call outstanding at a time.'};
  for(const [i,key] of sel.entries()){
   const c=cases[key],rs=Object.fromEntries(labels.map(k=>[k,[]]));for(let j=-warmup;j<rounds;j++){
    const order=(i+j+warmup)%2?[...labels].reverse():labels;for(const k of order){const trial=await request(workers[k],{key});if(j>=0)rs[k].push(trial);}
   }
   runs[key]={scenario:c};for(const k of labels){runs[key][k]=aggregate(rs[k],c);assert.ok(runs[key][k].deterministic,'nondeterministic '+key+' '+k);
    assert.ok(/^single|lanes$/.test(key)?rs[k][0].first===null:rs[k][0].first!==null,'contact did not match case '+key+' '+k);
   }
   if(rawOut)await save(resolve(rawOut,key+'.json'),rs);
   await save(out,{...meta,cases:runs});console.log(key,Object.fromEntries(labels.map(k=>[k,runs[key][k].phases.fixed.cpuMeanMs])), 'fixed CPU ms; hits',Object.fromEntries(labels.map(k=>[k,runs[key][k].firstHitTick])));
  }
  for(const k of labels){assert.deepEqual(await rootInfo(roots[k]),rootsInfo[k],'source changed on disk during run: '+k);}
  if(!out)console.log(JSON.stringify({...meta,cases:runs},null,2));
 }finally{for(const w of scratch)w.kill();}
}
