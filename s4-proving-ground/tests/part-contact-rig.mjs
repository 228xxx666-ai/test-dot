// Physical fixtures use createVehicle, the exact game entry. Forced separation is
// deliberately confined to the two controlled drop experiments below. The wall
// trial is driven entirely by the production controls; nothing is teleported.
import {createVehicle} from '../src/vehicle.js';
const UP={x:0,y:1,z:0},flat={height:()=>0,normal:()=>UP,contact:()=>null};
function run(car,t,u={}){for(let i=0;i<Math.round(120*t);i++)car.step(1/120,u);}
function release(car,name){const p=car.sim.parts[name];for(const k of p.mounts)car.sim.breakBeam(k);
 if(!p.detached)throw Error('fixture failed to release '+name);return p.nodes.map(i=>car.sim.nodes[i]);}
const av=(ns,k)=>ns.reduce((s,n)=>s+n[k]*n.mass,0)/ns.reduce((s,n)=>s+n.mass,0);
export function roofDrop(selfContact){const car=createVehicle({world:flat,z:0,selfContact});run(car,1);
 const hood=release(car,'hood');for(const n of hood){n.z+=1.55;n.y+=.99;n.vy=-.12;}car.contacts.reset();
 run(car,1.3);return {height:av(hood,'y'),...car.contacts.stats(),guards:car.sim.stats().guardHits};}
export function airborne(speed,selfContact){const world={...flat,height:()=>-300},car=createVehicle({world,y:10,z:0,selfContact});
 const hood=release(car,'hood'),lamp=release(car,'lampFL');
 for(const [ns,z0,y0,vy] of [[hood,av(hood,'rz'),10,0],[lamp,-1.42,10.35,-speed]]){
  const x0=av(ns,'rx'),yr=av(ns,'ry'),zr=av(ns,'rz');for(const n of ns){n.x=6+n.rx-x0;n.y=y0+n.ry-yr;n.z=z0+n.rz-zr;n.vy=vy;}}
 car.contacts.reset();run(car,.125);
 return {separation:av(lamp,'y')-av(hood,'y'),hoodVy:av(hood,'vy'),lampVy:av(lamp,'vy'),...car.contacts.stats(),guards:car.sim.stats().guardHits};}
export function course(selfContact=true){const car=createVehicle({selfContact}),start=performance.now();run(car,8,{throttle:1});
 return {costMs:performance.now()-start,frontCrushCm:car.telemetry().frontCrushCm,...car.contacts.stats(),guards:car.sim.stats().guardHits};}
