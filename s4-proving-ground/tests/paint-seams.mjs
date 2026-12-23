/* Width movement between neighbouring real PAINT surfaces. Reference probes are
   barycentric positions on the rendered exterior triangles, not bone distances.
   Optional --baseline /path/to/old/checkout reads it without modifying it. */
import * as T from 'three';import {createVehicle} from '../src/vehicle.js';import {createWorld} from '../src/world.js';import {createSedan} from '../src/sedan.js';
import {fileURLToPath,pathToFileURL} from 'node:url';import {resolve,join} from 'node:path';import {readFile} from 'node:fs/promises';import {createHash} from 'node:crypto';
const q=(a,v)=>[...a].sort((a,b)=>a-b)[Math.floor(v*(a.length-1))],now={createWorld,createVehicle,createSedan};
async function old(path){const f=n=>pathToFileURL(join(resolve(path),'src',n+'.js')).href;
 let js=await readFile(new URL(f('sedan')),'utf8');const hash=createHash('sha256').update(js).digest('hex');
 if(!js.includes('g.userData.partIndex=')){
  const marker='const map=new Uint32Array(b.parts.length);';if(!js.includes(marker))throw Error('Unrecognised old skin; cannot identify its visible paint.');
  // Read-only observation of the original builder's part labels. Nothing that
  // changes the geometry, vertex values, renderer update, topology or equations is added.
  js=js.replace(marker,"g.userData.partNames=[...new Set(b.parts)];g.userData.partIndex=b.parts.map(p=>g.userData.partNames.indexOf(p));"+marker);
 }
 js=js.replace("from 'three'","from '"+import.meta.resolve('three')+"'");const mod=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
 return {hash,createSedan:mod.createSedan,createVehicle:(await import(f('vehicle'))).createVehicle,createWorld:(await import(f('world'))).createWorld};
}
export function seamTrial(lane='ripple',factory=now){
 const world=factory.createWorld(),v=factory.createVehicle({world,x:0,z:0}),s=factory.createSedan(new T.Scene(),v),g=s.group.children.find(o=>o.name==='live node skin / paint').geometry,A=g.attributes.position.array,I=g.index.array,part=g.userData;
 const groups={door:[],bumper:[]},va=new T.Vector3(),vb=new T.Vector3(),vc=new T.Vector3(),n=new T.Vector3(),t=new T.Triangle(),p=new T.Vector3(),point=new T.Vector3(),bar=new T.Vector3();
 function marker(name,x,y,z){const ix=part.partNames.indexOf(name);let min=Infinity,ans=null;point.set(x,y,z);
  for(let k=0;k<I.length;k+=3){const i=I[k],j=I[k+1],h=I[k+2];if(part.partIndex[i]!==ix)continue;
   va.fromArray(A,i*3);vb.fromArray(A,j*3);vc.fromArray(A,h*3);t.set(va,vb,vc);t.getNormal(n);
   // Only the outside side face counts, not a hole's return lip or interior steel.
   if(Math.abs(n.x)<.60 || (va.x+vb.x+vc.x)*Math.sign(x)/3<.77)continue;
   t.closestPointToPoint(point,p);const d=p.distanceToSquared(point);if(d>=min)continue;min=d;t.getBarycoord(p,bar);ans={ids:[i*3,j*3,h*3],w:[bar.x,bar.y,bar.z]};
  }if(!ans)throw Error('No external skin for '+name);return ans;
 }
 const sample=(m,k)=>A[m.ids[0]+k]*m.w[0]+A[m.ids[1]+k]*m.w[1]+A[m.ids[2]+k]*m.w[2],gap=(a,b)=>Math.hypot(sample(a,0)-sample(b,0),sample(a,1)-sample(b,1),sample(a,2)-sample(b,2));
 for(const a of [-1,1]){const L=a<0?'L':'R';
  for(const [p,n,z] of [['doorF','fenderF',-.884],['doorF','doorR',.162],['doorR','fenderR',1.137]])for(const y of [.39,.63,.79,.85]){
   const x=a*.864,u=marker(p+L,x,y,z),w=marker(n+L,x,y,z);if(gap(u,w)<.084)groups.door.push([u,w,p+L+'/'+n+L]);}
  for(const e of [-1,1])for(const y of [.30,.39,.45,.51,.534])for(const z of [1.907,1.936,1.950]){
   const x=a*.850,u=marker(e<0?'frontBumper':'rearBumper',x,y,e*z),w=marker((e<0?'fenderF':'fenderR')+L,x,y,e*z);if(gap(u,w)<.077)groups.bumper.push([u,w,(e<0?'frontBumper/fenderF':'rearBumper/fenderR')+L]);}
 }
 const rough=lane==='ripple';v.reset({x:rough?30:-32,z:48,y:.002});for(let i=0;i<250;i++)v.step(1/120,{brake:.68});s.update();
 const stats={},heights=[],speeds=[],sampleZ=[];let frames=0;for(const [k,M] of Object.entries(groups))stats[k]={references:M.map(([i,j])=>gap(i,j)),motion:[],peak:0,name:''};
 for(let i=0;i<1600;i++){const prev=v.pose();v.step(1/120,{throttle:.6,steer:rough?0:.18*Math.sin(Math.max(0,35-prev.z)/5.5)});if(i%10)continue;const pose=v.pose();if(pose.z<0)break;if(pose.z>=35)continue;s.update();frames++;sampleZ.push(pose.z);speeds.push(Math.hypot(pose.velocity.x,pose.velocity.z)*3.6);heights.push(...v.gear.wheels.map(w=>world.height(w.center.x,w.center.z)));
  for(const [k,M] of Object.entries(groups))M.forEach(([a,b,label],j)=>{const shift=1000*Math.abs(gap(a,b)-stats[k].references[j]);const z=stats[k];z.motion.push(shift);if(shift>z.peak){z.peak=shift;z.name=label;}});}
 const res={frames,spanM:Math.max(...sampleZ)-Math.min(...sampleZ),terrainM:Math.max(...heights),kmh:[Math.min(...speeds),Math.max(...speeds)],guards:v.sim.stats().guardHits,broken:v.sim.stats().broken};for(const [k,z] of Object.entries(stats))res[k]={pairs:z.references.length,p50ChangeMm:q(z.motion,.5),p95ChangeMm:q(z.motion,.95),peakChangeMm:z.peak,peakInterface:z.name};
 s.dispose();return res;}
if(resolve(process.argv[1]||'')===fileURLToPath(import.meta.url)){const k=process.argv.indexOf('--baseline');const factories=[['new',now]];if(k>=0)factories.push(['old',await old(process.argv[k+1])]);for(const [name,f] of factories)for(const lane of ['asphalt','ripple'])console.log(JSON.stringify({version:name,skinHash:f.hash,lane,result:seamTrial(lane,f)}));}
