// Inspect render geometry, not broadphase boxes. Drive via normal fixed-step
// input; the dashboard, camera and the exterior are the actual game modules.
// node tests/r9-driver-clearance.mjs [src path] [ticks to keep gas after contact]
import * as T from 'three';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const src=process.argv[2]||new URL('../src/',import.meta.url).pathname;
const extra=Number(process.argv[3]||0);
if(!Number.isInteger(extra)||extra<0)throw new Error('ticks must be a nonnegative integer');
const load=n=>import(pathToFileURL(resolve(src,n)).href);
const {createVehicle}=await load('vehicle.js'),{createPresentation}=await load('presentation.js'),{createSedan}=await load('sedan.js');
const car=createVehicle({x:0,z:53}),display=createPresentation(car),model=createSedan(new T.Scene(),display.view);
const dial=model.group.getObjectByName('recessed analogue binnacle / dial');
const paint=model.group.getObjectByName('live node skin / paint');
const geo=paint.geometry,ix=geo.index.array,pa=geo.attributes.position,parts=geo.userData;
const partOf=id=>parts.partNames[parts.partIndex[id]];
dial.geometry.computeBoundingBox();const bounds=dial.geometry.boundingBox;
const p=new T.Vector3(),dir=new T.Vector3(),closest=new T.Vector3(),triangle=new T.Triangle(),r=new T.Raycaster();
const count={},near={},worst={};let samples=0,rays=0,hit=-1;
const hood=car.contacts.faces.filter(f=>f.g.name==='hood'),live=[],hoodTri=hood.map(()=>new T.Triangle());
const physicalHood={occlusions:0,worstBeforeDialM:0,nearestM:1e4},hoodHit=new T.Vector3(),hoodNear=new T.Vector3();
function sampleHood(eye){const islands=car.sim.materialIslandByNode;live.length=0;for(let j=0;j<hood.length;j++){
 const f=hood[j],a=f.a,b=f.b,c=f.c;if(f.e1?.broken||f.e2?.broken||f.e3?.broken||islands&&(islands[a.id]!==islands[b.id]||islands[a.id]!==islands[c.id]))continue;
 const t=hoodTri[j];t.a.set(a.x,a.y,a.z);t.b.set(b.x,b.y,b.z);t.c.set(c.x,c.y,c.z);if(t.getArea()<1e-5)continue;
 t.closestPointToPoint(eye,hoodNear);physicalHood.nearestM=Math.min(physicalHood.nearestM,hoodNear.distanceTo(eye));live.push(t);
}}
for(let i=0;i<1300;i++){
 display.beforeStep();car.step(1/120,i>=144&&(hit<0||i-hit<extra)?{throttle:1}:{});
 if(i%4||i<800)continue;
 display.sample(1);model.update(1/30);model.group.updateMatrixWorld(true);
 const t=car.telemetry();if(hit<0&&t.frontCrushCm>2.8&&t.z<1.6)hit=i;if(hit<0)continue;
 const elapsed=(i-hit)/120,eye=model.cockpitFrame().eye;geo.computeBoundingSphere();sampleHood(eye);
 // Nearest actual triangle of EACH exterior painted part to the lens. Dropped
 // material faces have repeated vertex indices; don't turn them into spurious contacts.
 for(let j=0;j<ix.length;j+=3){
  const a=ix[j],b=ix[j+1],c=ix[j+2];if(a===b||a===c||b===c)continue;
  const name=partOf(a);triangle.a.fromBufferAttribute(pa,a);triangle.b.fromBufferAttribute(pa,b);triangle.c.fromBufferAttribute(pa,c);
  triangle.closestPointToPoint(eye,closest);const distanceM=closest.distanceTo(eye);
  if(!near[name]||distanceM<near[name].distanceM)near[name]={distanceM,elapsed};
 }
 // Sample interior of the actual textured gauge surface, not a 2D screen rectangle.
 for(let x=0;x<9;x++)for(let y=0;y<5;y++){
  p.set(T.MathUtils.lerp(bounds.min.x,bounds.max.x,(x+.5)/9),T.MathUtils.lerp(bounds.min.y,bounds.max.y,(y+.5)/5),(bounds.min.z+bounds.max.z)/2).applyMatrix4(dial.matrixWorld);
  r.set(eye,dir.subVectors(p,eye).normalize());r.near=.025;r.far=p.distanceTo(eye)-.003;
  let hd=1e6;for(const t of live)if(r.ray.intersectTriangle(t.a,t.b,t.c,false,hoodHit))hd=Math.min(hd,hoodHit.distanceTo(eye));
  if(hd>=r.near&&hd<r.far){physicalHood.occlusions++;physicalHood.worstBeforeDialM=Math.max(physicalHood.worstBeforeDialM,r.far-hd);}
  const h=r.intersectObject(paint,false)[0];rays++;if(!h)continue;
  const name=partOf(h.face.a),beforeDialM=r.far-h.distance;count[name]=(count[name]||0)+1;
  if(!worst[name]||beforeDialM>worst[name].beforeDialM)worst[name]={elapsed,beforeDialM,depthFromEyeM:h.distance,ids:[h.face.a,h.face.b,h.face.c],grid:[x,y]};
 }
 samples++;if(i-hit>=180)break;
}
console.log(JSON.stringify({holdAfterHitTicks:extra,samples,rays,occlusions:count,physicalHood,worst,nearestPaint:Object.fromEntries(Object.entries(near).sort((a,b)=>a[1].distanceM-b[1].distanceM).slice(0,8))},null,2));
model.dispose();if(!samples||Object.keys(near).length<4)process.exitCode=2;
