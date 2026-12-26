// A real low-speed bumper impact at a flat barrier; only launch velocity
// is prescribed. Neither damage, sleep, nor the exhaust position is forced.
import {pathToFileURL,fileURLToPath} from 'node:url';import {resolve} from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url)),dt=1/120;
export async function parkImpact(from,speed){const file=pathToFileURL(resolve(from,'src/fleet.js')).href,{createFleet}=await import(file);
 const f=createFleet(),a=f.spawn({},{x:0,z:-.18,yaw:0}),car=a.car,run=(steps,drive={})=>{for(let i=0;i<steps;i++)f.step(dt,drive)};
 run(110);car.sim.setVelocity(0,0,-speed);run(50);run(730,{brake:1});const pro=car.sim.stats(),m=car.gear.mechanical;
 const result={launchMps:speed,launchKmh:3.6*speed,plasticBeams:pro.yielded,brokenBeams:pro.broken,leakLps:m.leakLps,glassEvents:car.glass.serial,
  brokenCords:car.gear.wheels.reduce((v,w)=>v+w.brokenCordCount,0),brokenFloor:(car.sim.bodyTorsion?.bars||[]).filter(q=>q.broken).length,
  detached:pro.detached,sleptAtS:null,bracketShiftLastWindowM:null,guard:pro.guardHits};
 f.spawn({},{x:-36,z:44,yaw:0});let coords=car.sim.parts.exhaust.nodes.map(i=>car.sim.nodes[i]),stamps=[coords.map(n=>[n.x,n.y,n.z])],shift=null;
 for(let t=1;t<=2100;t++){
  f.step(dt,{});if(t%12===0){const xyz=coords.map(n=>[n.x,n.y,n.z]);stamps.push(xyz);if(stamps.length>29)stamps.shift();shift=stamps.length===29?0:null;
   if(stamps.length===29)for(const snap of stamps)for(let k=0;k<coords.length;k++){const a=snap[k],b=stamps[0][k];shift=Math.max(shift,Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]));}
  }
  if(a.sleeping){result.sleptAtS=t*dt;result.bracketShiftLastWindowM=shift;break;}
 }
 return result;
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){const args=process.argv.slice(3).map(Number);for(const n of args.length?args:[1.9,2.1,2.25,2.4,2.5,2.65])console.log(JSON.stringify(await parkImpact(resolve(process.argv[2]||root),n)));}
