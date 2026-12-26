/* Driver station: independent, rest-material attachments and a restrained viewing point.
 * These are original S4 coordinates and parameters, not BeamNG data. X right, Y up, Z rear.
 * No body, tyre, traction or collision code reads the camera. The observer doesn't add
 * driver mass to the physical vehicle a second time; acceleration, not a crash event,
 * drives a compliant seat/belt/head response. */
import {Vector3,Quaternion} from 'three';
import {createMountFrame} from './mount-frame.js';
export const DRIVER_EYE=Object.freeze([-.351,1.165,.145]);
const v=()=>new Vector3();
export function seatFeet(sim,side=0){const s=sim.sections;return [s.rings[5][side],s.tunnel[2][side],s.rings[6][side],s.tunnel[3][side]];}
export function cowlFeet(sim,side=0){const s=sim.sections;return [s.cowl[0][side],s.rings[4][side+2],s.rings[4][side],s.tunnel[1][side],s.roof[0][side]];}
// Absolute mapping of rest coordinates to the current material. No reference
// point from the nose, tail, powertrain, glass or any load on the camera.
export function createLocalMount(nodes,ids,originWeights=null){
 const feet=ids.map(i=>nodes[i]),rot=createMountFrame(nodes,ids),p=v(),rest=v(),q=new Quaternion(),tmp=v();
 const w=originWeights||feet.map(()=>1/feet.length);
 for(let i=0;i<feet.length;i++){const n=feet[i];rest.x+=n.rx*w[i];rest.y+=n.ry*w[i];rest.z+=n.rz*w[i];}
 function update(){rot.update(q);p.set(0,0,0);for(let i=0;i<feet.length;i++){const n=feet[i];p.x+=n.x*w[i];p.y+=n.y*w[i];p.z+=n.z*w[i];}p.sub(tmp.copy(rest).applyQuaternion(q));}
 update();return {p,q,update,at:(local,out)=>out.copy(local).applyQuaternion(q).add(p)};
}
// Material frame of the steering/dash cross-car carrier at a specific fitting.
export const cowlBlend=x=>Math.max(0,Math.min(1,(x+.719)/1.438));
export function createCowlMount(sim,side){return createLocalMount(sim.nodes,cowlFeet(sim,side),[.47,.38,.07,.05,.03]);}
export function createSeatMount(sim,side=0){return createLocalMount(sim.nodes,seatFeet(sim,side));}
const eyeRest=new Vector3(...DRIVER_EYE);
// Critical damping, specified by natural angular frequency (rad/s), in material axes.
// A constant lateral/fore acceleration gives a constant -a/w² deflection; no random
// shake, procedural engine wobble, arbitrary time curves or impact magnitude trigger.
const ws=[16,23,14],lower=[-.095,-.065,-.145],upper=[.095,.055,.086];
export function createDriverObserver(sim){
 const mount=createSeatMount(sim),offset=v(),dw=v(),vw=v(),base=v(),lastBase=v(),baseV=v(),lastBaseV=v(),inv=new Quaternion(),loc=v(),rate=v(),dv=v();
 const feet=seatFeet(sim).map(i=>sim.nodes[i]);
 function reset(){mount.update();mount.at(eyeRest,lastBase);lastBaseV.set(0,0,0);for(const n of feet){lastBaseV.x+=n.vx/feet.length;lastBaseV.y+=n.vy/feet.length;lastBaseV.z+=n.vz/feet.length;}offset.set(0,0,0);dw.set(0,0,0);vw.set(0,0,0);}
 function advance(dt){if(!(dt>0)||!Number.isFinite(dt))return;
  mount.update();mount.at(eyeRest,base);baseV.subVectors(base,lastBase).multiplyScalar(1/dt);
  if(dt>.16||base.distanceToSquared(lastBase)>Math.max(5,150*dt)**2){reset();return;}
  // Use velocity increments of the *moving seat attachment*, including its rotation.
  // Translation at constant speed or a stationary deformed shell does not produce sway.
  // The target follows the physical tick, not requestAnimationFrame or the wall clock.
  vw.sub(dv.subVectors(baseV,lastBaseV));inv.copy(mount.q).invert();loc.copy(dw).applyQuaternion(inv);rate.copy(vw).applyQuaternion(inv);
  for(let i=0;i<3;i++){const key=i===0?'x':i===1?'y':'z',w=ws[i],x=loc[key],speed=rate[key],e=Math.exp(-w*dt),b=speed+w*x;
   const free=(x+b*dt)*e;let vel=(speed-w*b*dt)*e;
   const d=Math.max(lower[i],Math.min(upper[i],free));if(d!==free&&Math.sign(d)===Math.sign(vel))vel=0;
   loc[key]=d;rate[key]=vel;}
  // Upper padded headrest: a simultaneous vertical jolt and rearward lean must not
  // put the lens inside the real seat mesh. A 9 mm clearance covers its slight tilt.
  const hx=(DRIVER_EYE[0]+loc.x+.35)/.158,hz=(DRIVER_EYE[2]+loc.z-.214)/.089,cap=1-hx*hx-hz*hz;
  if(cap>=0){const ymin=1.047+.095*Math.sqrt(cap)-DRIVER_EYE[1];if(loc.y<ymin){loc.y=ymin;if(rate.y<0)rate.y=0;}}
  offset.copy(loc);dw.copy(loc).applyQuaternion(mount.q);vw.copy(rate).applyQuaternion(mount.q);lastBase.copy(base);lastBaseV.copy(baseV);
 }
 reset();return {offset,advance,reset};
}
