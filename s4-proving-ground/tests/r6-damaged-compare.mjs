// Compare reports from the same tests/r6-damaged-drive.bench.mjs against two checkouts.
import {readFile} from 'node:fs/promises';import assert from 'node:assert/strict';
const [before,after]=await Promise.all(process.argv.slice(2,4).map(async p=>JSON.parse(await readFile(p,'utf8'))));
assert.ok(before&&after,'node tests/r6-damaged-compare.mjs BEFORE.json AFTER.json');
for(const k of ['dt','structureHz','seconds','vehicleCount','resets','withPresentation'])assert.equal(after[k],before[k],k);
for(const k of ['driverReversals','impacts'])assert.deepEqual(after[k],before[k],k);
assert.equal(after.sections.length,before.sections.length);assert.equal(after.sections.at(-1).guard,0);
for(let i=0;i<after.sections.length;i++)for(const k of ['t','phase','nodeDigest','nodes','beams','selfGroups','selfTriangles','kmh','z','broken','yielded','detached','plasticM','crushCm','impactSerial','panes','glassEvents','checks','impulses','updates','guard','stepIndex'])
 assert.deepEqual(after.sections[i][k],before.sections[i][k],`window ${i} / ${k}`);
const metric=(a,key)=>a.reduce((s,r)=>s+r[key],0)/a.length;
const phases={};for(const [name,start,end] of [['clean',0,10],['impacts',10,35],['damagedEarly',35,60],['damagedLate',90,120],['all',0,120]]){
 const sl=r=>r.sections.filter(t=>t.t>start&&t.t<=end),a=sl(before),b=sl(after);if(!a.length)continue;
 const oldCPU=metric(a,'cpuMsPerSimS'),newCPU=metric(b,'cpuMsPerSimS');phases[name]={from:start,to:end,cpuMsPerSimS:[oldCPU,newCPU],cpuSpeedup:oldCPU/newCPU,
   meanWindowP95TickMs:[metric(a,'p95TickMs'),metric(b,'p95TickMs')],heapAfterGCMB:[a.at(-1).heapUsedMB,b.at(-1).heapUsedMB]};
}
const last=after.sections.at(-1);console.log(JSON.stringify({bitEqualNodeAndVelocityWindows:after.sections.length,
 impacts:after.impacts,broken:last.broken,detached:last.detached,panes:last.panes,guards:last.guard,stepIndex:last.stepIndex,
 broadphase:last.broadphase,phases},null,2));
