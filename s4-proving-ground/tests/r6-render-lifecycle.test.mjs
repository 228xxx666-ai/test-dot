import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createVehicle} from '../src/vehicle.js';
import {createSedan} from '../src/sedan.js';
import {createReference} from '../src/reference.js';
import {createWitness} from '../src/witness.js';
import {createDebugView} from '../src/r5-debug-view.js';
test('each car releases its own drawn/witness/reference/debug resources exactly once, never a neighbour’s',()=>{
 const scene=new T.Scene(),v1=createVehicle({x:0,z:13}),v2=createVehicle({x:5,z:13}),a=createSedan(scene,v1),b=createSedan(scene,v2),
  mark=createReference(scene,v1.sim),tracks=createWitness(scene,v1.world),debug=createDebugView(scene,v1);
 const projectors=[];
 // Make the optional legacy overlay live, then hide it again. The full physical debug separately owns three GPU buffers.
 a.setWire(true);a.setWire(false);mark.update(v1.pose(),true);tracks.setVisible(true);debug.set(true);debug.update('topology','all',null);
 const refs=new Map(),add=o=>{if(!o||refs.has(o))return;refs.set(o,0);o.addEventListener('dispose',()=>refs.set(o,refs.get(o)+1));};
 for(const o of scene.children){if(o===b.group)continue;o.traverse(q=>{
  add(q.geometry);if(q.material){add(q.material);add(q.material.map);}if(q.isInstancedMesh)add(q);if(q.isSpotLight){const close=q.dispose;let calls=0;q.dispose=function(){calls++;return close.call(this);};projectors.push(()=>calls);}
 });}
 const other=[];b.group.traverse(q=>{if(q.geometry)q.geometry.addEventListener('dispose',()=>other.push(q.name));});
 assert.ok(refs.size>90);
 for(let i=0;i<2;i++){a.dispose();tracks.dispose();mark.dispose();debug.dispose();}
 assert.deepEqual(scene.children,[b.group]);assert.equal(other.length,0);assert.deepEqual(projectors.map(count=>count()),[1,1]);
 for(const [obj,count] of refs)assert.equal(count,1,(obj.name||obj.type)+' disposal count');
 b.update();b.dispose();assert.equal(scene.children.length,0);
});
test('a repair while the solid is hidden restores previously suppressed triangles',()=>{
 const v=createVehicle({x:0,z:13}),m=createSedan(new T.Scene(),v),s=v.sim,g=m.group.getObjectByName('live node skin / paint').geometry;
 const orig=g.index.array.slice(),rack=new Set(s.parts.frontBumper.nodes.filter(i=>s.nodes[i].rx>.17));
 s.beams.forEach((b,j)=>{if(s.nodes[b.a].part==='frontBumper'&&s.nodes[b.b].part==='frontBumper'&&rack.has(b.a)!==rack.has(b.b))s.breakBeam(j);});
 for(const id of rack)s.nodes[id].x+=8;m.update();assert.notDeepEqual(g.index.array,orig);
 m.setWire(true,false);v.reset({x:1,z:10,yaw:0});m.update();m.setWire(false,false);m.update();
 assert.deepEqual(g.index.array,orig);m.dispose();
});
