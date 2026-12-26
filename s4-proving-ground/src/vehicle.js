import {createDriverObserver} from './driver-cell.js';
import {createPartContacts} from './part-contacts.js';
import {createLighting} from './lighting.js';
import {createDamageMap} from './damage-map.js';
import {createGlass} from './glass.js';
import {createNoseGauge} from './nose.js';
import {createStructure} from './structure.js';
import {createRunningGear} from './running-gear.js';
import {createWorld} from './world.js';
const safe=(v,a,b)=>Math.max(a,Math.min(b,Number.isFinite(v)?v:0));
/** Thin coordination only: no prescribed vehicle speed, rotation, or crash animation. */
export function createVehicle({world=createWorld(),x=0,z=53,y=0,yaw=0,config,selfContact=true,energy=false,manageWorld=true}={}){
 const sim=createStructure(),gear=createRunningGear(sim,config);
 const nodes=sim.nodes,beams=sim.beams;
 // Reset the complete topology (wheel masses included), preserving local bind poses.
 sim.reset({x,z,y,yaw});gear.reset?.();
 const driverObserver=createDriverObserver(sim);
 const contacts=createPartContacts(sim,selfContact),glass=createGlass(sim),health=createDamageMap(sim,gear,glass);const mass=nodes.reduce((sum,n)=>sum+n.mass,0);let clock=0;const measureNose=createNoseGauge(nodes);
 const ctrl={steer:0,throttle:0,brake:0,handbrake:0,reverse:false},lights=createLighting(sim,gear,ctrl);
 function prepareInput(i={}){
  ctrl.steer=safe(i.steer,-1,1);ctrl.throttle=safe(i.throttle,0,1);
  ctrl.brake=safe(i.brake,0,1);ctrl.handbrake=safe(+i.handbrake,0,1);ctrl.reverse=!!i.reverse;
 }
 // Fleet and standalone use the identical material integrator. A shared world
 // must advance once, before *all* vehicles at a given 960 Hz instant.
 function localForces(_s,sub,w){contacts.step(sub);gear.step(sub,ctrl,w);}
 function worldForces(s,sub,w){w.advance?.(sub);localForces(s,sub,w);}
 function integrate(h,advanceWorld=manageWorld){return sim.step(h,world,advanceWorld?worldForces:localForces);}
 function finishTick(){const spent=sim.time-clock;clock=sim.time;if(spent>0){lights.step(spent);driverObserver.advance(spent);}}
 function step(h,i={},advanceWorld=manageWorld){
  if(!(h>0)||!Number.isFinite(h))return;
  prepareInput(i);integrate(h,advanceWorld);finishTick();
 }
 const getWheels=()=>Array.isArray(gear.wheels)?gear.wheels:Object.values(gear.wheels||{});
 function telemetry(){
  const p=sim.pose(),vel=p.velocity||{x:0,y:0,z:0},spd=Math.hypot(vel.x,vel.z),wheels=getWheels();
  let broken=0,permanent=0;
  for(const b of beams){
    if(b.broken){broken++;continue;}
    if(b.yielded)permanent++;
  }
  const names=new Set();
  for(const [name,part] of Object.entries(sim.parts||{}))if(part.detached)names.add(name);
  for(const w of wheels)if(w.detached&&!names.has('wheel'+w.key))names.add('wheel'+w.key);
  const ground=world.surface?.(p.x,p.z);return {...health.read(clock),lights:lights.state,surfaceId:ground?.id??'dry',surfaceLabel:ground?.label??'Dry asphalt',glass:glass.summary(),x:p.x,y:p.y,z:p.z,speed:spd,kmh:spd*3.6,signedSpeed:vel.x*p.forward.x+vel.y*p.forward.y+vel.z*p.forward.z,
   rpm:gear.rpm||0,gear:gear.gear,reverse:(gear.gear??1)<0,engineTorque:gear.engineTorque||0,driveTorque:gear.driveTorque||0,
   mass,massProperties:gear.massProperties(broken),runningGear:gear.telemetry(),nodes:nodes.length,beams:beams.length,broken,frontCrushCm:measureNose(),plastified:permanent,damage:100*(broken+permanent)/Math.max(1,beams.length),
   detached:names.size,detachedNames:[...names],attached:Object.values(sim.parts||{}).filter(v=>!v.detached).length,
   wheels:wheels.filter(w=>!w.detached).length,wheelLoads:wheels.map(w=>w.load??0),wheelTorques:wheels.map(w=>w.axleTorque??0),suspension:wheels.map(w=>w.compression??0),clock};
 }
 if(energy)sim.energy.baseline();
 return {sim,gear,glass,lights,contacts,world,driverOffset:driverObserver.offset,controls:ctrl,step,prepareInput,integrate,finishTick,telemetry,
  physicsEnergy:()=>sim.energy.read(),physicsEnergyBaseline:options=>sim.energy.baseline(options),pose:()=>sim.pose(),get clock(){return clock;},
  reset(at={}){sim.reset(at);gear.reset?.();driverObserver.reset();contacts.reset();glass.reset();if(manageWorld)world.resetProps?.();health.reset();Object.assign(ctrl,{steer:0,throttle:0,brake:0,handbrake:0,reverse:false});lights.repair();clock=0;if(sim.energy.audit)sim.energy.baseline();}
 };
}
