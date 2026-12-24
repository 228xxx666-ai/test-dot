// Fixed physics stream, both complete visible cars. Compare the old and new live renderers
// on that stream, not two different crashes. Timing here measures JavaScript, NOT screen FPS.
import assert from 'node:assert/strict';import {resolve} from 'node:path';import {pathToFileURL} from 'node:url';import {writeFile} from 'node:fs/promises';import * as T from 'three';
import {createFleet} from '../src/fleet.js';import {createPresentation} from '../src/presentation.js';
const source=process.argv[2];if(!source)throw Error('node tests/r7-model.bench.mjs <R6 project> [output.json] [optional candidate project]');
const previous=(await import(pathToFileURL(resolve(source,'src/sedan.js')))).createSedan;
const candidate=process.argv[4]?(await import(pathToFileURL(resolve(process.argv[4],'src/sedan.js')))).createSedan:(await import('../src/sedan.js')).createSedan;
const f=createFleet({createEntry(e){e.d=createPresentation(e.car);},beforeStep:e=>e.d.beforeStep()});
const a=f.spawn({drive:'awd',engine:'sport'},{x:-32,z:20}),b=f.spawn({drive:'rwd'},{x:-32,z:12});
f.select(a.id);for(let t=0;t<310;t++)f.step(1/120,{});assert.ok(b.sleeping);
for(const e of f.entries){e.d.sync();e.models=[previous,candidate].map(make=>make(new T.Scene(),e.d.view));e.car.lights.setMode('low');}
const raw=[],checks=[];const stat=a=>{let s=a.toSorted((x,y)=>x-y);return {medianMs:s[s.length>>1],p95Ms:s[Math.min(s.length-1,Math.floor(s.length*.95))]};};
const measures={};
function entry(t,scenario){const times=[];let order=(raw.length%2)?[1,0]:[0,1];for(const k of order){const ts=performance.now();for(const e of f.entries)e.models[k].update(1/60);times[k]=performance.now()-ts;}raw.push({t,scenario,times});}
function verify(label){
 let nCar=0,nFloat=0,nIndex=0,meshes=0,transforms=0,degenerate=0;for(const e of f.entries){nCar++;const [a,b]=e.models;
  function geometry(m){const arr=[];m.group.updateMatrixWorld(true);m.group.traverse(o=>arr.push(o));return arr;}
  const A=geometry(a),B=geometry(b);assert.equal(A.length,B.length);for(let i=0;i<A.length;i++){const u=A[i],v=B[i];assert.equal(u.name,v.name);assert.equal(u.visible,v.visible);
   assert.deepEqual(u.matrixWorld.elements,v.matrixWorld.elements,label+' transform '+u.name);transforms++;
   if(!u.geometry)continue;const g=u.geometry,h=v.geometry;meshes++;
   for(const name of ['position','normal']){if(!g.attributes[name])continue;const p=g.attributes[name].array,q=h.attributes[name].array;assert.equal(p.length,q.length);for(let j=0;j<p.length;j++)if(p[j]!==q[j]||!Number.isFinite(p[j]))throw Error(label+' '+u.name+' '+name+' '+j+' '+p[j]+' != '+q[j]);nFloat+=p.length;}
   if(g.index){const p=g.index.array,q=h.index.array;assert.equal(p.length,q.length);for(let j=0;j<p.length;j++)if(p[j]!==q[j])throw Error(label+' '+u.name+' index');nIndex+=p.length;
    if(/^live node skin/.test(u.name))for(let j=0;j<p.length;j+=3)if(p[j]===p[j+1])degenerate++;}
  }
  assert.deepEqual(a.cockpitFrame(),b.cockpitFrame());assert.deepEqual(a.cockpitState(),b.cockpitState());
  assert.deepEqual(a.lightsView.stats(),b.lightsView.stats());assert.deepEqual(a.glassView.stats(),b.glassView.stats());
 }
 checks.push({label,carCount:nCar,geometriesChecked:meshes,worldTransformsChecked:transforms,coordinateOrNormalValues:nFloat,indices:nIndex,collapsedSkinFaces:degenerate});
}
a.car.sim.setVelocity(0,0,-12);
for(let t=0;t<400;t++){f.step(1/120,{throttle:.65});if(t%2)continue;for(const e of f.entries)e.d.sample(.5);entry(t,'two live complete sedans');if(t%52===0)verify('collision tick '+t);}
const hits=f.stats().impulses;assert.ok(hits>500);assert.ok(a.car.sim.stats().yielded&&b.car.sim.stats().yielded);
// Explicit topology fixture supplements (does not replace) the physical crash: tear a strip
// off a bumper, move it away, then replay through debug/cockpit, return to shaded, and repair.
const sim=b.car.sim,part=sim.parts.frontBumper,ids=new Set(part.nodes.slice(0,4));let tears=0;
for(let i=0;i<sim.beams.length;i++){const u=sim.beams[i];if(!u.broken&&(ids.has(u.a)!==ids.has(u.b))){sim.breakBeam(i);tears++;}}
assert.ok(tears);for(const n of sim.nodes)if(ids.has(n.id)){n.y+=.24;n.x+=.12;}b.d.sync();
for(let j=0;j<3;j++){entry(401+j,'topology fixture');verify('isolated bumper island '+j);}
for(const e of f.entries)for(const m of e.models)m.setWire(true,false);entry(404,'debug fixture');verify('cockpit-only interpolation');
for(const e of f.entries)for(const m of e.models)m.setWire(false,false);entry(405,'debug fixture');verify('back to shaded');
for(const e of f.entries){e.car.reset(e.spawnAt);e.d.sync();}entry(406,'reset fixture');verify('repair both cars');assert.equal(checks.at(-1).collapsedSkinFaces,0);
const samples=raw.filter(r=>r.scenario==='two live complete sedans'&&r.t>=70);for(let k=0;k<2;k++)measures[k?'R7':'R6']=stat(samples.map(r=>r.times[k]));
for(const e of f.entries)for(const m of e.models)m.dispose();
const result={method:'Node, JavaScript model updates only, not monitor/device FPS. Identical continuously deforming physical cars. Both full skins on screen-equivalent updates, alternating model order. Fixed 120 Hz physics and 60 Hz render sample; timing after impact, untimed full data checks.',node:process.version,measuredFrames:samples.length,actualContactImpulses:hits,additionalIsolatedBeamCuts:tears,measures,checks};
if(process.argv[3])await writeFile(process.argv[3],JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify({measures,checks:checks.length,hits}));
