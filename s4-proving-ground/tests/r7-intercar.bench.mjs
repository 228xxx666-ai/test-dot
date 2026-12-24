// Fixed-input benchmark of the production fleet entry. No renderer; tick throughput is NOT FPS.
// node tests/r7-intercar.bench.mjs --root . --out /tmp/physics.json [--profile] [--reps 3] [--warmup 1]
// Node >=24.10 on Linux for --profile and main-thread CPU time. Neither timing nor tests ship in the runtime.
import {readFile, mkdir, writeFile} from 'node:fs/promises';
import {dirname, resolve} from 'node:path'; import {pathToFileURL,fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto'; import os from 'node:os'; import {performance} from 'node:perf_hooks';
import {registerHooks} from 'node:module'; import assert from 'node:assert/strict';

const argv=process.argv.slice(2),arg=(k,d)=>argv.includes(k)?argv[argv.indexOf(k)+1]:d;
const root=resolve(arg('--root',fileURLToPath(new URL('../',import.meta.url)))),src=n=>pathToFileURL(resolve(root,'src/'+n+'.js')).href;
const profiling=argv.includes('--profile'),reps=+arg('--reps',profiling?1:3),warmup=+arg('--warmup',1);
const setup=285,dt=1/120;
const spec={
  // [x,z,yaw,initial vz]. Only initial speed is prescribed; never prescribe position/contact/forces afterwards.
  rear:{positions:[[-32,20,0,-12],[-32,12]],end:180,window:[40,140]},
  headon:{positions:[[-32,20,0,-10],[-32,11.8,Math.PI,10]],end:160,window:[28,128]},
  push:{positions:[[0,4.83,0,-.9],[0,-.05]],gas:.18,reverseAt:240,end:488,window:[60,240]},
  chain4:{positions:[[-32,24.8,0,-16],[-32,18],[-32,13.05],[-32,8.10]],end:175,window:[80,160]},
  healthy:{positions:[[-32,20,0,-12]],end:150,window:[40,140]},
  wall:{positions:[[0,5.2,0,-13]],end:170,window:[50,150]},
  // Both material systems working but no other car in their swept bounds.
  lanes2:{positions:[[-32,20,0,-12],[-40,20,0,-12]],end:150,window:[40,140]},
  // Deliberately stronger crush: log whether severely interlocked bodywork disentangles.
  // Kept distinct from the ordinary bumper push and never counted as a passing release test.
  hardPush:{positions:[[0,5.25,0,-5.5],[0,-.10]],gas:.85,reverseAt:260,end:600,window:[60,240]},
};
const ids=arg('--cases','rear,headon,push,chain4,healthy,wall,lanes2').split(',');
for(const id of ids)assert.ok(spec[id],id);assert.ok(reps>0&&Number.isInteger(reps));assert.ok(warmup>=0&&Number.isInteger(warmup));
const stages=['bounds','prep','pair','sim','self','gear'];
const stat=()=>({ms:Object.fromEntries(stages.map(x=>[x,0])),calls:Object.fromEntries(stages.map(x=>[x,0])),pairIds:new Set(),skinCar:new WeakMap()});
let meter=null;
const measure=(stage,fn,params,pair=false)=>{
  if(!meter)return fn(...params);
  if(pair){let a=meter.skinCar.get(params[0]?.car),b=meter.skinCar.get(params[1]?.car);if(a!==undefined&&b!==undefined)meter.pairIds.add([a,b].sort((a,b)=>a-b).join(':'));}
  const t=performance.now();try{return fn(...params);}finally{meter.ms[stage]+=performance.now()-t;meter.calls[stage]++;}
};
// A *separate* diagnostic pass wraps the existing exports imported by fleet.js. The timed run below
// leaves all production imports and object methods untouched. Counters do not inspect each candidate in a hot loop.
if(profiling){
  globalThis.__r7ContactStage=measure;
  const orig=src('fleet-contacts'),shim=[
    'import * as p from '+JSON.stringify(orig)+'; export * from '+JSON.stringify(orig)+';',
    ...[['trafficBounds','bounds'],['prepareTrafficSkin','prep'],['solveTrafficPair','pair']].map(([n,s])=>
        'export const '+n+'=(...a)=>globalThis.__r7ContactStage('+JSON.stringify(s)+',p.'+n+',a,'+(s==='pair')+');')
  ].join('\n');
  registerHooks({resolve(s,ctx,next){if(ctx.parentURL===src('fleet')&&/fleet-contacts\.js$/.test(s))return {url:'data:text/javascript,'+encodeURIComponent(shim),shortCircuit:true};return next(s,ctx);}});
}
const [{createFleet},{createPedals}]=await Promise.all([import(src('fleet')),import(src('pedals'))]);
const n3=x=>x==null?null:Math.round(x*1000)/1000;
const pct=(sorted,p)=>sorted[Math.max(0,Math.ceil(sorted.length*p)-1)];
const asc=(a,b)=>a-b;
function phaseRows(rows){
 if(!rows.length)return null;
 const n=rows.length,c=rows.map(r=>r.cpu),w=rows.map(r=>r.wall).sort(asc),sum=a=>a.reduce((x,v)=>x+v,0);
 const total=sum(c);c.sort(asc);
 const out={ticks:n,mainThreadCpuMeanMs:n3(total/n),mainThreadCpuP50Ms:n3(pct(c,.5)),mainThreadCpuP95Ms:n3(pct(c,.95)),
   elapsedMeanMs:n3(sum(w)/n),elapsedP50Ms:n3(pct(w,.5)),elapsedP95Ms:n3(pct(w,.95)),elapsedMaxMs:n3(w.at(-1)),
   peerImpulseTicks:rows.filter(r=>r.hit).length,peerImpulses:sum(rows.map(r=>r.j)),minAwake:Math.min(...rows.map(r=>r.awake)),maxAwake:Math.max(...rows.map(r=>r.awake))};
 if(profiling){
  const ms={},calls={},sumKey=(kind,s)=>sum(rows.map(r=>r[kind][s]));
  for(const s of stages){ms[s]=sumKey('ms',s)/n;calls[s]=n3(sumKey('calls',s)/n);}
  ms.structureAndWorld=ms.sim-ms.self-ms.gear;delete ms.sim;ms.other=out.elapsedMeanMs-sum(Object.values(ms));
  out.stageElapsedMsPerTick=Object.fromEntries(Object.entries(ms).map(([k,v])=>[k,n3(v)]));out.stageCallsPerTick=calls;
  out.maxDistinctSweptPairsInOneTick=Math.max(...rows.map(r=>r.pairs.length));out.distinctSweptPairIds=[...new Set(rows.flatMap(r=>r.pairs))].sort();
 }
 return out;
}
function stateHash(es){const h=createHash('sha256');for(const e of es){for(const n of e.car.sim.nodes){h.update(Buffer.from(new Float64Array([n.x,n.y,n.z,n.vx,n.vy,n.vz]).buffer));}for(const b of e.car.sim.beams)h.update(Buffer.from(new Float64Array([b.rest,+b.broken]).buffer));}return h.digest('hex');}
function zMomentum(c){return c.sim.nodes.reduce((p,n)=>p+n.mass*n.vz,0);}
function bodyData(e){
 const c=e.car,s=c.sim.stats(),q=c.pose();
 return {z:q.z,x:q.x,y:q.y,vz:q.velocity.z,pzNs:zMomentum(c),yielded:s.yielded,broken:s.broken,plasticM:s.plasticMetres,
    guards:s.guardHits,detached:s.detached.length,modelNodes:s.nodes,modelBeams:s.beams,seconds:c.clock,sleeping:e.sleeping,impactSerial:c.sim.lastImpact?.serial||0};
}
function registerVehicle(e){
 for(const [obj,key] of [[e.car.sim,'sim'],[e.car.contacts,'self'],[e.car.gear,'gear']]){const original=obj.step;obj.step=(...args)=>measure(key,original,args);}
}
const rawForward=a=>({throttle:a,brake:0}),back={brake:1,throttle:0},idle={};
async function run(id){
 const S=spec[id],fleet=createFleet(),es=S.positions.map(([x,z,yaw=0],i)=>fleet.spawn({engine:'touring',drive:i%2?'rwd':'awd',tyres:'road'},{x,z,yaw}));
 assert.ok(es.every(Boolean),'spawn '+id+': '+fleet.reason);fleet.select(es[0].id);
 const p=createPedals(),c=es[0].car;for(let i=0;i<setup;i++)fleet.step(dt,idle);
 const settled=es.map(bodyData);S.positions.forEach(([,,,v=0],i)=>{if(v)es[i].car.sim.setVelocity(0,0,v);});
 const initial=es.map(bodyData),minOrder=Array(es.length-1).fill(Infinity),minMaxPz=es.slice(1).map(e=>[zMomentum(e.car),zMomentum(e.car)]),unpark=es.map(()=>null);
 const rows=[],samples=[],m=profiling?stat():null;if(m){for(const e of es){registerVehicle(e);m.skinCar.set(e.car,e.id);}}
 const distNotes=[],first=Array(es.length).fill(null),onContact=Array(es.length).fill(null);
 let ticksContact=0,firstPeer=null,lastPeer=null,allFinite=true,runOfZeroAtEnd=0,j=fleet.stats().impulses,peakJ=0,maxNodeSpeed=0;
 for(let i=0;i<S.end;i++){
  const raw=S.reverseAt==null?idle:i<S.reverseAt?rawForward(S.gas):back;
  const v=c.pose().velocity,input=p.update(dt,raw,c.gear.forwardSpeed,c.gear.gear,Math.hypot(v.x,v.z));
  const before=profiling?{...m.ms}:null,ncalls=profiling?{...m.calls}:null;if(m)m.pairIds.clear();meter=m;
  // Capture solver only, excluding scenario observation, telemetry, hashes and assert costs.
  const cu=process.threadCpuUsage(),t=performance.now();fleet.step(dt,input);const wall=performance.now()-t,cuse=process.threadCpuUsage(cu);meter=null;
  const stats=fleet.stats(),dj=stats.impulses-j;j=stats.impulses;
  if(dj>0){ticksContact++;lastPeer=i;if(firstPeer===null)firstPeer=i;runOfZeroAtEnd=0;}else runOfZeroAtEnd++;
  peakJ=Math.max(peakJ,dj);const ps=es.map(e=>e.car.pose());
  for(let k=0;k<es.length;k++){
   if(!es[k].sleeping&&unpark[k]===null)unpark[k]=i;
   if(dj&&onContact[k]===null)onContact[k]=es[k].sleeping;
   if(k){minOrder[k-1]=Math.min(minOrder[k-1],ps[k-1].z-ps[k].z);
       const mns=zMomentum(es[k].car);minMaxPz[k-1][0]=Math.min(minMaxPz[k-1][0],mns);minMaxPz[k-1][1]=Math.max(minMaxPz[k-1][1],mns);}
   if(i%20===0||i+1===S.end){for(const n of es[k].car.sim.nodes){const v2=n.vx*n.vx+n.vy*n.vy+n.vz*n.vz;if(!Number.isFinite(n.x+n.y+n.z+v2))allFinite=false;maxNodeSpeed=Math.max(maxNodeSpeed,Math.sqrt(v2));}}
   if(first[k]===null&&es[k].car.sim.lastImpact?.serial>initial[k].impactSerial)first[k]=i;
  }
  const r={i,wall,cpu:(cuse.user+cuse.system)/1000,j:dj,hit:dj>0,awake:es.length-stats.sleeping};
  if(m){r.ms={};r.calls={};for(const s of stages){r.ms[s]=m.ms[s]-before[s];r.calls[s]=m.calls[s]-ncalls[s];}r.pairs=[...m.pairIds];}
  rows.push(r);
  if([0,S.window[0],S.window[1]-1,S.reverseAt-1,S.end-1].includes(i))samples.push({tick:i,z:ps.map(q=>n3(q.z)),asleep:es.map(e=>e.sleeping),peerImpulses:j,gear:c.gear.gear});
  if(S.reverseAt!==undefined&&i===S.reverseAt-1)distNotes.push(ps[0].z-ps[1].z);
 }
 const final=es.map(bodyData),zGaps=es.slice(1).map((_,k)=>final[k].z-final[k+1].z);
 const fixed=rows.slice(...S.window),metric={fixed:phaseRows(fixed),all:phaseRows(rows),actualImpulse:phaseRows(rows.filter(r=>r.hit)),
   approach:firstPeer!==null?phaseRows(rows.slice(0,firstPeer)):null};
 const gate={finite:allFinite,guards:final.every(d=>d.guards===0),materialPreserved:es.every(e=>e.car.sim.hz===960)&&
    final.every((d,i)=>d.modelNodes===initial[i].modelNodes&&d.modelBeams===initial[i].modelBeams),
    solidOrdering:!['rear','headon','chain4','push','hardPush'].includes(id)||Math.min(...minOrder)>1.65};
 if(id==='rear'||id==='headon'||id==='chain4'){
  gate.twoDamaged=final[0].plasticM>.05&&final[1].plasticM>.05;
  gate.receiverTookImpulse=fleet.stats().normalImpulseNs>2000&&Math.abs(minMaxPz[0][0]-initial[1].pzNs)>1200;
  if(id==='rear'||id==='chain4'){gate.parkedBefore=settled.slice(1).every(d=>d.sleeping);gate.stayedParkedWhileFar=unpark[1]>=5;
    gate.wokeOnApproach=unpark[1]!==null&&unpark[1]<=firstPeer;gate.pushedReceiver=final[1].z<initial[1].z-.5;}
  if(id==='chain4')gate.wholeChainResponded=final.every((d,i)=>!d.sleeping&&d.plasticM>.012&&(i===0||d.z<initial[i].z-.25));
 }
 if(id==='push'){gate.longLoadedContact=fixed.filter(r=>r.hit).length>=fixed.length*.85;gate.reverseSeparated=runOfZeroAtEnd>55&&zGaps[0]>5&&zGaps[0]>distNotes[0]+1;
   gate.actualReverseGear=c.gear.gear<0;gate.receiverChangedMomentum=initial[1].pzNs-minMaxPz[0][0]>100;}
 if(id==='healthy'||id==='lanes2')gate.undamagedNoPeers=final.every(e=>e.yielded===0&&e.broken===0)&&j===0;
 if(id==='wall')gate.realWallNotPeer=final[0].plasticM>.4&&final[0].impactSerial>0&&j===0;
 return {rows,metric,settled,initial,final,firstPeer,lastPeer,ticksContact,lastImpulseFreeRun:runOfZeroAtEnd,
    unparkTick:unpark,firstImpactTick:first,asleepAtFirstPeer:onContact,minOrderedCenterGapM:minOrder,finalOrderedCenterGapM:zGaps,
    maxNodeSpeedMps:maxNodeSpeed,receiverMinMaxPzNs:minMaxPz,peakPeerImpulsesInOneTick:peakJ,stats:fleet.stats(),samples,gate,hash:stateHash(es)};
}
const sourceHashes={};for(const n of ['fleet','fleet-contacts','vehicle','structure','part-contacts','running-gear','main'])sourceHashes[n]=createHash('sha256').update(await readFile(fileURLToPath(src(n)))).digest('hex');
const h=createHash('sha256').update(await readFile(fileURLToPath(import.meta.url))).digest('hex');
const report={schema:1,mode:profiling?'instrumented-stages':'unmodified-production-solver',date:new Date().toISOString(),
 host:{node:process.version,v8:process.versions.v8,cpu:os.cpus()[0]?.model,arch:os.arch(),platform:os.platform()},hashes:sourceHashes,benchmarkHash:h,
 config:{fixedHz:120,materialHz:960,settleTicks:setup,warmupRunsPerCase:warmup,measuredRunsPerCase:reps,windows:'zero-based inclusive first, exclusive end; fixed across builds',cases:Object.fromEntries(ids.map(id=>[id,spec[id]]))},cases:{}};
const out=arg('--out',null);if(out)await mkdir(dirname(resolve(out)),{recursive:true});
for(const id of ids){
 for(let i=0;i<warmup;i++)await run(id);
 const rs=[];for(let j=0;j<reps;j++){const v=await run(id);rs.push(v);
    console.log(JSON.stringify({id,rep:j+1,mode:report.mode,window:v.metric.fixed,gate:v.gate,hash:v.hash.slice(0,12)}));}
 const pooled={};for(const key of ['fixed','all','actualImpulse','approach']){
  const rows=rs.flatMap(r=>key==='fixed'?r.rows.slice(...spec[id].window):key==='all'?r.rows:key==='actualImpulse'?r.rows.filter(t=>t.hit):r.firstPeer===null?[]:r.rows.slice(0,r.firstPeer));
  pooled[key]=phaseRows(rows);
 }
 report.cases[id]={pooled,repeatHashesAgree:rs.every(r=>r.hash===rs[0].hash),runs:rs.map(({rows,...r})=>r)};
 if(out)await writeFile(out,JSON.stringify(report,null,2)+'\n');
}
if(!out)console.log(JSON.stringify(report,null,2));
const failed=ids.flatMap(id=>Object.entries(report.cases[id].runs[0].gate).filter(([_,pass])=>!pass).map(([gate])=>id+':'+gate));
if(failed.length){console.error('Physics acceptance gates: '+failed.join(', '));process.exitCode=1;}
