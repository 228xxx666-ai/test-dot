// Retained native/JS buffers after repeatedly colliding, separating and removing two renderable cars.
// Run with --expose-gc. Measured post-collection sizes are NOT peak memory or device FPS.
import {resolve} from 'node:path';import {pathToFileURL} from 'node:url';import {writeFile} from 'node:fs/promises';import assert from 'node:assert/strict';import * as T from 'three';
if(!global.gc)throw Error('Use node --expose-gc');
const path=resolve(process.argv[2]||'.'),load=async n=>import(pathToFileURL(resolve(path,'src',n+'.js')));
const {createFleet}=await load('fleet'),{createPresentation}=await load('presentation'),{createSedan}=await load('sedan');
const scene=new T.Scene(),fleet=createFleet({createEntry(e){e.d=createPresentation(e.car);e.m=createSedan(scene,e.d.view);},beforeStep:e=>e.d.beforeStep(),disposeEntry:e=>e.m.dispose()});
async function captured(){
 await new Promise(f=>setImmediate(f));global.gc();await new Promise(f=>setImmediate(f));global.gc();
 const {heapUsed,arrayBuffers,rss}=process.memoryUsage();return {heapUsed,arrayBuffers,rss,objectsInScene:scene.children.length};
}
const pairs=[],empty=[];async function cycle(){
 const A=fleet.spawn({drive:'awd'},{x:-32,z:20}),B=fleet.spawn({drive:'rwd'},{x:-32,z:12});
 const prev=fleet.stats().impulses;fleet.select(A.id);A.car.sim.setVelocity(0,0,-12);
 for(let i=0;i<130;i++){fleet.step(1/120,{throttle:.65});if(i%8===0)for(const e of fleet.entries){e.d.sample(.5);e.m.update(1/15);}}
 const impulses=fleet.stats().impulses-prev;assert.ok(impulses>500);
 pairs.push({...await captured(),impulses,physicsSkins:fleet.entries.filter(e=>!!e.skin).length,
  pairEnvelopesBytes:fleet.entries.reduce((n,e)=>n+(e.skin?.boxes?.byteLength||0)+(e.skin?.fat?.byteLength||0),0)});
 fleet.remove(B.id);fleet.remove(A.id);assert.equal(scene.children.length,0);assert.equal(fleet.entries.length,0);
}
for(let i=0;i<4;i++){await cycle();empty.push(await captured());}
const measured=empty.slice(1);const spread=(xs,k)=>Math.max(...xs.map(x=>x[k]))-Math.min(...xs.map(x=>x[k]));
assert.ok(spread(measured,'arrayBuffers')<=1024,'growing typed arrays survive repeated removals');
assert.ok(spread(measured,'heapUsed')<2e6,'per-car JS retention or excessive JIT noise');
const summary={method:'One scene/fleet; four fresh pairs struck hard enough to exercise point-face, edge and deformation. First cycle warms engine. Both meshes fully disposed and entries removed. Explicit GC outside all performance timing. RSS is not a leak assertion. Physics skin envelope count excludes masks; global arrayBuffers includes them.',node:process.version,pairs,empty,steadyArrayBufferRangeBytes:spread(measured,'arrayBuffers'),steadyJSHeapRangeBytes:spread(measured,'heapUsed')};
if(process.argv[3])await writeFile(process.argv[3],JSON.stringify(summary,null,2)+'\n');console.log(JSON.stringify({userspaceArrayBytes:empty.map(s=>s.arrayBuffers),heap:empty.map(s=>s.heapUsed),largestMeasuredLivePairArrayBytes:Math.max(...pairs.map(s=>s.arrayBuffers))}));
