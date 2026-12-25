import test from 'node:test';
import assert from 'node:assert/strict';
import {geometryGauge,geometryGaugeOrthogonal} from './r8-geometry.mjs';
// Known pair, no traffic solver. Same physical+optical volume translated rigidly.
// Every measurement comes from triangles; touching AABBs must not report overlap.
function box(x,z){
 const corners=[[-.5,.30,-1],[.5,.30,-1],[-.5,.9,-1],[.5,.9,-1],[-.5,.30,1],[.5,.30,1],[-.5,.9,1],[.5,.9,1]].map(([X,Y,Z])=>[X+x,Y,Z+z]);
 const nodes=[];for(let i=0;i<11;i++)for(let n=0;n<4;n++){const q=corners[n];nodes.push({x:q[0],y:q[1],z:z-1+i*.2});}
 const indices=[];for(const f of [[0,1,3,2],[4,5,7,6],[0,2,6,4],[1,3,7,5],[0,1,5,4],[2,3,7,6]])indices.push(f[0],f[1],f[2],f[0],f[2],f[3]);
 const car={pose:()=>({x,z}),sim:{parts:{},nodes}},model={update(){},group:{children:[{name:'live node skin / paint',visible:true,geometry:{index:{array:indices},attributes:{position:{array:corners.flat()}},userData:{partNames:['chassis'],partIndex:new Uint8Array(8)}}}]}};
 return [car,model];
}
function sample(a,b){const cars=[a[0],b[0]],models=[a[1],b[1]];return {one:geometryGauge(cars,models),two:geometryGaugeOrthogonal(cars,models)};}
test('independent optical and local-cell rays distinguish known overlap from contact or separated objects',()=>{
 const a=box(0,0),b=box(0,1.7),v=sample(a,b);
 for(const k of ['shell','frame']){
  assert.ok(Math.abs(v.one[k].patch-.3)<1e-10);
  assert.ok(v.two[k].volumeL>100&&v.two[k].volumeL<260);
  assert.ok(v.two[k].diskDiameterM>=.19&&v.two[k].diskDiameterM<=.48);
 }
 for(const pos of [[0,2],[.98,2.1],[1.01,0]]){const s=sample(a,box(...pos));for(const k of ['shell','frame']){
  assert.equal(s.one[k].max,0);assert.equal(s.two[k].volumeL,0);}}
});
