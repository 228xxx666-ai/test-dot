// R4 independent material-marker tests. All lengths are SI internally. Markers use
// an undeformed triangle on the parent panel, not the solver's socket targets.
import {resolve} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
const ROOT=fileURLToPath(new URL('../',import.meta.url)),DT=1/120;
const pos=n=>[n.x,n.y,n.z],rest=n=>[n.rx,n.ry,n.rz],d=(a,b)=>a.map((x,i)=>x-b[i]),v=(a,b)=>a.map((x,i)=>x+b[i]),s=(a,k)=>a.map(x=>x*k),dot=(a,b)=>a.reduce((n,x,i)=>n+x*b[i],0),cross=([a,b,c],[x,y,z])=>[b*z-c*y,c*x-a*z,a*y-b*x],mag=a=>Math.hypot(...a),unit=a=>s(a,1/Math.max(1e-12,mag(a)));
const dist=(a,b)=>mag(d(a,b)),mean=ps=>s(ps.reduce(v,[0,0,0]),1/ps.length),percentile=(a,q)=>a.slice().sort((x,y)=>x-y)[Math.floor((a.length-1)*q)];
function marker(c,n,parent){
 const rn=rest(n),pts=c.sim.parts[parent].nodes.map(i=>c.sim.nodes[i]).sort((a,b)=>dist(rest(a),rn)-dist(rest(b),rn)).slice(0,9);let best=1e20,result;
 for(let i=0;i<pts.length;i++)for(let j=i+1;j<pts.length;j++)for(let k=j+1;k<pts.length;k++){
  const [a,b,g]=[pts[i],pts[j],pts[k]],pa=rest(a),u=d(rest(b),pa),t=d(rest(g),pa),o=d(rn,pa),e=dot(u,u),f=dot(u,t),h=dot(t,t),den=e*h-f*f;if(den<1e-7||Math.sqrt(den)/Math.max(e,h,dist(rest(b),rest(g))**2)<.15)continue;
  const q=(h*dot(o,u)-f*dot(o,t))/den,r=(e*dot(o,t)-f*dot(o,u))/den,norm=unit(cross(u,t)),height=dot(o,norm),excess=Math.max(0,-q)+Math.max(0,-r)+Math.max(0,q+r-1),cost=height**2+(e+h)*excess**2+.13*dist(mean([pa,rest(b),rest(g)]),rn)**2+.012*(e+h);if(cost>=best)continue;best=cost;
  result=()=>{const q1=d(pos(b),pos(a)),q2=d(pos(g),pos(a)),w=unit(cross(q1,q2));return 1000*dist(pos(n),v(pos(a),v(s(q1,q),v(s(q2,r),s(w,height)))));};
 }
 if(!result)throw new Error('marker unsupported: '+n.part);return result;
}
const parts={mirror:['mirrorL','mirrorR'],quarter:['fenderRL','fenderRR'],trunk:['trunk']};
function mountMarkers(c){return Object.fromEntries(Object.entries(parts).map(([group,names])=>[group,names.flatMap(name=>{
 const p=c.sim.parts[name],ids=p.nodes.slice(0,group==='mirror'?4:p.nodes.length);return ids.map(id=>marker(c,c.sim.nodes[id],p.parent));})]));}
function road(createVehicle,createWorld,ripple){const c=createVehicle({world:createWorld(),x:ripple?30:0,z:ripple?48:53,y:.002}),probes=mountMarkers(c),samples=Object.fromEntries(Object.keys(parts).map(p=>[p,[]]));let maxH=0,frames=0;
 function capture(){for(const [g,arr] of Object.entries(probes))for(const get of arr)samples[g].push(get());frames++;maxH=Math.max(maxH,...c.gear.wheels.map(w=>c.world.height(w.center.x,w.center.z)));}
 for(let i=0;i<360;i++){c.step(DT,{brake:.68});if(!ripple&&i>=240&&!(i%4))capture();}
 if(ripple)for(let i=0;i<14/DT;i++){const z=c.pose().z;if(z<0)break;c.step(DT,{throttle:.6});if(z<35&&!(i%2))capture();}
 if(!frames||ripple&&(c.pose().z>2||maxH<.065))throw new Error('actual field of bumps missed');
 return{frames,peakTerrainM:maxH,...Object.fromEntries(Object.entries(samples).map(([p,a])=>[p,{p95Mm:percentile(a,.95),peakMm:Math.max(...a)}])),torn:c.sim.stats().broken,detached:c.telemetry().detachedNames,guard:c.sim.stats().guardHits};}
function rear(createVehicle,speed){const plane={height:()=>0,normal:()=>({x:0,y:1,z:0}),grip:()=>1,contact:(x,y,z,r)=>z>-r?{nx:0,ny:0,nz:-1,depth:z+r}:null};
 // Reverse-facing crash sled: initial velocity only. Neither damage, dents nor
 // post-contact velocity are scripted; tyre slip is allowed during impact.
 const c=createVehicle({world:plane,z:-3.35}),sim=c.sim;sim.reset({z:-3.35,vz:speed/3.6});c.gear.reset?.();
 const center=(p,dz,get)=>mean(p.nodes.map(i=>sim.nodes[i]).filter(n=>Math.abs(n.rz-dz)<.00001).map(get));
 const rail=(get)=>dist(center(sim.parts.chassis,.96,get),center(sim.parts.chassis,1.995,get));
 const p=sim.parts.trunk,front=p.nodes.slice(0,2).map(i=>sim.nodes[i]),rear=p.nodes.slice(4,6).map(i=>sim.nodes[i]),span=get=>dist(mean(front.map(get)),mean(rear.map(get)));
 const nominal=rail(rest),lid=span(rest);let peakRail=0,peakLid=0;
 for(let i=0;i<204;i++){c.step(DT,{});peakRail=Math.max(peakRail,nominal-rail(pos));peakLid=Math.max(peakLid,lid-span(pos));}
 const partStats=name=>({torn:sim.parts[name].tornMounts,free:sim.parts[name].free,plasticPanelMm:Math.max(0,...sim.beams.filter(b=>b.part===name&&b.kind==='panel').map(b=>1000*Math.abs(b.rest-b.original))),foldMm:Math.max(0,...sim.folds.filter(q=>q.part===name).map(q=>1000*Math.abs(q.plastic)))});
 return{speed,peakRailMm:1000*peakRail,residualRailMm:1000*(nominal-rail(pos)),peakLidMm:1000*peakLid,residualLidMm:1000*(lid-span(pos)),trunk:partStats('trunk'),quarterL:partStats('fenderRL'),quarterR:partStats('fenderRR'),mirrorsTorn:sim.parts.mirrorL.tornMounts+sim.parts.mirrorR.tornMounts,guard:sim.stats().guardHits};}
export async function inspect(root=ROOT){const load=f=>import(pathToFileURL(resolve(root,'src',f+'.js'))),{createVehicle}=await load('vehicle'),{createWorld}=await load('world');return{idle:road(createVehicle,createWorld,false),rough:road(createVehicle,createWorld,true),roll:rear(createVehicle,10),crash:rear(createVehicle,42)};}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){const result=await inspect(process.argv[2]||ROOT);console.log(JSON.stringify(result,(k,v)=>typeof v==='number'?Math.round(v*100)/100:v,2));}
