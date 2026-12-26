import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createVehicle} from '../src/vehicle.js';
import {createSedan} from '../src/sedan.js';
const V=()=>new T.Vector3(),v=(p,i)=>V().fromBufferAttribute(p,i);
function setup(){const car=createVehicle({x:0,z:0}),model=createSedan(new T.Scene(),car),g=model.group.getObjectByName('live node skin / paint').geometry,attr=g.attributes.position;
 const ids=[];for(let i=0;i<attr.count;i++)if(g.userData.partNames[g.userData.partIndex[i]]==='hood')ids.push(i);
 return {car,model,g,attr,ids,rest:new Map(ids.map(i=>[i,v(attr,i)]))};}
test('rolled edge and painted bonnet skin bind to the actual top sheet, not a nearby under-channel mass',()=>{
 const {car,model,attr,ids,rest}=setup(),s=car.sim,n=s.nodes[s.parts.hood.nodes[23]];
 const rear=ids.filter(i=>{const p=rest.get(i);return p.x>-.42&&p.x<-.27&&p.z>-.95;});assert.ok(rear.length>8);
 // Isolate exactly the defect seen after the 60 km/h barrier. Translating only the
 // underlying pressed channel is not a deformation of the visible upper sheet.
 n.z+=.24;n.y-=.03;model.update();for(const i of rear)assert.ok(v(attr,i).distanceTo(rest.get(i))<1e-5);
 const top=s.nodes[s.parts.hood.nodes[20]];top.z+=.11;top.y-=.026;model.update();
 const d=rear.map(i=>v(attr,i).distanceTo(rest.get(i)));assert.ok(Math.max(...d)>.035,'a local upper sheet mass MUST still move the supported rolled edge');
 model.dispose();
});
test('a torn transverse bonnet seam has surviving painted material on BOTH sides but no long render bridge joining them',()=>{
 const {car,model,g,attr,ids,rest}=setup(),s=car.sim,hood=new Set(s.parts.hood.nodes),front=new Set(s.parts.hood.nodes.filter(i=>s.nodes[i].rz< -1.32));
 const originals=g.index.array.slice(),faceIds=[];for(let j=0;j<originals.length;j+=3)if(rest.has(originals[j]))faceIds.push(j);
 for(let j=0;j<s.beams.length;j++){const b=s.beams[j];if(hood.has(b.a)&&hood.has(b.b)&&front.has(b.a)!==front.has(b.b))s.breakBeam(j);}
 for(const i of front)s.nodes[i].x-=3;model.update();let keptFront=0,keptRear=0,cut=0;
 for(const j of faceIds){const [a,b,c]=g.index.array.subarray(j,j+3);if(a===b||a===c){cut++;continue;}
  const vertices=[a,b,c].map(i=>v(attr,i));for(let k=0;k<3;k++)assert.ok(vertices[k].distanceTo(vertices[(k+1)%3])<.54,'no visual triangle stretched across the physical tear');
  if(vertices[0].x< -1.4)keptFront++;else keptRear++;
 }
 assert.ok(cut>2&&keptFront>100&&keptRear>100,`material removed only across tear: ${cut}, two painted pieces: ${keptFront}/${keptRear}`);
 model.dispose();
});
