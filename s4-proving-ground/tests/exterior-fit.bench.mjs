// Independent external-surface evidence: distances between the actual mirror
// finish and three points on its own door, and between the painted boot/quarters.
// A translating/rotating vehicle does not change these measurements.
import * as T from 'three';
import {resolve} from 'node:path';import {pathToFileURL} from 'node:url';
const base=process.argv[2]||new URL('../',import.meta.url).pathname;
const load=name=>import(pathToFileURL(resolve(base,'src',name+'.js')));
const {createVehicle}=await load('vehicle'),{createWorld}=await load('world'),{createSedan}=await load('sedan');
const world=createWorld(),v=createVehicle({world,x:0,z:0}),m=createSedan(new T.Scene(),v);
const g=mat=>m.group.getObjectByName('live node skin / '+mat).geometry;
function pick(mat,part,x,y,z){const geom=g(mat),p=geom.attributes.position,tag=geom.userData,code=tag.partNames.indexOf(part);let best=-1,min=Infinity;
 for(let i=0;i<p.count;i++)if(tag.partIndex[i]===code){const d=(p.getX(i)-x)**2+(p.getY(i)-y)**2+(p.getZ(i)-z)**2;if(d<min){min=d;best=i;}}
 if(best<0||min>.04)throw Error('Missing matching surface of '+part);
 const out=new T.Vector3();return ()=>out.fromBufferAttribute(p,best);
}
const groups={mirror:[],trunkSeam:[],rearQuarter:[]};
for(const s of [-1,1]){
 const suffix=s<0?'L':'R';
 for(const x of [.89,.99])for(const [y,z] of [[.897,-.71],[.67,-.71],[.78,-.47]]){
  groups.mirror.push([pick('satin','mirror'+suffix,s*x,.957,-.65),pick('paint','doorF'+suffix,s*.86,y,z)]);
 }
 for(const z of [1.50,1.71,1.92]){
  groups.trunkSeam.push([pick('paint','trunk',s*.69,.958,z),pick('paint','fenderR'+suffix,s*.75,.90,z)]);
 }
 groups.rearQuarter.push([pick('paint','fenderR'+suffix,s*.84,.84,1.144),pick('paint','doorR'+suffix,s*.84,.84,1.125)]);
}
const gap=([a,b])=>a().distanceTo(b());
const refs=Object.fromEntries(Object.entries(groups).map(([k,p])=>[k,p.map(gap)]));
const stat={},probe=()=>{for(const [k,p] of Object.entries(groups))for(let i=0;i<p.length;i++)stat[k].push(1000*Math.abs(gap(p[i])-refs[k][i]));};
const clear=()=>{for(const k of Object.keys(groups))stat[k]=[];};const stats=()=>Object.fromEntries(Object.entries(stat).map(([k,p])=>{p.sort((a,b)=>a-b);return [k,{p95mm:+p[Math.floor(.95*p.length)].toFixed(2),peakMm:+p.at(-1).toFixed(2)}]}));
v.reset({x:30,z:48,y:.002});clear();
for(let i=0;i<240;i++){v.step(1/120,{brake:.68});if(i>=100&&i%12===0){m.update();probe();}}
const idle=stats();clear();let frames=0,height=0;
for(let i=0;i<1850;i++){v.step(1/120,{throttle:.6});if(i%12)continue;const z=v.pose().z;if(z>35)continue;if(z<0)break;
 m.update();probe();frames++;for(const w of v.gear.wheels)height=Math.max(height,world.height(w.center.x,w.center.z));}
if(frames<10||height<.06)throw Error('No pass over the corrugation');
console.log(JSON.stringify({idle,rough:stats(),frames,height,broken:v.sim.stats().broken,guards:v.sim.stats().guardHits}));m.dispose();
