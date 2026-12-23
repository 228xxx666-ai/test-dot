import test from 'node:test';import assert from 'node:assert/strict';
import {sphereFootprint} from '../src/r5-glass-footprint.js';
const p=(x,y,z)=>({x,y,z}),flat=[p(0,0,0),p(1,0,0),p(1,1,0),p(0,1,0)],out=()=>({w:[0,0,0,0]});
test('a narrow sphere which fits between all nine fixed probes meets the actual glass surface',()=>{
 const s={x:.35,y:.37,z:.015,r:.025},o=out();assert.ok(sphereFootprint(flat,s,0,o));
 assert.ok(Math.abs(o.u-.35)<1e-8&&Math.abs(o.v-.37)<1e-8);
 assert.ok(Math.abs(o.w.reduce((a,b)=>a+b,0)-1)<1e-12);assert.ok(o.w.every(w=>w>=0));
 const samples=[.21,.50,.79].flatMap(x=>[.23,.52,.79].map(y=>p(x,y,0)));
 assert.ok(samples.every(a=>Math.hypot(a.x-s.x,a.y-s.y,s.z)>.025));
});
test('pane footprint respects boundaries and a twisted material surface, not an infinite flat collision plane',()=>{
 const b=flat.map(x=>({...x}));b[2].z=.24;
 const o=out(),u=.29,v=.66,s={x:u,y:v,z:.24*u*v,r:.015};assert.ok(sphereFootprint(b,s,0,o));
 assert.ok(Math.abs(o.u-u)<1e-5&&Math.abs(o.v-v)<1e-5);
 assert.equal(sphereFootprint(b,{...s,x:1.04,r:.013},.01,o),false);
 assert.equal(sphereFootprint(flat,{x:1.005,y:1.005,z:0,r:.02},0,o),true);assert.ok(o.u===1&&o.v===1);
});

import {normalSkinImpulse} from '../src/r5-glass-footprint.js';
test('finite glass contact cannot fracture merely from high closing speed with negligible exchanged impulse',()=>{
 const v=6,inv=.35,h=1/960,k=33000,tiny=normalSkinImpulse(v,inv,k,.0001,h),loaded=normalSkinImpulse(v,inv,k,.03,h);
 assert.ok(tiny>0&&tiny<loaded&&loaded<v/inv);
 const spent=tiny*(v-.5*inv*tiny),available=.5*v*v/inv;assert.ok(spent<available*.05);
 assert.equal(normalSkinImpulse(-v,inv,k,.03,h),0);assert.equal(normalSkinImpulse(v,inv,k,0,h),0);
});
