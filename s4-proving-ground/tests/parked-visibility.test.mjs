import test from 'node:test';import assert from 'node:assert/strict';import * as T from 'three';import {createParkedVisibility} from '../src/parked-visibility.js';
test('parked opaque meshes use exact current bounds in main and shadow passes; wakes restore moving flags, glass untouched',()=>{
 const scene=new T.Group(),g=new T.BoxGeometry(1,1,1),solid=new T.Mesh(g,new T.MeshStandardMaterial()),glass=new T.Mesh(g,new T.MeshStandardMaterial({transparent:true}));scene.add(solid,glass);solid.frustumCulled=glass.frustumCulled=false;
 const q=createParkedVisibility(scene);g.translate(17,0,0);q.set(true);assert.equal(solid.frustumCulled,true);assert.equal(glass.frustumCulled,false);assert.ok(Math.abs(g.boundingSphere.center.x-17)<1e-5);q.set(false);assert.equal(solid.frustumCulled,false);
 g.translate(-41,0,0);q.set(true);assert.ok(Math.abs(g.boundingSphere.center.x+24)<1e-5);q.set(false);g.dispose();solid.material.dispose();glass.material.dispose();
});
