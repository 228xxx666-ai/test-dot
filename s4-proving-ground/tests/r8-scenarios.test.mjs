import {test} from 'node:test';import assert from 'node:assert/strict';import {fileURLToPath} from 'node:url';
import {cases,runCase} from './r8-scenarios.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
// Geometric criteria chosen independently after reproducing the user-visible bug in R7.
// These are upper tolerances of this coarse ray witness, not a claim of exact zero clipping.
// The stricter local-cell criterion is independent of the model's skinning.
for(const id of Object.keys(cases))test('R8 inter-car geometry / '+id,async()=>{
 const r=await runCase(root,id,{samples:12}),e=r.end,desc=label=>id+' '+label+' measured '+JSON.stringify({shell:r.patchShell,frame:r.patchFrame,vol:r.litresShell,lastShell:e.lastShell,lastFrame:e.lastFrame});
 assert.ok(e.initialMass.every(n=>Math.abs(n-1350)<1e-8),desc('two independent full masses'));
 assert.ok(e.guard.every(n=>n===0),desc('no guard'));
 assert.ok(r.records.every(q=>q.positions.flat().concat(q.v,q.crush).every(Number.isFinite)),desc('finite dynamics'));
 if(id==='control'){
  assert.equal(e.impulses,0);assert.equal(r.maxShell,0);assert.equal(r.maxFrame,0);assert.ok(e.plastic.every(n=>n===0));return;
 }
 assert.ok(e.impulses>0,desc('physical contact'));
 if(id==='fast'){
  assert.ok(r.peakCrushCm.every(n=>n>=5),desc('high-speed crush of both hulls'));
  assert.ok(e.plastic.every(n=>n>.1),desc('permanent physical deformation both hulls'));
  assert.ok(r.patchShell<=.30&&r.patchFrame<=.15&&r.litresShell<=120,desc('peak high-speed crossing'));
  assert.ok(e.lastShell<=.18&&e.lastFrame<=.10,desc('residual high-speed crossing at 1.67 s'));
  assert.ok(r.maxCageKmh<=55,desc('no implausible acceleration during opposing impact'));
 }else{
  assert.ok(r.firstKmh>=4&&r.firstKmh<=18,desc('ordinary low-speed pedal impact'));
  assert.ok(r.patchShell<=.30&&r.patchFrame<=.10&&r.litresShell<=80,desc('low-speed peak crossing'));
  assert.ok(e.lastShell<=.06&&e.lastFrame<=.03,desc('release clears prior crossing'));
  assert.equal(e.gear,-1,desc('actual reverse engaged'));
  assert.ok(r.maxCageKmh<=30,desc('no runaway acceleration'));
 }
});
