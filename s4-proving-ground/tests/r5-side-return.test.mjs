import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createVehicle} from '../src/vehicle.js';
import {createSedan} from '../src/sedan.js';

// Kinematic covariance of the DISPLAY only. The force-driven pull fixture in
// r5-structure.test is responsible for testing real separation. Here we may
// move a deliberately unbolted irregular test piece by a known rigid transform.
test('an irregular free fascia side return is objective and independent of the opposite panel',()=>{
 const v=createVehicle({x:0,z:0}),s=v.sim,sedan=createSedan(new T.Scene(),v);try{
 const g=sedan.group.children.find(o=>o.name==='live node skin / paint').geometry,A=g.attributes.position.array;
 const p=s.parts.frontBumper,ix=g.userData.partNames.indexOf(p.name),flags=g.userData.partIndex;
 for(const i of p.mounts)s.breakBeam(i);assert.ok(p.free);
 const pt=(n)=>new T.Vector3(n.x,n.y,n.z),dir=new T.Vector3(.26,.64,-.41).normalize(),q=new T.Quaternion().setFromAxisAngle(dir,1.37),t=new T.Vector3(.65,-.48,.71);
 const inside=s.nodes[p.nodes[1]],facing=s.nodes[p.nodes[2]];inside.y-=.036;facing.z+=.048; // an irregular shape, not an intact rigid template
 sedan.update(1/120);const prev=A.slice();for(const id of p.nodes){const n=s.nodes[id],u=pt(n).applyQuaternion(q).add(t);n.x=u.x;n.y=u.y;n.z=u.z;}
 sedan.update(1/120);let nb=0,tail=0,max=0,neighbours=0;const actual=new T.Vector3(),expected=new T.Vector3();
 for(let i=0;i<flags.length;i++){actual.fromArray(A,3*i);expected.fromArray(prev,3*i);
  if(flags[i]===ix){nb++;if(Math.abs(expected.x)>.79&&expected.z>-2.04)tail++;expected.applyQuaternion(q).add(t);}else neighbours++;
  max=Math.max(max,actual.distanceTo(expected));}
 assert.ok(nb>200&&tail>15&&neighbours>1000,'includes the actual return and the other unchanged panels');
 assert.ok(max<.000003,'skin must transform with only its real detached carrier: '+max);
 }finally{sedan.dispose();}
});
