// Cross-trim physical release witness. It deliberately does not know the wheel,
// body or camera implementation. No initial speed, slip, yaw or angular clamps.
// A flat surface isolates an untripped turn from a legitimate kerb/obstacle trip.
// node tests/r9-trim-matrix.mjs --root . --out /tmp/trim.json [--gate]
import {resolve} from 'node:path';import {pathToFileURL} from 'node:url';
import {writeFile} from 'node:fs/promises';import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
const args=process.argv.slice(2),pick=(k,d)=>args.includes(k)?args[args.indexOf(k)+1]:d;
const root=resolve(pick('--root','.')),entry=key=>pathToFileURL(resolve(root,'src',key+'.js')).href;
const [{createVehicle},{createPedals},{SURFACES}]=await Promise.all(['vehicle','pedals','surfaces'].map(k=>import(entry(k))));
const dt=1/120,deg=180/Math.PI,rounded=x=>+x.toFixed(3),world={height:()=>0,normal:()=>({x:0,y:1,z:0}),surface:()=>SURFACES.dry,contact:()=>null};
const file=pick('--out',null),only=pick('--case',null),out={version:JSON.parse(await readFile(resolve(root,'package.json'),'utf8')).version,protocol:'dry-level-turn-55-v1',solverDtSeconds:dt,
  start:'2 s settle, pedal acceleration to 55 km/h; flat, dry, no obstacles',input:'65% rack request; 30% gas; 3 simulated seconds. Alternate direction by trim.',
  gates:'Entry 55±1 km/h, >20° actual course change, peak inclination <30°, no broken members or numerical guard. Does not certify reality.',
  harnessSHA256:createHash('sha256').update(await readFile(new URL(import.meta.url))).digest('hex'),rows:[]};let idx=0;
for(const drive of ['fwd','rwd','awd'])for(const engine of ['touring','sport','turbo'])for(const tyres of ['road','drift']){
 const key=[drive,engine,tyres].join('-'),sgn=(idx++%4<2?1:-1);if(only&&only!==key)continue;
 const c=createVehicle({world,config:{drive,engine,tyres},x:0,z:0}),pad=createPedals(),spd=()=>Math.hypot(c.pose().velocity.x,c.pose().velocity.z),
 doStep=(throttle=0,steer=0)=>c.step(dt,pad.update(dt,{throttle,steer},c.gear.forwardSpeed,c.gear.gear,spd()));
 for(let t=0;t<240;t++)doStep();let accel=0;while(spd()*3.6<55&&accel++<2400)doStep(1);const entryKmh=spd()*3.6,p0=c.pose(),course0=Math.atan2(p0.velocity.x,-p0.velocity.z),y0=Math.atan2(p0.forward.x,-p0.forward.z);
 let maxTilt=0,twoWheel=0,cur=0,maxCourse=0,maxYaw=0;const severity=[];
 for(let i=0;i<360;i++){doStep(.30,.65*sgn);const p=c.pose(),tilt=deg*Math.acos(Math.max(-1,Math.min(1,p.up.y))),v=spd(),angle=(to,from)=>Math.abs(Math.atan2(Math.sin(to-from),Math.cos(to-from)))*deg;
   maxTilt=Math.max(maxTilt,tilt);cur=c.gear.wheels.filter(w=>w.roadLoad>100).length<=2?cur+1:0;twoWheel=Math.max(twoWheel,cur);
   if(v>3)maxCourse=Math.max(maxCourse,angle(Math.atan2(p.velocity.x,-p.velocity.z),course0));maxYaw=Math.max(maxYaw,angle(Math.atan2(p.forward.x,-p.forward.z),y0));
   if(i%30===29)severity.push(rounded(tilt));
 }
 const e=c.sim.stats(),r={drive,engine,tyres,steerSign:sgn,entryKmh:rounded(entryKmh),exitKmh:rounded(spd()*3.6),peakTiltDeg:rounded(maxTilt),maxCourseChangeDeg:rounded(maxCourse),maxBodyHeadingChangeDeg:rounded(maxYaw),longestTwoWheelS:rounded(twoWheel*dt),tiltQuarterSecondsDeg:severity,broken:e.broken,guardHits:e.guardHits};r.pass=Math.abs(entryKmh-55)<1&&maxTilt<30&&maxCourse>20&&e.broken===0&&e.guardHits===0;out.rows.push(r);if(file)await writeFile(file,JSON.stringify(out,null,2)+'\n');console.log(key,r.peakTiltDeg,r.maxCourseChangeDeg,r.broken,r.pass?'PASS':'FAIL');
}
if(!only&&out.rows.length!==18)throw Error('Missing trim');if(args.includes('--gate')&&!out.rows.every(r=>r.pass))process.exitCode=1;
