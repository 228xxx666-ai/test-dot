// The same W and S pedal state machine as the public entry, using createFleet.step
// throughout. No teleport, seeded speed, scripted damage, forced sleep, or repaired car.
// node tests/r7-contacts-phases.mjs /path/to/clean-R6-tree
import {createFleet} from '../src/fleet.js';import {createPedals} from '../src/pedals.js';
import {boxesOverlap} from '../src/fleet-contacts.js';import {resolve} from 'node:path';import {pathToFileURL} from 'node:url';
import {performance} from 'node:perf_hooks';import {createHash} from 'node:crypto';import {readFile} from 'node:fs/promises';import assert from 'node:assert/strict';
if(!process.argv[2])throw Error('Supply an untouched R6 source directory.');
const {createFleet:oldFleet}=await import(pathToFileURL(resolve(process.argv[2],'src/fleet.js'))),fleets=[oldFleet(),createFleet()],pedal=createPedals(),dt=1/120;
const stateDigest=f=>{const h=createHash('sha256');for(const e of f.entries){const c=e.car;
 const bytes=a=>h.update(Buffer.from(new Float64Array(a).buffer));
 for(const n of c.sim.nodes)bytes([n.x,n.y,n.z,n.vx,n.vy,n.vz]);
 for(const b of c.sim.beams)bytes([+b.broken,+b.yielded,b.rest]);
 h.update(JSON.stringify([e.sleeping,c.glass.summary(),c.sim.lastImpact,c.contacts.stats(),c.sim.stats()]));
}h.update(JSON.stringify(f.stats()));return h.digest('hex');};
function overlap(P,i,Q,j){return P[i]<=Q[j+1]&&P[i+1]>=Q[j]&&P[i+2]<=Q[j+3]&&P[i+3]>=Q[j+2]&&P[i+4]<=Q[j+5]&&P[i+5]>=Q[j+4];}
const bits=n=>{let k=0;while(n){n&=n-1;k++;}return k;};
// Out-of-band counters over the *exact buffers the most recent solve used*.
// Do not insert counter increments or allocations into the timed inner loop.
function workSets(f){
 const [a,b]=f.entries,o={pairs:0,faceSlots:0,faceRetained:0,faceExact:0,nodeSlots:0,nodeRetained:0,nodeExact:0};
 if(!a.skin||!b.skin||!boxesOverlap(a.bounds,b.bounds))return o;
 const s=a.skin,t=b.skin;
 function count(g,v,P,Q,L,isFace){
  const n=isFace?v.faces.length:v.points.length,at=isFace?v.facesAt:v.pointsAt,k=isFace?'face':'node';
  for(let pi=0,i=g.pointsAt;pi<g.points.length;pi++,i+=6){if(!overlap(P,i,Q,v.box))continue;
   o[k+'Slots']+=n;for(let w=0;w<L.words;w++)o[k+'Retained']+=bits(L.mask[pi*L.words+w]);
   for(let j=0;j<n;j++)if(overlap(P,i,Q,at+6*j))o[k+'Exact']++;
  }
 }
 for(const g of s.groups)for(const v of t.groups){if(g.open||v.open||!overlap(s.boxes,g.box,t.boxes,v.box))continue;
  const p=g.plans.get(v);assert.ok(p&&p.a===g.envelope&&p.b===v.envelope);o.pairs++;
  count(g,v,s.boxes,t.boxes,p.gv,true);count(v,g,t.boxes,s.boxes,p.vg,true);count(g,v,s.boxes,t.boxes,p.edges,false);
 }return o;
}
const now=()=>performance.now();
for(const f of fleets){const a=f.spawn({drive:'awd'},{x:-32,z:20}),b=f.spawn({}, {x:-32,z:12});f.select(a.id);
 for(let k=0;k<285;k++)f.step(dt,{});assert.ok(!a.sleeping&&b.sleeping);}
const raw=Object.create(null),points=[],digests=[],carWall=[0,0];let firstHit=-1,lastHit=-1,firstAwake=-1,lastJ=0;
for(const [o,f] of fleets.entries())for(const e of f.entries)for(const m of ['integrate','step']){
 const fn=e.car[m];e.car[m]=(...args)=>{const a=now();const r=fn(...args);carWall[o]+=now()-a;return r;};
}
for(let k=0;k<=720;k++){
 const c=fleets[0].active.car,pose=c.pose(),pedals=pedal.update(dt,firstHit>=0&&k-firstHit>=45?{brake:1}:{throttle:1},c.gear.forwardSpeed,c.gear.gear,Math.hypot(pose.velocity.x,pose.velocity.z));
 const measured=[];
 for(let q=0;q<2;q++){const o=(k+q)&1,f=fleets[o];carWall[o]=0;const at=now();f.step(dt,pedals);const full=now()-at;measured[o]=[full,full-carWall[o]];}
 const f=fleets[1],[a,b]=f.entries,n=f.stats().impulses,d=n-lastJ;lastJ=n;
 if(!b.sleeping&&firstAwake<0)firstAwake=k;
 if(d){if(firstHit<0)firstHit=k;lastHit=k;}
 const age=k-firstHit,overlap=boxesOverlap(a.bounds,b.bounds),phase=firstHit<0?'approach':age<15?'first_15_ticks':age<45?'pushing':overlap?'brake_and_reverse_while_near':'separated';
 (raw[phase]??=[]).push(measured);
 if(k===firstHit||firstHit>=0&&k===firstHit+30||k===720||k%60===0){
  const digest=stateDigest(f);assert.equal(digest,stateDigest(fleets[0]),'diverged on tick '+k);
  digests.push({k,digest});points.push({k,phase,deltaImpulses:d,bSleeping:b.sleeping,axisGapM:a.car.pose().z-b.car.pose().z,work:workSets(f)});
 }
}
const q=(xs,f)=>xs.sort((a,b)=>a-b)[Math.floor(xs.length*f)],summary={};
for(const [phase,rows] of Object.entries(raw)){summary[phase]={n:rows.length};
 for(const [o,release] of ['r6','r7'].entries())for(const [i,name] of ['Whole','OutsideCarIntegrators'].entries()){
  const times=rows.map(r=>r[o][i]);summary[phase][release+name]={p50:q(times,.5),p95:q(times,.95)};
 }
}
const end=fleets[1],s=end.stats(),damage=end.entries.map(e=>{const v=e.car.sim.stats();return {yielded:v.yielded,broken:v.broken,guards:v.guardHits,glass:e.car.glass.summary()};});
assert.ok(firstHit>firstAwake&&firstAwake>0&&lastHit<640&&damage.every(d=>d.guards===0));
const codeHash=createHash('sha256').update(await readFile(new URL('../src/fleet-contacts.js',import.meta.url))).digest('hex');
console.log(JSON.stringify({protocol:'R6->R7 actual fleet and pedals, 285 settling ticks then W from rest, S 45 ticks after first impact, through physical separation. Interleaved high-resolution monotonic wall milliseconds per 1/120 s; inner wrappers add timing overhead to both, shared-host tails are load-sensitive. Not display FPS.',codeHash,firstAwake,firstHit,lastHit,final:s,damage,summary,points,digests},null,2));
