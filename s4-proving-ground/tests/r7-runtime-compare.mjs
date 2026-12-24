// Equal executed work is a precondition for comparing the CPU timing reports.
// Supply reports produced by the same r7-runtime.bench.mjs and options.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const [a,b]=await Promise.all(process.argv.slice(2,4).map(async p=>JSON.parse(await readFile(p,'utf8'))));
assert.ok(a&&b,'node tests/r7-runtime-compare.mjs BEFORE.json AFTER.json');
for(const k of ['schema','node','mesh','controlHz','materialHz'])assert.equal(a[k],b[k],k);
assert.deepEqual(a.results.map(c=>c.id),b.results.map(c=>c.id));
const phases=[],verified=[];
for(let i=0;i<a.results.length;i++){
 const before=a.results[i],after=b.results[i];assert.deepEqual(after.events,before.events,before.id+': actual contact/clear times');
 assert.deepEqual(after.cars,before.cars,before.id+': car kinematics, damage, self contacts, member/node digests');
 assert.deepEqual(Object.keys(after.phases),Object.keys(before.phases));
 assert.ok(after.cars.every(c=>c.guardHits===0),'numerical guard used in '+before.id);
 for(const [name,old] of Object.entries(before.phases)){
  const cur=after.phases[name];
  for(const k of ['controlTicks','modelFrames','meanAwake','peerImpulses'])assert.equal(old[k],cur[k],before.id+': '+name+': '+k);
  phases.push({scenario:before.id,phase:name,controlTicks:old.controlTicks,peerImpulses:old.peerImpulses,
   meanMainThreadCpuMsPerTick:[old.cpuMsPerSimS/a.controlHz,cur.cpuMsPerSimS/b.controlHz],
   medianCpuMeshUpdateWallMs:[old.modelCpuWallMs.median,cur.modelCpuWallMs.median]});
 }
 verified.push({scenario:before.id,carCount:before.cars.length,events:before.events,nodeAndBeamDigests:before.cars.map(c=>c.digest)});
}
console.log(JSON.stringify({scope:'Fixed work, no renderer/GPU FPS. Elapsed-time mesh numbers include OS scheduling.',verified,phases},null,2));
