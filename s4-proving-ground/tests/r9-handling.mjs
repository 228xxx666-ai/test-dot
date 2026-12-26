/** Repeatable road manoeuvres through production Fleet, selectors and tyre model.
 * Benchmark-only test surfaces are level with no props; no kinematic launch,
 * imposed cornering radius, movement of particles, or script-prescribed yaw.
 * node tests/r9-handling.mjs [--root ../path/to/old/game] [--case id]
 */
import {fileURLToPath,pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const here=fileURLToPath(new URL('../',import.meta.url));
const dt=1/120,d=180/Math.PI,up={x:0,y:1,z:0};
const base={drive:'fwd',tyres:'road',engine:'touring',surface:'dry',hold:.30,duration:2};
export const scenarios={
 ordinary:{kmh:55,steer:.65},mirror:{kmh:55,steer:-.65},
 city:{kmh:35,steer:1,hold:1,duration:4.5},
 reverse50:{kmh:50,fish:true},reverse65:{kmh:65,fish:true},reverse85:{kmh:85,fish:true},
 wet:{kmh:55,steer:.65,surface:'wet'},gravel:{kmh:55,steer:.65,surface:'gravel'},grass:{kmh:45,steer:.65,surface:'grass'},
 split:{kmh:47,steer:.60,surface:'split'},awd:{kmh:55,steer:.65,drive:'awd'},
 rearRoad:{kmh:55,steer:.65,drive:'rwd',engine:'sport',hold:.65},
 rearDrift:{kmh:55,steer:.65,drive:'rwd',engine:'sport',tyres:'drift',hold:.65},
 sine65:{kmh:65,sine:true},sine85:{kmh:85,sine:true},
 trip:{kmh:55,steer:0,trip:.45,duration:2.5,hold:0},
 tripHigh:{kmh:55,steer:0,trip:.90,duration:3.2,hold:0}
};
export async function inspectCorner(root=here,id='ordinary'){
 const spec={...base,...scenarios[id]};if(!scenarios[id])throw Error('Unknown test '+id);
 const imp=n=>import(pathToFileURL(resolve(root,'src/'+n+'.js')));
 const [{createFleet},{createPedals},{SURFACES}]=await Promise.all([imp('fleet'),imp('pedals'),imp('surfaces')]);
 let use='dry',startZ=0,startX=0,tripped=false;
 const actualMaterial=(x,z)=>SURFACES[use==='split'?(x<startX?'wet':'dry'):use];
 // High, one-sided test ramp (0.45 m and 0.90 m). Only height/contact changes, not tilt,
 // lateral force or velocity; witness that large terrain trips remain possible.
 const range=(x,a,b)=>Math.max(0,Math.min(1,(x-a)/(b-a))),ease=u=>u*u*(3-2*u);
 const height=(x,z)=>{if(!tripped)return 0;const m=startZ-z-2;return spec.trip*ease(range(x,startX,startX+.18))*ease(range(m,0,1.10))*(1-ease(range(m,2,2.80)));};
 const normal=(x,z)=>{if(!tripped)return up;const delta=.004,dx=(height(x+delta,z)-height(x-delta,z))/(2*delta),dz=(height(x,z+delta)-height(x,z-delta))/(2*delta),l=Math.hypot(dx,1,dz);return{x:-dx/l,y:1/l,z:-dz/l};};
 const world={height,normal,surface:actualMaterial,resetProps(){},advance(){}};
 const f=createFleet({world}),entry=f.spawn({drive:spec.drive,engine:spec.engine,tyres:spec.tyres},{x:0,z:0}),c=entry.car,w=c.gear.wheels,pa=createPedals();
 // Same actuator path as key/touch after sampling each 120 Hz physics tick.
 function act(raw){const p=c.pose(),v=p.velocity;f.step(dt,pa.update(dt,raw,c.gear.forwardSpeed,c.gear.gear,Math.hypot(v.x,v.z)));}
 const speed=()=>{const v=c.pose().velocity;return 3.6*Math.hypot(v.x,v.z);};
 for(let i=0;i<120;i++)act({});
 let runup=0;for(;runup<6000&&speed()<spec.kmh;runup++)act({throttle:1});
 if(runup===6000)throw Error('failed natural runup '+id);
 const entryKmh=speed();startZ=c.pose().z;startX=c.pose().x;tripped=!!spec.trip;use=spec.surface;
 let peakRoll=0,minU=1,support=4,maxSideLift=0,lift=[0,0],maxRearSlip=0,sumSlip=0,steps=0,peakRack=0,peakFy=0,peakShoulderShare=0,capUsage=0,yaw=0,lastYaw=Math.atan2(c.pose().forward.x,-c.pose().forward.z),splitContacts=0;
 const loads=[Infinity,Infinity,Infinity,Infinity],peakLoads=[0,0,0,0],axlePeak=[0,0],durn=(spec.fish||spec.sine)?4.5:spec.duration;
 for(let i=0;i<Math.round(durn/dt);i++){
  const t=i*dt;const command=spec.fish?(t<.8?1:t<2.8?-1:0):spec.sine?Math.sin(2*Math.PI*t/1.5):spec.steer;
  act({steer:command,throttle:spec.fish||spec.sine?1:spec.hold});
  const p=c.pose(),roll=d*Math.atan2(p.right.y,p.up.y),ra=Math.atan2(p.forward.x,-p.forward.z);
  yaw+=d*Math.atan2(Math.sin(ra-lastYaw),Math.cos(ra-lastYaw));lastYaw=ra;
  minU=Math.min(minU,p.up.y);peakRoll=Math.max(peakRoll,Math.abs(roll));peakRack=Math.max(peakRack,Math.abs(c.gear.steerRack)*d);
  let lateral=0,contact=0;for(let j=0;j<4;j++){const a=w[j];loads[j]=Math.min(loads[j],a.roadLoad);peakLoads[j]=Math.max(peakLoads[j],a.roadLoad);lateral+=a.fyLat;contact+=a.roadLoad>60;
   const eta=Math.hypot(a.fxLong/(a.capLong||1),a.fyLat/(a.capLat||1));capUsage=Math.max(capUsage,eta);
   if(a.roadLoad>300 && a.shoulder0!=null)peakShoulderShare=Math.max(peakShoulderShare,Math.max(a.shoulder0,a.shoulder1)/a.roadLoad);}
  if(new Set(w.map(e=>e.surface)).size>1)splitContacts++;
  support=Math.min(support,contact);const slip=.5*(Math.abs(w[2].slipAngle)+Math.abs(w[3].slipAngle))*d;maxRearSlip=Math.max(maxRearSlip,slip);sumSlip+=slip;steps++;
  peakFy=Math.max(peakFy,Math.abs(lateral)/(1350*9.81));
  for(let j=0;j<2;j++){const side=w[j].roadLoad+w[j+2].roadLoad;lift[j]=side<120?lift[j]+dt:0;maxSideLift=Math.max(maxSideLift,lift[j]);axlePeak[j]=Math.max(axlePeak[j],Math.abs(w[2*j].axleTorque)+Math.abs(w[2*j+1].axleTorque));}
 }
 const rounded=o=>JSON.parse(JSON.stringify(o,(k,v)=>typeof v==='number'?+v.toFixed(5):v));
 return rounded({id,entryKmh,endKmh:speed(),maxRollDeg:peakRoll,rolled:minU<=0,minSupport:support,longestSideLightS:maxSideLift,peakLateralTyreG:peakFy,rearSlipPeakDeg:maxRearSlip,rearSlipMeanDeg:sumSlip/steps,peakRackDeg:peakRack,yawDeg:yaw,loadsMinN:loads,loadsMaxN:peakLoads,peakShoulderFraction:peakShoulderShare||null,capUsage,splitContacts,axleTorquePeakNm:axlePeak,guard:c.sim.stats().guardHits,brokenBeams:c.sim.stats().broken,tyresLost:w.filter(v=>v.detached).length});
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const args=process.argv.slice(2),pick=(k,fb)=>args.includes(k)?args[args.indexOf(k)+1]:fb;
 for(const id of pick('--case',Object.keys(scenarios).join(',')).split(','))console.log(JSON.stringify(await inspectCorner(pick('--root',here),id)));
}
