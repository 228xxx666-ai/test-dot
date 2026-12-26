// Independent bonnet witness. No render bindings, wrinkle depths, collision
// gauge or dashboard rays are reused. Distances are directly between the
// indexed painted deck and triangles formed from the physical grid points.
import * as T from 'three';import {pathToFileURL,fileURLToPath} from 'node:url';import {resolve} from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url));
export async function inspectSkin(from=root,extra=0){
 const load=n=>import(pathToFileURL(resolve(from,'src/'+n+'.js')).href),[{createVehicle},{createPresentation},{createSedan}]=await Promise.all(['vehicle','presentation','sedan'].map(load));
 const car=createVehicle({x:0,z:53}),s=car.sim,dis=createPresentation(car),m=createSedan(new T.Scene(),dis.view),paint=m.group.getObjectByName('live node skin / paint'),geo=paint.geometry,cat=geo.userData,pa=geo.attributes.position,ix=geo.index.array;
 const ids=s.parts.hood.nodes,tri=[],live=s.nodes;for(let i=0;i<4;i++)for(let j=0;j<2;j++){const a=i*5+j;for(const z of [[a,a+1,a+6],[a,a+6,a+5]])tri.push({ids:z.map(v=>ids[v]),T:new T.Triangle()});}
 const update=()=>{for(const r of tri){for(let i=0;i<3;i++){const n=live[r.ids[i]];r.T[['a','b','c'][i]].set(n.x,n.y,n.z);}}};
 const pt=new T.Vector3(),cl=new T.Vector3(),read=(vid)=>{pt.fromBufferAttribute(pa,vid);let min=Infinity;for(const row of tri){row.T.closestPointToPoint(pt,cl);min=Math.min(min,cl.distanceToSquared(pt));}return Math.sqrt(min);};
 dis.sample(1);m.update(1/30);update();
 const initial=[];for(let i=0;i<pa.count;i++)if(cat.partNames[cat.partIndex[i]]==='hood')initial.push(i);
 // Sample the surface, front hem, corners and underside. The tagged rest
 // protrusion is subtracted vertex by vertex: the rolled lip is not zero-thickness.
 const stride=Math.max(1,Math.floor(initial.length/450)),eligible=initial.filter((v,i)=>i%stride===0||i===initial.length-1);
 const neutral=new Map(eligible.map(i=>[i,read(i)]));const membership=new Uint8Array(pa.count),max=new Map(eligible.map(i=>[i,0]));
 let hit=-1,frames=0,peakRaw=0,impactKmh=0,prev=0,prePeak=0,bad=0;
 for(let t=0;t<1650;t++){
  dis.beforeStep();car.step(1/120,t>=144&&(hit<0||t-hit<extra)?{throttle:1}:{});
  if(t%4||t<798)continue;dis.sample(1);m.update(1/30);update();const tele=car.telemetry();
  if(hit<0&&tele.frontCrushCm>2.8&&tele.z<1.6){hit=t;impactKmh=prev;}prev=tele.kmh;
  if(hit<0&&t%48===0)for(const id of eligible)prePeak=Math.max(prePeak,read(id)-neutral.get(id));if(hit<0)continue;
  membership.fill(0);for(let j=0;j<ix.length;j+=3){const a=ix[j],b=ix[j+1],c=ix[j+2];if(a!==b&&b!==c&&a!==c&&cat.partNames[cat.partIndex[a]]==='hood'){membership[a]=membership[b]=membership[c]=1;}}
  for(const id of eligible)if(membership[id]){const d=read(id),v=Math.max(0,d-neutral.get(id));peakRaw=Math.max(peakRaw,d);max.set(id,Math.max(max.get(id),v));if(v>.12)bad++;}
  frames++;if(t-hit>=156)break;
 }
 const sorted=[...max.values()].sort((a,b)=>a-b),qt=f=>sorted[Math.floor(f*(sorted.length-1))];m.dispose();return {frames,impactKmh,holdAfterHitTicks:extra,sampledVertices:eligible.length,physicalTopTriangles:tri.length,preCrashPositiveExcessM:prePeak,noncollapsedVertexFramesOver12cm:bad,rawMaxSkinToPhysicalM:peakRaw,perVertexMaxPositiveExcessM:{p50:qt(.50),p95:qt(.95),p99:qt(.99),peak:qt(1)}};
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url)console.log(JSON.stringify(await inspectSkin(resolve(process.argv[2]||root),Number(process.argv[3]||0)),null,2));
