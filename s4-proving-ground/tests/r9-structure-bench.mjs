// Independent material gauges. No camera, no mesh model, no interpolation,
// roll controller or solver-provided torsion angle is used for measurement.
import {fileURLToPath,pathToFileURL} from 'node:url';import {resolve} from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url)),D=180/Math.PI;
const v=n=>[n.x,n.y,n.z],sum=(a,b)=>a.map((x,i)=>x+b[i]),dif=(a,b)=>a.map((x,i)=>x-b[i]),scale=(a,f)=>a.map(x=>x*f),dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a],norm=a=>Math.hypot(...a),unit=a=>scale(a,1/norm(a));
const avg=a=>a.reduce((s,t)=>s+t,0)/a.length,p95=a=>a.toSorted((a,b)=>a-b)[Math.floor((a.length-1)*.95)],stats=a=>({mean:avg(a),rms:Math.sqrt(avg(a.map(x=>x*x))),p95Abs:p95(a.map(Math.abs)),maximumAbs:Math.max(...a.map(Math.abs))});
const mid=(a,b)=>scale(sum(a,b),.5), pos=(s,row,layer)=>row.slice(layer,layer+2).map(i=>v(s.nodes[i]));
function twist(s,row1,row2,layer=2){
 const [p,q]=pos(s,row1,layer),[r,t]=pos(s,row2,layer),a=dif(q,p),b=dif(t,r),ax=unit(dif(mid(r,t),mid(p,q)));
 return D*Math.atan2(dot(ax,cross(b,a)),dot(a,b)-dot(a,ax)*dot(b,ax));
}
const span=(s,i,j)=>norm(dif(v(s.nodes[i]),v(s.nodes[j])));
async function engine(from){
 const get=k=>import(pathToFileURL(resolve(from,'src/'+k+'.js')));
 const [{createVehicle},{createStructure},{createWorld,stationStart}]=await Promise.all(['vehicle','structure','world'].map(get));
 return {createVehicle,createStructure,createWorld,stationStart};
}
export function fixture(E,T){
 // A free body in vacuum, not nailed to an infinitely stiff rear frame.
 // Apply a pure, opposing roll moment using vertical force couples at the
 // exact production tower nodes. The measured value is for the body assembly
 // (engine, panels, mounts fitted, no suspension, no wheels or gravity).
 const s=E.createStructure({gravity:0}),Q=s.sections.rings,N=s.nodes,H=1/960,sky={height:()=>-200},on=[],off=[],cell=[],res=[],spine=[];
 const tEnd=7,dtR=1,hold=4;
 const diag0=span(s,Q[4][0],Q[7][3]),diag1=span(s,Q[4][1],Q[7][2]);let peakYield=0;
 for(let i=0;i<960*tEnd;i++){
  const t=(i+1)*H,gain=t<=1?t:Math.min(1,Math.max(0,hold+dtR-t));
  s.step(H,sky,()=>{for(const [j,sign] of [[2,1],[8,-1]]){const l=N[Q[j][2]],r=N[Q[j][3]],fy=T*gain*sign/(r.x-l.x);l.fy-=fy;r.fy+=fy;}});
  if(i%8===7){
   const x=twist(s,Q[2],Q[8]),y=twist(s,Q[4],Q[7]);if(t>3.5&&t<=4){
     on.push(x);cell.push(y);spine.push(1000*Math.max(Math.abs(span(s,Q[4][0],Q[7][3])-diag0),Math.abs(span(s,Q[4][1],Q[7][2])-diag1)));}
   if(t>6.5){off.push(x);res.push(y);}
  }
 }
 peakYield=s.stats().yielded;
 return {torqueNm:T,towerTwistDeg:avg(on),towerTwistVariationDeg:Math.max(...on)-Math.min(...on),stiffnessNmDeg:T/avg(on),cellTwistDeg:avg(cell),cellDistanceErrorMm:avg(spine),releasedTwistDeg:avg(off),releasedCellDeg:avg(res),guard:s.stats().guardHits,broken:s.stats().broken,yielded:peakYield};
}
export function road(E){
 const lane=E.stationStart(1),world=E.createWorld(),car=E.createVehicle({world,...lane,y:.002}),s=car.sim,Q=s.sections.rings;
 for(let i=0;i<240;i++)car.step(1/120,{brake:.68});
 const atrest=car.telemetry(),c=atrest.massProperties.centerWorldM,m=atrest.mass,force=atrest.wheelLoads,frontLoad=(force[0]+force[1])/force.reduce((a,b)=>a+b,0),track=(span(s,car.gear.wheels[0].hub,car.gear.wheels[1].hub)+span(s,car.gear.wheels[2].hub,car.gear.wheels[3].hub))/2;
 const tower0=twist(s,Q[2],Q[8]),cell0=twist(s,Q[4],Q[7]),roof0=twist(s,s.sections.roof[0],s.sections.roof[2],0);
 const d0=span(s,Q[4][0],Q[7][3]),d1=span(s,Q[4][1],Q[7][2]);const tw=[],cab=[],roof=[],diag=[],speed=[],z=[];let maxHeight=0,steps=0;
 while(++steps<1500&&car.pose().z>1){
  car.step(1/120,{throttle:.6});const p=car.pose();if(p.z<34 && p.z>1 && !(steps%2)){
   tw.push(twist(s,Q[2],Q[8])-tower0);cab.push(twist(s,Q[4],Q[7])-cell0);roof.push(twist(s,s.sections.roof[0],s.sections.roof[2],0)-roof0);
   diag.push(1000*Math.max(Math.abs(span(s,Q[4][0],Q[7][3])-d0),Math.abs(span(s,Q[4][1],Q[7][2])-d1)));
   maxHeight=Math.max(maxHeight,world.height(p.x,p.z));speed.push(3.6*Math.hypot(p.velocity.x,p.velocity.z));z.push(p.z);
  }
 }
 return {inventoryKg:m,centerHeightM:c.y-world.height(c.x,c.z),restTrackM:track,frontAxleFraction:frontLoad,
 staticStabilityFactor:track/(2*(c.y-world.height(c.x,c.z))),initialInertiaKgM2:atrest.massProperties.tensorBodyKgM2,
 samples:tw.length,distanceM:z.length?z[0]-z.at(-1):0,courseHeightM:maxHeight,speedKmh:[Math.min(...speed),Math.max(...speed)],
 towerTwistDeg:stats(tw),cellTwistDeg:stats(cab),roofTwistDeg:stats(roof),cellDiagonalMm:stats(diag),broken:s.stats().broken,guards:s.stats().guardHits};
}
export async function inspectStructure(from=root){const E=await engine(from);return {rollCouples:[fixture(E,-1200),fixture(E,1200)],rippleLane:road(E)};}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 console.log(JSON.stringify(await inspectStructure(resolve(process.argv[2]||root)),null,2));
}
