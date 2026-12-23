// Cost of real solver instances, not browser FPS. Actual fixed ticks and
// clocks show which cars ran; parked cars are never replaced with meshes.
import {createFleet} from '../src/fleet.js';
import {performance} from 'node:perf_hooks';
const dt=1/120,n=+process.env.FLEET_TICKS||360,results=[];
function bench(count,traffic){
 const f=createFleet(),es=[];for(let i=0;i<count;i++)es.push(f.spawn({drive:i%2?'awd':'fwd'}, {x:-40+8*i,z:75,yaw:0}));
 f.select(es[0].id);
 for(let k=0;k<380;k++)f.step(dt,{}); // quiet cars eligible for honest support-checked parking
 if(traffic){for(let i=1;i<es.length;i++)es[i].car.sim.setVelocity(0,0,-10);f.wakeAll();}
 const state=()=>es.map(e=>({id:e.id,clock:e.car.clock,sleeping:e.sleeping}));
 const before=state(),wall=performance.now(),cpu=process.cpuUsage(),ts=[];
 for(let k=0;k<n;k++){const a=performance.now();f.step(dt,{throttle:.64});ts.push(performance.now()-a);}
 const spent=process.cpuUsage(cpu),wallMs=performance.now()-wall,after=state(),deltas=after.map((e,i)=>e.clock-before[i].clock);
 ts.sort((a,b)=>a-b);return {cars:count,inactiveScenario:traffic?'coasting':'parked',ticks:n,simSeconds:n*dt,
  cpuMsPerSimS:(spent.user+spent.system)/(1000*n*dt),wallMsPerSimS:wallMs/(n*dt),
  p50TickMs:ts[Math.floor(n*.5)],p95TickMs:ts[Math.floor(n*.95)],carClockDeltas:deltas,
  sleeping:es.filter(e=>e.sleeping).length,peerImpulses:f.stats().impulses};
}
for(const [n,t] of [[1,false],[2,false],[4,false],[2,true],[4,true]])results.push(bench(n,t));
console.log(JSON.stringify({version:1,node:process.version,scope:'headless physics only, no renderer, separate lanes, 120 Hz controls/960 Hz material',results},null,2));
