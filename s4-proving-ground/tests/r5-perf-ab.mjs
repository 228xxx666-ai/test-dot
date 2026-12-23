import {pathToFileURL}from'node:url';import{resolve}from'node:path';import {createHash}from'node:crypto';
// Before and after must both be explicit isolated copies of the same
// physics revision (before and after the P2 compute-only optimization).
if(process.argv.length<4||process.argv[2].startsWith('-')||process.argv[3].startsWith('-'))throw Error('Usage: node tests/r5-perf-ab.mjs BEFORE AFTER [--verify]');
const H=1/120,R0=resolve(process.argv[2]),R1=resolve(process.argv[3]);
const load=async(root)=>({...(await import(pathToFileURL(resolve(root,'src/vehicle.js')))),...(await import(pathToFileURL(resolve(root,'src/world.js'))))});
const E0=await load(R0),E1=await load(R1);
function prime(c,v){for(const n of c.sim.nodes){n.vz-=v;}for(const w of c.gear.wheels){const om=-v*w.forward.z/.30;w.omega+=om;for(const {n} of w.states){const dx=n.x-w.center.x,dy=n.y-w.center.y,dz=n.z-w.center.z;n.vx-=om*(w.right.y*dz-w.right.z*dy);n.vy-=om*(w.right.z*dx-w.right.x*dz);n.vz-=om*(w.right.x*dy-w.right.y*dx);}}}
function run(E,k,audit=false,verification=false){
 const kind=k==='road'?'road':k==='offset'?'wall':'wall',world=E.createWorld(),spawn={world,x:k==='road'?-34:k==='offset'?-6.4:0,z:k==='road'?50:.12,y:.002};
 const c=E.createVehicle(spawn);for(let i=0;i<96;i++)c.step(H,{brake:.68});if(k!=='road')prime(c,(k==='wall'?75:110)/3.6);if(audit)c.physicsEnergyBaseline();
 const start=process.cpuUsage(),target=k==='road'?{throttle:.65,steer:.12}:{};
 const hash=createHash('sha256');let float=new Float64Array(8),buf=Buffer.from(float.buffer);
 const mark=(a)=>{hash.update(JSON.stringify(a));};for(let i=0;i<240;i++){c.step(H,target);if(verification&&i%3===0){for(const n of c.sim.nodes){float[0]=n.x;float[1]=n.y;float[2]=n.z;float[3]=n.vx;float[4]=n.vy;float[5]=n.vz;float[6]=n.mass;float[7]=+n.grounded;hash.update(buf);}mark(c.telemetry());
   mark(c.sim.beams.map(b=>[b.rest,b.plastic,b.damage,b.strain,b.axialForceN,b.broken,b.yielded,b.breakStep,b.breakReason]));
   mark(c.sim.folds.map(q=>[q.rest,q.plastic,q.last,q.peak,q.broken,q.yielded]));
   mark(c.sim.sockets.map(q=>[q.off,q.work,q.peak,q.prev]));
   mark(c.gear.wheels.map(w=>[w.omega,w.angle,w.right,w.up,w.forward,w.freeW,w.mechanical,w.links.map(q=>[q.rest,q.strain,q.peakTension,q.peakCompression,q.forceN,q.damage,q.broken]),w.states.map(q=>[q.cordSet,q.beadTorn,q.radialN,q.tangentN,q.lateralN])]));
   if(audit)mark(c.physicsEnergy());mark(c.contacts.stats?.()||{});}}
 const cpu=process.cpuUsage(start);return {cpu:(cpu.user+cpu.system)/2000,hash:hash.digest('hex'),guard:c.sim.stats().guardHits};
}
if(process.argv.includes('--verify')){for(const k of ['road','wall','offset'])for(const audit of [false,true]){const a=run(E0,k,audit,true),b=run(E1,k,audit,true);console.log(k,audit,a.hash===b.hash?'BIT-EQUAL':'CHANGED',a,b);if(a.hash!==b.hash)process.exitCode=1;}}
else {let results={};for(const k of ['road','wall'])for(const audit of [false,true]){run(E0,k,audit);run(E1,k,audit);const a=[],b=[];for(let i=0;i<5;i++){if(i&1){b.push(run(E1,k,audit).cpu);a.push(run(E0,k,audit).cpu);}else {a.push(run(E0,k,audit).cpu);b.push(run(E1,k,audit).cpu);}}const med=a=>a.slice().sort((x,y)=>x-y)[2],m0=med(a),m1=med(b);results[k+audit]={m0,m1,speedup:m0/m1,a,b};console.log(k,audit,results[k+audit]);}} 
