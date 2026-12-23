// Whole, uninterrupted driving session: one real vehicle, standard pedals, track,
// contact skins, glass, all 960 Hz substeps. No repositioning or artificial hits.
// Usage: node [--expose-gc] tests/r6-damaged-drive.bench.mjs [--root DIR] [--out JSON]
// --seconds N for quick iteration; default 120 simulated seconds. --fleet uses the sandbox drive entry.
// --solver-only isolates the core. No WebGL here: none of these numbers is screen FPS.
import {resolve} from 'node:path'; import {pathToFileURL} from 'node:url';
import {writeFile} from 'node:fs/promises';import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
const arg=(key,def)=>process.argv.includes(key)?process.argv[process.argv.indexOf(key)+1]:def;
const root=resolve(arg('--root','.')),N=Number(arg('--seconds',120))*120;
const load=s=>import(pathToFileURL(resolve(root,'src/'+s+'.js')));
const [{createVehicle},{createWorld},{createPedals}]=await Promise.all([load('vehicle'),load('world'),load('pedals')]);
const dt=1/120,at={x:0,z:30,y:.002},config={drive:'rwd',engine:'touring',tyres:'road'},world=createWorld(),p=createPedals();
let display=null;const fleetMode=process.argv.includes('--fleet');
const fleet=fleetMode?(await load('fleet')).createFleet({world,beforeStep:()=>display?.beforeStep()}):null;
const car=fleet?fleet.spawn(config,at).car:createVehicle({world,...at,config});
for(let i=0;i<70;i++)car.step(dt,{brake:.68},true);p.reset();
const withDisplay=!process.argv.includes('--solver-only');display=withDisplay?(await load('presentation')).createPresentation(car):null;
const sections=[],driverReversals=[],impacts=[],gaps=[11,17,24,32,38,26,18],phys=car.sim;
let lastEpisode=-10,lastSerial=0;
let phase='drive',start=-1,lastHit=-1,previousChecks=0,previousImpulses=0,previousUpdates=0,wall=0,cpu={},times=[];
function sampleState(){
 const t=car.telemetry(),s=phys.stats(),c=car.contacts.stats(),g=car.glass.summary();
 const hash=createHash('sha256');for(const n of phys.nodes){hash.update(Buffer.from(new Float64Array([n.x,n.y,n.z,n.vx,n.vy,n.vz]).buffer));}
 const rates={checks:c.checks-previousChecks,impulses:c.impulses-previousImpulses,updates:c.updates-previousUpdates};
 previousChecks=c.checks;previousImpulses=c.impulses;previousUpdates=c.updates;
 return {kmh:t.kmh,z:t.z,yielded:s.yielded,broken:s.broken,detached:s.detached.length,plasticM:s.plasticMetres,crushCm:t.frontCrushCm,
   impactSerial:phys.lastImpact.serial,panes:g.stages,glassEvents:car.glass.events.length,
   nodes:s.nodes,beams:s.beams,selfGroups:c.groups,selfTriangles:c.triangles,...rates,guard:s.guardHits,stepIndex:phys.stepIndex,broadphase:car.contacts.broadphaseStats?.(),nodeDigest:hash.digest('hex')};
}
let startWall=performance.now();for(let i=0;i<N;i++){
 const sec=i*dt,pose=car.pose(),stat=phys.lastImpact,age=sec-start;
 if(stat.serial!==lastSerial){
  lastSerial=stat.serial;
  if(sec-lastEpisode>1.5)impacts.push({t:sec,x:pose.x,z:pose.z,kmh:car.gear.speedKmh,hitSpeedKmh:stat.speed*3.6,serial:stat.serial,part:stat.part});
  lastEpisode=sec;
 }
 if(phase==='drive'&&sec>=8&&age>1.5&&pose.z<4&&stat.serial>lastHit&&phys.time-stat.time<.10){
   driverReversals.push({t:sec,x:pose.x,z:pose.z,kmh:car.gear.speedKmh,hitSpeedKmh:stat.speed*3.6,serial:stat.serial,part:stat.part});
   phase='reverse';start=sec;lastHit=stat.serial;
 }else if(phase==='reverse'&&age>2&&pose.z>=gaps[(driverReversals.length-1)%gaps.length]){phase='drive';start=sec;lastHit=stat.serial;}
 // Grip/engine/suspension and the service brake determine whether the driver can back away.
 const raw=sec<6?{brake:0,throttle:0}:phase==='reverse'?{brake:.90,throttle:0}:{brake:0,throttle:.85};
 const input=p.update(dt,raw,car.gear.forwardSpeed,car.gear.gear,Math.hypot(pose.velocity.x,pose.velocity.z));
 if(i%600===0){times=[];wall=performance.now();cpu=process.cpuUsage();}
 const a=performance.now();if(fleet)fleet.step(dt,input,true);else{display?.beforeStep();car.step(dt,input);}if((i&1)===1)display?.sample(.5);times.push(performance.now()-a);
 if(i%600===599||i===N-1){const w=performance.now()-wall,u=process.cpuUsage(cpu),d=times.length*dt,n=times.length;times.sort((a,b)=>a-b);
   global.gc?.();const state=sampleState(),row={t:(i+1)*dt,phase,cpuMsPerSimS:(u.user+u.system)/(1000*d),wallMsPerSimS:w/d,
     p50TickMs:times[Math.floor(.50*n)],p95TickMs:times[Math.floor(.95*n)],heapUsedMB:process.memoryUsage().heapUsed/2**20,...state};
   sections.push(row);console.log(JSON.stringify({t:row.t,phase,z:+row.z.toFixed(2),kmh:+row.kmh.toFixed(1),cpu:+row.cpuMsPerSimS.toFixed(1),p95:+row.p95TickMs.toFixed(2),checked:row.checks,hits:impacts.length,broken:row.broken,guard:row.guard}));}
}
const report={fleetMode,withPresentation:withDisplay,node:process.version,seconds:N*dt,vehicleCount:1,resets:0,dt,structureHz:phys.hz,seededVelocity:false,secondsWall:(performance.now()-startWall)/1000,garbageCollected:typeof global.gc==='function',driverReversals,impacts,sections};
const out=arg('--out',null);if(out)await writeFile(out,JSON.stringify(report,null,2)+'\n');
if(N>=120*120&&(impacts.length<3||sections.at(-1).broken<=0||sections.at(-1).guard!==0))throw Error('Insufficient repeated driving damage or a solver guard intervened');
