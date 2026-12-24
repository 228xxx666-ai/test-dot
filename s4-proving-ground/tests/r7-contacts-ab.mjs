// Fixed-input A/B of the exact public fleet timestep, not estimates of WebGL FPS.
// Run: node tests/r7-contacts-ab.mjs /path/to/clean-R6-tree [ticks]
// No change of timestep/count/cadence. Measures the inter-car coordination interval
// outside the existing two integrators only after contact is established.
import assert from 'node:assert/strict';
import {resolve} from 'node:path';import {pathToFileURL} from 'node:url';
import {performance} from 'node:perf_hooks';
import {createFleet as current} from '../src/fleet.js';
if(!process.argv[2])throw Error('Supply the R6 source directory to compare.');
const {createFleet:reference}=await import(pathToFileURL(resolve(process.argv[2],'src/fleet.js')));
const frames=Number(process.argv[3]||530),fleets=[reference(),current()],series=fleets.map(()=>({tick:[],intercar:[]}));
for(const f of fleets){
 const a=f.spawn({drive:'awd'},{x:-32,z:20}),b=f.spawn({}, {x:-32,z:12});f.select(a.id);
 for(let i=0;i<285;i++)f.step(1/120,{});
 assert.ok(!a.sleeping&&b.sleeping);
 a.car.sim.setVelocity(0,0,-12);
}
const now=()=>performance.now();let work=[0,0],checked=0;
for(let o=0;o<2;o++)for(const e of fleets[o].entries){const run=e.car.integrate;
 e.car.integrate=(h,w)=>{const a=now();const r=run(h,w);work[o]+=now()-a;return r;};
}
function match(k){
 assert.deepEqual(fleets[1].stats(),fleets[0].stats(),'fleet counters, tick '+k);
 for(let e=0;e<2;e++){const lhs=fleets[1].entries[e],rhs=fleets[0].entries[e];
  assert.equal(lhs.sleeping,rhs.sleeping);
  assert.deepEqual(lhs.car.glass.summary(),rhs.car.glass.summary());
  assert.deepEqual(lhs.car.sim.lastImpact,rhs.car.sim.lastImpact);
  assert.deepEqual(lhs.car.contacts.stats(),rhs.car.contacts.stats());
  const A=lhs.car.sim,B=rhs.car.sim;
  for(let j=0;j<A.nodes.length;j++)for(const name of ['x','y','z','vx','vy','vz'])assert.equal(A.nodes[j][name],B.nodes[j][name],'point '+j+' '+name+' on tick '+k);
  for(let j=0;j<A.beams.length;j++){assert.equal(A.beams[j].broken,B.beams[j].broken);assert.equal(A.beams[j].rest,B.beams[j].rest);}
 }checked++;
}
for(let i=0;i<frames;i++){for(let q=0;q<2;q++){
 const o=(i+q)&1,f=fleets[o],start=now();work[o]=0;f.step(1/120,{throttle:.9});const d=now()-start;
 if(i>=72){series[o].tick.push(d);series[o].intercar.push(d-work[o]);}
 }
 if(i%30===0||i===frames-1)match(i);
}
const quant=(array,p)=>array.sort((a,b)=>a-b)[Math.floor(array.length*p)];
const measure=({tick,intercar})=>({n:tick.length,tickP50:quant(tick,.5),tickP95:quant(tick,.95),intercarP50:quant(intercar,.50),intercarP95:quant(intercar,.95)});
assert.ok(fleets[1].stats().impulses>1000&&fleets[1].entries.every(e=>e.car.sim.stats().yielded>0));
console.log(JSON.stringify({reference:measure(series[0]),candidate:measure(series[1]),checked,stats:fleets[1].stats(),damage:fleets[1].entries.map(e=>{const s=e.car.sim.stats();return {yielded:s.yielded,broken:s.broken,guards:s.guardHits};})},null,2));
