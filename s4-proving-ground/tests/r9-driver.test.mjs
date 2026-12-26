import {test} from 'node:test';import assert from 'node:assert/strict';import * as T from 'three';
import {createVehicle} from '../src/vehicle.js';import {createPresentation} from '../src/presentation.js';import {createSedan} from '../src/sedan.js';
import {DRIVER_EYE,createDriverObserver,cowlFeet,seatFeet} from '../src/driver-cell.js';
const near=(x,y,n=1e-6)=>assert.ok(Math.abs(x-y)<n,`${x} not within ${n} of ${y}`);
const fresh=()=>{const v=createVehicle({x:0,z:0});return {v,m:createSedan(new T.Scene(),v)}};
const P=()=>new T.Vector3(),world=(m,i)=>m.getVertexPosition(i,P()).applyMatrix4(m.matrixWorld),name=(m,n)=>m.group.getObjectByName(n);
function solid(sim,shift,speed){for(const p of sim.nodes){p.x=p.rx+shift.x;p.y=p.ry+shift.y;p.z=p.rz+shift.z;p.vx=speed.x;p.vy=speed.y;p.vz=speed.z;}}
test('restrained eye responds to actual seat acceleration, not road speed, throttle, frame oscillator or impact flags',()=>{
 const car=createVehicle({x:0,z:0}),s=car.sim,obs=createDriverObserver(s),d=1/120,x=P(),u=P().set(0,0,-12);
 solid(s,x,u);obs.reset();for(let j=0;j<180;j++){x.addScaledVector(u,d);solid(s,x,u);obs.advance(d);}assert.ok(obs.offset.length()<1e-8,'constant speed cannot be equivalent to acceleration');
 const force=new T.Vector3(5,0,8);for(let j=0;j<160;j++){x.addScaledVector(u,d).addScaledVector(force,.5*d*d);u.addScaledVector(force,d);solid(s,x,u);obs.advance(d);}
 near(obs.offset.x,-5/16**2,.0014);near(obs.offset.z,-8/14**2,.002);near(obs.offset.y,0);
 const impactX=P(),impactV=P().set(0,0,-18);solid(s,impactX,impactV);obs.reset();impactV.set(0,0,0);let peak=0;for(let j=0;j<240;j++){solid(s,impactX,impactV);obs.advance(d);peak=Math.min(peak,obs.offset.z);}
 assert.ok(peak<-.085&&peak>=-.145);assert.ok(obs.offset.length()<1e-7,'belted head settles, rather than oscillating forever');
});
test('a rearward and downward jolt cannot push the driver lens inside its modeled padded headrest',()=>{
 const s=createVehicle({x:0,z:0}).sim,obs=createDriverObserver(s),x=P(),speed=P().set(0,-6,7);solid(s,x,speed);obs.reset();speed.set(0,0,0);let reached=false;
 for(let j=0;j<90;j++){solid(s,x,speed);obs.advance(1/120);const a=obs.offset,q=new T.Vector3(DRIVER_EYE[0]+a.x+.35,DRIVER_EYE[1]+a.y-1.047,DRIVER_EYE[2]+a.z-.214).applyAxisAngle(new T.Vector3(1,0,0),-.08);
  assert.ok((q.x/.149)**2+(q.y/.085)**2+(q.z/.079)**2>1,'camera outside the seat mesh');if(a.z>.04&&a.y<-.01)reached=true;
 }assert.ok(reached,'tested an actual combined displacement, not just rest');
});
test('actual cowl skin and gauge pod move with intrusion at the firewall, independently of the driver, far wing and seat',()=>{
 const {v,m}=fresh(),s=v.sim,dash=name(m,'padded dashboard and vents / vinyl'),dial=name(m,'recessed analogue binnacle / dial');assert.ok(dash.isSkinnedMesh);m.group.updateMatrixWorld(true);
 const pos=dash.geometry.attributes.position,li=Array.from({length:pos.count},(_,i)=>i).find(i=>pos.getX(i)<-.734),ri=Array.from({length:pos.count},(_,i)=>i).find(i=>pos.getX(i)>.734);
 const l=world(dash,li),r=world(dash,ri),g=dial.getWorldPosition(P()),e=m.cockpitFrame().eye.clone();const foot=seatFeet(s,0),left=cowlFeet(s,0);assert.ok(!foot.some(i=>left.includes(i)));
 for(const i of left){s.nodes[i].z+=.18;s.nodes[i].y-=.035;}
 m.update();m.group.updateMatrixWorld(true);near(world(dash,li).z-l.z,.18,2e-6);near(world(dash,ri).distanceTo(r),0);
 assert.ok(dial.getWorldPosition(P()).z-g.z>.105);near(m.cockpitFrame().eye.distanceTo(e),0);m.dispose();
});
test('seat follows only its own four rail bolts, even when trim covers the rails; distant end rails cannot yank untouched A pillars',()=>{
 const {v,m}=fresh(),s=v.sim,dial=name(m,'recessed analogue binnacle / dial'),seat=name(m,'driver seat on floor rails'),trim=name(m,'live node skin / trim');m.group.updateMatrixWorld(true);
 const head=m.cockpitFrame().eye.clone(),pod=dial.getWorldPosition(P()),marker=world(seat,0),p=trim.geometry.attributes.position,c=trim.geometry.attributes.color,ids=[];
 for(let i=0;i<c.count;i++){if(new T.Color().fromBufferAttribute(c,i).getHex()===0x737a74)ids.push(i);}assert.equal(ids.length,50);const old=ids.map(i=>P().fromBufferAttribute(p,i));
 for(const n of s.nodes)if(n.part==='chassis'&&n.rz< -1.55){n.y+=.4;n.x-=.33;}m.update();m.group.updateMatrixWorld(true);
 near(head.distanceTo(m.cockpitFrame().eye),0);near(marker.distanceTo(world(seat,0)),0);near(pod.distanceTo(dial.getWorldPosition(P())),0);for(let j=0;j<ids.length;j++)near(old[j].distanceTo(P().fromBufferAttribute(p,ids[j])),0,2e-6);
 for(const i of seatFeet(s,0))s.nodes[i].x-=.074;m.update();m.group.updateMatrixWorld(true);near(m.cockpitFrame().eye.x-head.x,-.074);near(world(seat,0).x-marker.x,-.074);near(pod.distanceTo(dial.getWorldPosition(P())),0);m.dispose();
});
test('driver lens is interpolated at the same tick as visible material, and reset cannot replay old head travel',()=>{
 const v=createVehicle({x:0,z:0}),d=createPresentation(v),e=v.driverOffset;e.set(.06,-.02,-.08);d.beforeStep();e.set(.04,.04,-.04);d.sample(.25);
 near(d.view.driverOffset.x,.055);near(d.view.driverOffset.y,-.005);near(d.view.driverOffset.z,-.07);v.reset({x:42,z:18});d.sync();assert.equal(v.driverOffset.length(),0);assert.deepEqual({...d.view.driverOffset},{x:0,y:0,z:0});
});
