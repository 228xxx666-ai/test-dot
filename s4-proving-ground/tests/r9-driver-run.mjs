// A/B the same actual game modules and keys against the factory barrier. No injected velocity/crash.
// First argument optional path to another release's src (e.g. original R8). No production writes.
import * as T from 'three';import {resolve} from 'node:path';import {pathToFileURL} from 'node:url';
const mod=process.argv[2]||new URL('../src/',import.meta.url).pathname,load=n=>import(pathToFileURL(resolve(mod,n)).href);
const {createVehicle}=await load('vehicle.js'),{createSedan}=await load('sedan.js'),{createPresentation}=await load('presentation.js');
const r={protocol:'factory spawn x=0 z=53; 1.2 s feet off, then hold full gas until barrier, release on contact; sample 60 Hz render with control tick 120 Hz, same player entrypoint models; no synthetic impulse.',res:{w:960,h:540}},
 car=createVehicle({x:0,z:53}),display=createPresentation(car),m=createSedan(new T.Scene(),display.view),camera=new T.PerspectiveCamera(65,960/540,.025,380),g=m.group.getObjectByName('recessed analogue binnacle / dial');
let baseline,hit=-1,maxApproach=0,samples=0;let pre=0,during=0,after=0,offPre=0,offDuring=0;
g.geometry.computeBoundingBox();const faceCenter=g.geometry.boundingBox.getCenter(new T.Vector3());
const pos=new T.Vector3(),aim=new T.Vector3(),pp=()=>{const f=m.cockpitFrame();camera.position.copy(f.eye);camera.up.copy(f.up);camera.lookAt(aim.copy(f.eye).add(f.forward));camera.updateMatrixWorld(true);m.group.updateMatrixWorld(true);pos.copy(faceCenter).applyMatrix4(g.matrixWorld).project(camera);return [(pos.x+1)*480,(1-pos.y)*270];};
for(let i=0;i<1900;i++){
 display.beforeStep();car.step(1/120,i>=144&&hit<0?{throttle:1}:{});if(i%2!==0)continue;display.sample(1);m.update(1/60);const pt=pp(),off=car.driverOffset?.length?.()||0,te=car.telemetry();
 if(i===142){baseline=pt; r.atRest=pt;}if(i<144)continue;
 const d=Math.hypot(pt[0]-baseline[0],pt[1]-baseline[1]);
 if(hit<0){maxApproach=Math.max(maxApproach,te.kmh);if(te.frontCrushCm>2.8&&te.z<1.6){hit=i;r.hitSimS=i/120;r.hitCrushCm=te.frontCrushCm;}}
 if(hit<0){pre=Math.max(pre,d);offPre=Math.max(offPre,off);}else if(i-hit<96){if(d>during){during=d;r.maxDuring={t:(i-hit)/120,pt,offCm:off*100,crushCm:te.frontCrushCm};}offDuring=Math.max(offDuring,off);}else{after=Math.max(after,d);}
 samples++;if(hit>=0&&i-hit>192){r.after={projected:pt,offCm:off*100,crushCm:te.frontCrushCm,guardCount:car.sim.stats().guardHits};break;}
}
r.peakApproachKmh=maxApproach;r.deltaDialScreenPx={preImpact:pre,first800ms:during,tail:after};r.peakHeadTravelCm={pre:100*offPre,first800ms:100*offDuring};r.samples=samples;
console.log(JSON.stringify(r,null,2));m.dispose();if(hit<0)process.exitCode=2;
