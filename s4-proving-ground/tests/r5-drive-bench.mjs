// Laboratory initial conditions only. All motion following launch is integrated by the shipping vehicle, including contacts.
import {resolve} from 'node:path';import {pathToFileURL,fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const rnd=(x,d=3)=>Number.isFinite(x)?+x.toFixed(d):null;
export async function inspect(rootDir=root,mode='all'){
 const {createVehicle}=await import(pathToFileURL(resolve(rootDir,'src/vehicle.js')));const {SURFACES}=await import(pathToFileURL(resolve(rootDir,'src/surfaces.js')));
 const {createWorld}=await import(pathToFileURL(resolve(rootDir,'src/world.js')));
 const dt=1/120,up={x:0,y:1,z:0};
 function trial(kind='dry',extra={}){const world={height:()=>0,normal:()=>up,surface:()=>SURFACES[kind],...extra};const c=createVehicle({world,z:0,x:0});
  const run=(s,input={},peek)=>{for(let i=0;i<Math.round(s/dt);i++){c.step(dt,typeof input==='function'?input(i*dt):input);peek?.(i*dt);}};
  const w=c.gear.wheels;run(.85);return {c,w,run,world};}
 function prime(r,kmh){const v=kmh/3.6;r.c.sim.setVelocity(0,0,-v);
  for(const w of r.w){w.omega=v/.30;for(const {n} of w.states){n.vy+=w.omega*(n.z-w.center.z);n.vz-=w.omega*(n.y-w.center.y);}}}
 function inventory(r){const ns=r.c.sim.nodes,m=ns.reduce((s,n)=>s+n.mass,0),x=ns.reduce((s,n)=>s+n.mass*n.rx,0)/m,y=ns.reduce((s,n)=>s+n.mass*n.ry,0)/m,z=ns.reduce((s,n)=>s+n.mass*n.rz,0)/m,fx=r.w[0].center.fx;const I=[0,0,0];for(const n of ns){const a=n.rx-x,b=n.ry-y,c=n.rz-z;I[0]+=n.mass*(b*b+c*c);I[1]+=n.mass*(a*a+c*c);I[2]+=n.mass*(a*a+b*b);}return {kg:rnd(m),cgRestXYZ:[x,y,z].map(n=>rnd(n)),tensorPointMassDiagonal:I.map(n=>rnd(n,2)),staticLoadsN:r.w.map(w=>rnd(w.load,0)),wheelMassKg:29,engineKg:r.c.sim.parts.engine.mass};}
 function stop(k){const r=trial(k);prime(r,50);const p=r.c.pose(),start=p.z;let t=0,frontN=0,ratio=0,side=0,total=0;
  while(t<8&&(!t||r.c.gear.speedKmh>1)){r.run(dt,{brake:1});t+=dt;const ww=r.w;if(t>.15&&t<.65){frontN+=(ww[0].load+ww[1].load);ratio+=Math.abs(ww[0].slipRatio??NaN);side+=Math.abs(ww[0].slipAngle??0);total++;}}
  return {m:rnd(start-r.c.pose().z),s:rnd(t),entryKmh:50,frontAxleN:rnd(frontN/total,0),frontSlipRatio:rnd(ratio/total,3),guard:r.c.sim.stats().guardHits};}
 function lane(k){const r=trial(k);prime(r,50);let peak=0,yaw=0,last=0,shift=0,maxRoll=0,maxYaw=0,skidEnd=0,minInside=1e6,maxOutside=0,upYaw=0,dnYaw=0;
  r.run(3.75,t=>({steer:t<1.6?.46*Math.sin(t*2*Math.PI/1.6):0,throttle:.21}),t=>{const p=r.c.pose(),a=Math.atan2(p.forward.x,-p.forward.z),yr=Math.atan2(Math.sin(a-last),Math.cos(a-last))/dt;last=a;if(t>.025)maxYaw=Math.max(maxYaw,Math.abs(yr));if(yr>0)upYaw=Math.max(upYaw,yr);else dnYaw=Math.min(dnYaw,yr);
   peak=Math.max(peak,...r.w.slice(2).map(w=>Math.abs(w.slipAngle||0)));maxRoll=Math.max(maxRoll,Math.abs(Math.asin(Math.max(-1,Math.min(1,p.right.y)))));minInside=Math.min(minInside,...r.w.map(w=>w.load));maxOutside=Math.max(maxOutside,...r.w.map(w=>w.load));shift=Math.max(shift,Math.abs(p.x));if(t>3.1)skidEnd=Math.max(skidEnd,...r.w.slice(2).map(w=>Math.abs(w.slipAngle||0)));});
  return {peakRearSlipDeg:rnd(peak*180/Math.PI),recoveredRearSlipDeg:rnd(skidEnd*180/Math.PI),maxYawDegS:rnd(maxYaw*180/Math.PI),positiveAndNegativeYaw:upYaw>.1&&dnYaw<-.1,peakRollDeg:rnd(maxRoll*180/Math.PI),peakShiftM:rnd(shift),wheelLoadBoundsN:[rnd(minInside,0),rnd(maxOutside,0)],guard:r.c.sim.stats().guardHits};}
 function bump(){const height=(x,z)=>x>0&&z<-3&&z>-5?.10*Math.sin((-3-z)*Math.PI/2)**2:0;const r=trial('dry',{height,normal:(x,z)=>{const a=(height(x,z+.005)-height(x,z-.005))/.01,l=Math.hypot(1,a);return {x:0,y:1/l,z:-a/l};}});prime(r,26);let delta=0,late=0,omega=0,wl=[];r.run(2.5,{},t=>{const d=Math.abs(r.w[0].compression-r.w[1].compression);delta=Math.max(delta,d);if(t>2)late=Math.max(late,d);wl.push(r.w[1].load);});return{peakFrontDifferenceMm:rnd(delta*1e3),lateFrontDifferenceMm:rnd(late*1e3),peakRightFrontN:rnd(Math.max(...wl),0),detached:r.w.filter(w=>w.detached).length,guard:r.c.sim.stats().guardHits};}
 function crash(kmh,offset=false){let wall=null;const site=createWorld(),sx=offset?6.40:0;
  // Same real barrier as the playable station. A half-plane clipped by a
  // single x predicate has no side face and can teleport tyres through its edge.
  const only=h=>h?.type==='impact'?h:null,oz=z=>z-wall-2.7;
  const r=trial('dry',{contact:(x,y,z,rad,node)=>wall==null?null:only(site.contact(x+sx,y,oz(z),rad,node)),
    ...(site.sweep?{sweep:(x,y,z,X,Y,Z,rad,node)=>wall==null?null:only(site.sweep(x+sx,y,oz(z),X+sx,Y,oz(Z),rad,node))}:{})});if(kmh){prime(r,kmh);wall=Math.min(...r.c.sim.nodes.filter(n=>n.contact).map(n=>n.z-n.radius))-.035;r.run(.9);}wall=null;r.run(1.0,{brake:1});const start=r.c.pose().z;let q=0,gasPeak=0,wheelPeak=0;
  r.run(1.75,{throttle:1},()=>{q+=r.w.reduce((s,w)=>s+Math.abs(w.axleTorque),0)*dt;gasPeak=Math.max(gasPeak,r.c.gear.engineTorque);wheelPeak=Math.max(wheelPeak,...r.w.map(w=>Math.abs(w.axleTorque)));});
  const m=r.c.gear.mechanical;return {kmh,offset,travelAfterGasM:rnd(start-r.c.pose().z),wheelTorqueImpulseNms:rnd(q),peakWheelNm:rnd(wheelPeak),peakEngineNm:rnd(gasPeak),engineConnected:r.c.gear.engineConnected,engineFactor:rnd(m?.engine),gearboxFactor:rnd(m?.gearbox),selector:rnd(m?.selector),engineMountExcursionM:rnd(m?.engineMountExcursionM),radiatorFactor:rnd(m?.radiator),coolantL:rnd(m?.coolantL),healthFLFR:r.w.slice(0,2).map(w=>w.mechanical?Object.fromEntries(['brake','steering','shaft','bearing','toeRad'].map(k=>[k,rnd(w.mechanical[k])])):null),members:r.w.map(w=>w.members?.filter(m=>m.broken).map(m=>m.name)??null),wheelsLost:r.w.filter(w=>w.detached).map(w=>w.key),guard:r.c.sim.stats().guardHits};}
 const kinds=['dry','wet','gravel','grass'];const o={};if(mode==='all'||mode==='road'){o.inventory=inventory(trial());o.brake=Object.fromEntries(kinds.map(k=>[k,stop(k)]));o.lane=Object.fromEntries(kinds.map(k=>[k,lane(k)]));o.bump=bump();}
 if(mode==='all'||mode==='crash')o.postImpact=[crash(0),crash(30),crash(75),crash(75,true),crash(110),crash(200)];
 return o;
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url)console.log(JSON.stringify(await inspect(process.argv[2]||root,process.argv[3]||'all'),null,2));
