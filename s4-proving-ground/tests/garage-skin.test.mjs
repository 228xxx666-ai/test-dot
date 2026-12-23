import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createVehicle} from '../src/vehicle.js';
import {createSedan} from '../src/sedan.js';
import {GARAGE_OPTIONS} from '../src/garage-spec.js';

const make=()=>{const v=createVehicle({x:0,z:0});return {v,m:createSedan(new T.Scene(),v)};};
const skin=(m,material)=>m.group.getObjectByName('live node skin / '+material).geometry;
const vertex=(a,i)=>new T.Vector3().fromBufferAttribute(a,i);
const getHex=(a,i)=>new T.Color().fromBufferAttribute(a,i).getHex();

test('The six garage finishes repaint every physical panel, including a separated bumper, without tinting lamps, windows, cabin or tyres',()=>{
 const {v,m}=make(),paint=skin(m,'paint'),rgb=paint.attributes.color,original=rgb.array.slice();
 const samples=new Map(),palette=new Map();for(let i=0;i<rgb.count;i++){
  const color=getHex(rgb,i),id=paint.userData.partNames[paint.userData.partIndex[i]];
  if(color===0x356d98&&!samples.has(id))samples.set(id,i);
  if(!palette.has(color))palette.set(color,i);
 }
 for(const id of ['chassis','hood','trunk','doorFL','doorFR','doorRL','doorRR','fenderFL','fenderFR','fenderRL','fenderRR','mirrorL','mirrorR','frontBumper','rearBumper'])assert.ok(samples.has(id),id);
 assert.deepEqual([...palette.keys()].sort(),[0x356d98,0x427da4,0x244d74,0x1d3a50].sort());
 const other=[];m.group.traverse(obj=>{if(obj.geometry&&obj.geometry!==paint&&obj.geometry.attributes.color){const a=obj.geometry.attributes.color;other.push([a,a.array.slice()]);}});
 const sim=v.sim,ids=new Set(sim.parts.frontBumper.nodes),bp=paint.attributes.position,first=samples.get('frontBumper'),rest=vertex(bp,first);
 for(const [j,b] of sim.beams.entries())if(ids.has(b.a)!==ids.has(b.b))sim.breakBeam(j);
 for(const i of ids)sim.nodes[i].x+=2;
 m.update();assert.ok(vertex(bp,first).distanceTo(rest)>1.95);
 for(const swatch of GARAGE_OPTIONS.color){
  m.setPaint(swatch.hex);const expected=new T.Color(swatch.hex).getHex();
  assert.equal(m.paintHex,swatch.hex);
  for(const [id,i] of samples)assert.equal(getHex(rgb,i),expected,id+' / '+swatch.id);
  const a=[...palette.values()].map(i=>getHex(rgb,i));assert.equal(new Set(a).size,4,'returns and hems retain shading');
  for(const [actual,initial] of other)assert.deepEqual(actual.array,initial);
 }
 m.setPaint('#356d98');assert.deepEqual(rgb.array,original,'exact factory colour restored after several spawns');m.dispose();
});

test('Both upholstered A-posts stay laminated to their respective folded steel surfaces and the scuttle follows the cowl, not the dashboard',()=>{
 const {v,m}=make(),paint=skin(m,'paint'),trim=skin(m,'trim'),A=paint.attributes.position,B=trim.attributes.position;
 const colors=trim.attributes.color,liner=[],cowl=[];
 for(let i=0;i<B.count;i++){const c=getHex(colors,i);if(c===0x737a74)liner.push(i);if(c===0x293539)cowl.push(i);}
 assert.equal(liner.length,50);assert.equal(cowl.length,54);
 const pairs=liner.map((i,number)=>{
  const side=number<25?-1:1,k=number%5,depth=[.002,.021,.027,.019,.002][k],edge=[0,.17,.50,.83,1][k]-.5;
  const expected=vertex(B,i).add(new T.Vector3(side*depth,.004,.004*edge));let best=-1,min=Infinity;
  for(let j=0;j<A.count;j++){if(paint.userData.partNames[paint.userData.partIndex[j]]!=='chassis')continue;
   const d=(A.getX(j)-expected.x)**2+(A.getY(j)-expected.y)**2+(A.getZ(j)-expected.z)**2;if(d<min){min=d;best=j;}}
  assert.ok(min<1e-10);return [i,best,vertex(B,i).distanceTo(vertex(A,best)),vertex(B,i)];
 });
 const beforeCowl=cowl.map(i=>vertex(B,i));
 // Introduce a severe asymmetric local cell fold. A rigid cabin A-post would
 // span two different endpoints or remain behind when its steel shears away.
 const clip=(v)=>Math.max(0,Math.min(1,v));
 for(const n of v.sim.nodes)if(n.part==='chassis'){
  const f=clip((-n.rz+.22)/.96)*clip((.5-n.rx)/1.2);
  n.x+=.43*f;n.y-=.40*f;n.z+=.58*f;
 }
 m.update();let maxTravel=0;
 for(const [i,j,thickness,old] of pairs){const a=vertex(B,i);maxTravel=Math.max(maxTravel,a.distanceTo(old));assert.ok(Math.abs(a.distanceTo(vertex(A,j))-thickness)<1e-5);}
 assert.ok(maxTravel>.30);assert.ok(Math.max(...cowl.map((i,j)=>vertex(B,i).distanceTo(beforeCowl[j])))>.48);
 m.group.updateMatrixWorld(true);
 const head=new T.Vector3(-.027,1.298,-.478),bracket=m.group.getObjectByName('roof-header rearview mirror'),dash=m.group.getObjectByName('passenger-cell local cabin');
 assert.ok(head.clone().applyMatrix4(bracket.matrixWorld).distanceTo(head.clone().applyMatrix4(dash.matrixWorld))>.02,'rearview bracket follows the crushed header instead of a remote rigid dashboard');m.dispose();
});
