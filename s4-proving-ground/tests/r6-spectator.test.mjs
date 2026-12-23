import test from 'node:test';
import assert from 'node:assert/strict';
import {createFlightMotion,FLY_SPEED,FLY_BOOST} from '../src/spectator-motion.js';
import {createWorld} from '../src/world.js';
import {createStructure} from '../src/structure.js';

const close=(a,b,eps=1e-8)=>assert.ok(Math.abs(a-b)<eps,`${a} != ${b}`);
const heading=(yaw,pitch=0)=>({x:-Math.sin(yaw)*Math.cos(pitch),y:Math.sin(pitch),z:-Math.cos(yaw)*Math.cos(pitch)});
function fly(x=-12,y=7,z=40,yaw=0,pitch=0,world=createWorld()){
  const m=createFlightMotion(world);m.begin({x,y,z},heading(yaw,pitch));return m;
}
function hold(m,i,frames=60,dt=1/60){for(let j=0;j<frames;j++)m.step(dt,i);}

test('Spectator: adopts the actual camera eye and orientation, not a station or selected model',()=>{
  const m=fly(17,11,45,.76,-.55);
  assert.deepEqual([m.pose.x,m.pose.y,m.pose.z],[17,11,45]);close(m.pose.yaw,.76);close(m.pose.pitch,-.55);
  assert.deepEqual(m.spawnPose(),{x:17,y:0,z:45,yaw:m.pose.yaw});
});

test('Spectator: footprint yields the physical nose heading and remains below the eye even at steep pitch',()=>{
  const world=createWorld(),car=createStructure(),m=createFlightMotion(world);
  for(const yaw of [0,.3,1.55,-2.14,Math.PI]){
    m.begin({x:30,y:45,z:-20},heading(yaw,-1.45));
    const at=m.spawnPose();car.reset(at);const p=car.pose(),f=heading(yaw);
    close(at.x,30);close(at.z,-20);close(at.y,world.height(30,-20));assert.ok(at.y>1);
    close(p.x,at.x);close(p.z,at.z);close(p.forward.x,f.x);close(p.forward.z,f.z);
    const floorBefore=at.y;hold(m,{lift:1},8);
    close(m.spawnPose().x,at.x);close(m.spawnPose().z,at.z);close(m.spawnPose().y,floorBefore);
  }
});

test('Spectator: right drag looks right and upward drag looks up; pitch cannot flip controls',()=>{
  const m=fly();m.step(1/60,{lookX:60,lookY:-45});
  assert.ok(m.pose.yaw<0);assert.ok(m.pose.pitch>0);const a=m.pose.yaw;
  m.step(1/60,{lookY:-1e9});assert.ok(m.pose.pitch<Math.PI/2&&m.pose.pitch>1.45);
  m.step(1/60,{lookY:1e9});assert.ok(m.pose.pitch>-Math.PI/2&&m.pose.pitch< -1.45);
  close(m.pose.yaw,a);
});

test('Spectator: horizontal flight is relative to camera yaw and independent of camera pitch',()=>{
  const m=fly(-12,10,40,Math.PI/2,-1.45);
  hold(m,{forward:1});close(m.pose.x,-12-FLY_SPEED);close(m.pose.z,40);close(m.pose.y,10);
  hold(m,{strafe:1});close(m.pose.z,40-FLY_SPEED);close(m.pose.y,10);
});

test('Spectator: analog strength, diagonal normalization, frame pacing and boost are deterministic',()=>{
  const m=fly(),n=fly(),d=fly(),b=fly(),s=fly();
  hold(m,{forward:1},30,1/30);hold(n,{forward:1},120,1/120);
  close(m.pose.z,n.pose.z);close(40-m.pose.z,FLY_SPEED);
  hold(d,{strafe:1,lift:1,forward:1});close(Math.hypot(d.pose.x+12,d.pose.y-7,d.pose.z-40),FLY_SPEED);
  hold(b,{forward:1,boost:true});close(40-b.pose.z,FLY_BOOST);
  hold(s,{strafe:.35});close(s.pose.x+12,FLY_SPEED*.35);const at={...s.pose};hold(s,{});assert.deepEqual(s.pose,at);
});

test('Spectator: the ramp, map fences and ceiling cannot be crossed on even very slow frames',()=>{
  const world=createWorld(),m=fly(30,40,-20,0,0,world),bounds=m.bounds;
  hold(m,{lift:-1,boost:true},60,3);
  close(m.pose.y,world.height(m.pose.x,m.pose.z)+bounds.clearance);
  // Longitudinal ramp and cross slopes stay below the eye as the camera slides.
  for(let n=0;n<28;n++){m.step(.1,{strafe:1,lift:-1});assert.ok(m.pose.y>=world.height(m.pose.x,m.pose.z)+bounds.clearance-1e-9);}
  m.begin({x:900,y:-50,z:-900},heading(0));close(m.pose.x,bounds.xMax);close(m.pose.z,bounds.zMin);close(m.pose.y,bounds.clearance);
  hold(m,{lift:1,boost:true},100,.1);close(m.pose.y,bounds.ceiling);
  hold(m,{forward:-1,boost:true},140,.1);close(m.pose.z,bounds.zMax);
  hold(m,{strafe:-1,boost:true},140,.1);close(m.pose.x,bounds.xMin);
});

test('Spectator: a low fast flight stops at the barrier, but you can pass above it',()=>{
  const m=fly(0,.70,4);hold(m,{forward:1,boost:true},6,.1);
  assert.ok(m.pose.z>-2.7&&m.pose.z<-2.4,'eye stopped in front of barrier: '+m.pose.z);
  hold(m,{lift:1},20);const before=m.pose.z;hold(m,{forward:1,boost:true},4,.1);
  assert.ok(m.pose.z<before-10);assert.ok(m.pose.y>1.83);
});

test('Spectator: looking or flying never changes glazing rig physics; invalid input cannot poison the camera',()=>{
  const w=createWorld(),before=w.rigs.map(r=>[r.angle,r.omega,r.hits,r.impulse]),m=fly(44.37,1.14,41,0,0,w);
  hold(m,{forward:1,boost:true},6,.1);assert.deepEqual(w.rigs.map(r=>[r.angle,r.omega,r.hits,r.impulse]),before);
  m.begin({x:NaN,y:Infinity,z:-Infinity},{x:NaN,y:NaN,z:NaN});
  m.step(Infinity,{strafe:Infinity,lift:NaN,lookX:NaN,lookY:Infinity});
  assert.ok(Object.values(m.pose).every(Number.isFinite));
});
