// Display-only equivalence on one continuously simulated physical car. Candidate and R5
// skins receive the SAME interpolated points, permanent folds, glass and tear history.
// Each actual rendered index, position and normal in bodywork/tyres is compared.
import {resolve,dirname} from 'node:path';import {pathToFileURL,fileURLToPath} from 'node:url';
import {writeFile} from 'node:fs/promises';import * as T from 'three';
import {createVehicle} from '../src/vehicle.js';import {createPresentation} from '../src/presentation.js';
import {createPedals} from '../src/pedals.js';import {createSedan} from '../src/sedan.js';import {performance} from 'node:perf_hooks';
const base=process.argv[2],out=process.argv[3];if(!base)throw Error('node tests/r6-skin-ab.mjs <R5 root> [report.json]');
const {createSedan:before}=await import(pathToFileURL(resolve(base,'src/sedan.js')));
const v=createVehicle({x:0,z:30,y:.002,config:{drive:'rwd',engine:'touring',tyres:'road'}}),d=createPresentation(v),p=createPedals(),dt=1/120;
for(let i=0;i<70;i++)v.step(dt,{brake:.68});d.sync();
const models=[before(new T.Scene(),d.view),createSedan(new T.Scene(),d.view)],samples=[],times=[[],[]],km=[];
function geometry(model){return model.group.children.filter(o=>o.isMesh&&/^(live node skin|live pneumatic casing)/.test(o.name));}
function sample(t){
 const gs=models.map(geometry);let floats=0,indices=0,err=0,normErr=0,idxMismatch=0;
 for(let i=0;i<gs[0].length;i++){const a=gs[0][i],b=gs[1][i];if(a.name!==b.name)throw Error('Material order');
  for(const name of ['position','normal']){const A=a.geometry.attributes[name].array,B=b.geometry.attributes[name].array;if(A.length!==B.length)throw Error(name);
   for(let j=0;j<A.length;j++){const v=Math.abs(A[j]-B[j]);if(!Number.isFinite(v))throw Error('nonfinite');if(name==='normal')normErr=Math.max(normErr,v);else err=Math.max(err,v);}floats+=A.length;}
  const A=a.geometry.index.array,B=b.geometry.index.array;for(let j=0;j<A.length;j++){if(A[j]!==B[j])idxMismatch++;}indices+=A.length;
 }
 if(err>2e-6||normErr>2e-5||idxMismatch)throw Error('Skin diverged '+JSON.stringify({err,normErr,idxMismatch}));
 const q=v.telemetry();
 samples.push({simSeconds:t,callsPerModel:times[0].length,meshes:gs[0].length,comparedFloats:floats,comparedIndices:indices,positionMaxAbsM:err,normalMaxAbs:normErr,differentIndices:idxMismatch,broken:q.broken,plastified:q.plastified,frontCrushCm:q.frontCrushCm,peakKmh:Math.max(...km),
 updateMs:times.map(a=>{const s=a.filter(Number.isFinite).sort((a,b)=>a-b);return {median:s[Math.floor(s.length*.5)],p95:s[Math.floor(s.length*.95)]};})});
 for(const a of times)a.length=0;km.length=0;
}
const gaps=[11,17,24,32];let phase='forward',ts=-1,lastHit=-1,passes=0,damage=false;
for(let i=0;i<4800;i++){const t=i*dt,S=v.sim,h=S.lastImpact,pose=v.pose();
 if(phase==='forward'&&t>=6&&t-ts>1.5&&pose.z<4&&h.serial>lastHit&&S.time-h.time<.10){phase='reverse';passes++;lastHit=h.serial;ts=t;}
 else if(phase==='reverse'&&t-ts>2&&pose.z>=gaps[(passes-1)%gaps.length]){phase='forward';lastHit=h.serial;ts=t;}
 const r=t<2?{}:phase==='reverse'?{brake:.9}:{throttle:.85};d.beforeStep();v.step(dt,p.update(dt,r,v.gear.forwardSpeed,v.gear.gear,Math.hypot(pose.velocity.x,pose.velocity.z)));
 // 30 Hz display / 120 Hz physics ticks. Alternate model order to avoid systematic warm/cold order bias.
 if(i%4===3){d.sample(.5);const first=(i>>2)&1;for(const k of [first,1-first]){const a=performance.now();models[k].update(1/30);times[k].push(performance.now()-a);}km.push(v.gear.speedKmh);}
 if(i%600===599)sample((i+1)*dt);
}
if(passes<2||samples.at(-1).broken<=0)throw Error('Insufficient repeated-contact case '+passes);
const summary={passes,seconds:40,protocol:'Single RWD S4 from rest at 30 m, real pedal commands for withdrawal and renewed impacts. 4,800 fixed physics ticks, 1,200 interpolated model updates per skin, alternating order; compares every body/tire index, position, normal, at fixed 5 s intervals. Update time is Node CPU path wall time, NOT FPS.',node:process.version,samples};
if(out)await writeFile(out,JSON.stringify(summary,null,2));console.log(JSON.stringify(summary));models.forEach(m=>m.dispose());
