import test from 'node:test';
import assert from 'node:assert/strict';
import {createStructure} from '../src/structure.js';
import {createRunningGear} from '../src/running-gear.js';
import {createPedals} from '../src/pedals.js';
import {createLighting} from '../src/lighting.js';

const keys=['FL','FR','RL','RR'];
function setup(){
 const sim=createStructure(),gear=createRunningGear(sim),controls={steer:0,throttle:0,brake:0,handbrake:0,reverse:false};
 return {sim,gear,controls,L:createLighting(sim,gear,controls)};
}
const active=(s,field)=>keys.filter(k=>s.on[k][field]);
test('independent lamp circuits: off, parking and plate, dipped, high, off; stops and hazards do not need headlights',()=>{
 const {sim,gear,controls,L}=setup(),s=L.state;
 assert.deepEqual(s.working,{FL:true,FR:true,RL:true,RR:true});
 assert.equal(s.mode,'off');assert.deepEqual(active(s,'marker'),[]);assert.ok(!s.plate&&!s.phase);
 L.cycle();assert.equal(s.mode,'parking');assert.deepEqual(active(s,'marker'),keys);assert.deepEqual(active(s,'beam'),[]);assert.ok(s.plate);
 L.cycle();assert.equal(s.mode,'low');assert.deepEqual(active(s,'beam'),['FL','FR']);assert.deepEqual(active(s,'high'),[]);
 L.cycle();assert.equal(s.mode,'high');assert.deepEqual(active(s,'high'),['FL','FR']);assert.ok(s.on.RL.marker&&s.on.FL.beam);
 L.cycle();assert.equal(s.mode,'off');assert.deepEqual(active(s,'marker'),[]);
 controls.brake=.50;L.step(.01);assert.ok(!s.tail&&s.centerStop);assert.deepEqual(active(s,'stop'),['RL','RR']);
 controls.brake=0;controls.handbrake=1;L.step(.01);assert.deepEqual(active(s,'stop'),[]);
 gear.gear=-1;L.step(.01);assert.deepEqual(active(s,'reverse'),['RL','RR']);assert.ok(!s.brake);
 for(const i of sim.parts.engine.mounts)sim.breakBeam(i);L.step(.01);
 assert.deepEqual(active(s,'reverse'),[]);controls.brake=.28;L.hazards();assert.deepEqual(active(s,'indicator'),keys);assert.ok(s.on.RR.stop);
});
test('single physical flasher, hazards preserve stalk position, change of side starts on; phase independent of frame rate',()=>{
 const {L}=setup(),s=L.state;L.signal('left');
 assert.deepEqual(active(s,'indicator'),['FL','RL']);L.step(.36);assert.deepEqual(active(s,'indicator'),[]);
 L.hazards();assert.equal(s.turn,'left');assert.deepEqual(active(s,'indicator'),keys);
 L.step(.20);L.signal('right');L.step(.16);assert.equal(s.turn,'right');assert.deepEqual(active(s,'indicator'),[]);
 L.step(.35);assert.deepEqual(active(s,'indicator'),keys);
 L.hazards();assert.deepEqual(active(s,'indicator'),['FR','RR']);L.signal('right');assert.equal(s.turn,'off');assert.equal(s.phase,false);
 L.signal('left');let rise=0,prev=s.phase;for(let i=0;i<7000;i++){L.step(.001);if(s.phase&&!prev)rise++;prev=s.phase;}
 assert.equal(rise,10,'ten synchronous flashes in seven simulated seconds');
 const finish=s.phase;L.signal('left');L.signal('left');for(let i=0;i<210;i++)L.step(1/30);
 assert.equal(s.phase,finish);L.hazards();assert.deepEqual(active(s,'indicator'),keys);
});
test('self-cancelling stalk follows physical steering rack through a turn, not input or timer; hazards never auto-cancel',()=>{
 const {L,gear,controls}=setup(),s=L.state;L.signal('left');
 controls.steer=-1;L.step(45);assert.equal(s.turn,'left');
 gear.steerRack=.12;L.step(.02);gear.steerRack=0;L.step(.02);assert.equal(s.turn,'left');
 gear.steerRack=-.11;L.step(.02);gear.steerRack=-.044;L.step(.02);assert.equal(s.turn,'left');
 gear.steerRack=-.010;L.step(.02);assert.equal(s.turn,'off');
 L.signal('right');L.hazards();gear.steerRack=.22;L.step(.1);gear.steerRack=0;L.step(.2);
 assert.ok(s.hazard);L.hazards();assert.equal(s.turn,'right');
 gear.steerRack=.16;L.step(.02);gear.steerRack=.009;L.step(.02);assert.equal(s.turn,'off');
});
test('real local housing links disable only the affected socket; an unrelated dent or one broken lens rail does not; repair is not a global kill',()=>{
 const {sim,L,controls}=setup(),s=L.state;L.setMode('high');controls.brake=.7;L.hazards();
 // Lose front bumper separately: headlamps are supported by local front structures.
 for(const i of sim.parts.frontBumper.mounts)sim.breakBeam(i);
 assert.ok(sim.parts.frontBumper.detached);L.step(0);assert.deepEqual(active(s,'high'),['FL','FR']);
 // Break just one outer lens edge (not a socket wire): assembly still works.
 const fl=sim.parts.lampFL,socket=fl.nodes.at(-1),interior=sim.beams.flatMap((b,i)=>b.part==='lampFL'&&b.kind==='panel'?[i]:[]);
 const first=interior.find(i=>sim.beams[i].a!==socket&&sim.beams[i].b!==socket);
 sim.breakBeam(first);L.step(0);assert.ok(s.on.FL.beam);
 // Detached feed carrier on the same real housing, still bolted to the car.
 for(const i of interior){const b=sim.beams[i];if(b.a===socket||b.b===socket)sim.breakBeam(i);}
 assert.equal(fl.detached,false);L.step(0);
 assert.deepEqual(s.working,{FL:false,FR:true,RL:true,RR:true});assert.deepEqual(active(s,'indicator'),['FR','RL','RR']);
 L.repair();assert.equal(s.working.FL,false,'switch reset is not a structural repair');
 assert.ok(s.on.FR.high&&s.on.RR.stop);
 // Actual repair of the simulated structure restores only the lamps that were lost.
 sim.reset();L.repair();assert.equal(s.mode,'high');assert.deepEqual(active(s,'high'),['FL','FR']);assert.deepEqual(s.working,{FL:true,FR:true,RL:true,RR:true});
 // Independent rear mount and deck-lid plate illumination.
 for(const i of sim.parts.lampRR.mounts)sim.breakBeam(i);
 for(const i of sim.parts.trunk.mounts)sim.breakBeam(i);
 L.step(0);assert.ok(!s.on.RR.stop&&s.on.RL.stop&&s.centerStop&&!s.plate);
 assert.deepEqual(s.working,{FL:true,FR:true,RL:true,RR:false});assert.deepEqual(active(s,'beam'),['FL','FR']);
});
test('complete two-pedal drive: forward S lights brake red before white R; backwards S lights only reverse; W brakes before shifting forward',()=>{
 const {sim,gear,controls,L}=setup(),s=L.state,pedals=createPedals(),dt=1/120,u={height:()=>0,grip:()=>1};
 const tick=(throttle,brake)=>{const vel=sim.pose().velocity;
  Object.assign(controls,pedals.update(dt,{steer:0,throttle,brake},gear.forwardSpeed,gear.gear,Math.hypot(vel.x,vel.z)));
  sim.step(dt,u,(_,h,w)=>gear.step(h,controls,w));L.step(dt);
 };
 for(let i=0;i<240;i++)tick(0,0);
 for(let i=0;i<400&&gear.forwardSpeed<6;i++)tick(1,0);
 assert.ok(gear.forwardSpeed>5&&gear.gear>0);assert.ok(!s.brake&&!s.reverse);
 let forwardBraking=false,backwards=false,backwardsBraking=false,forwardAgain=false;
 for(let i=0;i<1500;i++){tick(0,1);
  if(gear.forwardSpeed>1&&gear.gear>0){assert.ok(s.on.RL.stop&&!s.on.RL.reverse);forwardBraking=true;}
  if(gear.forwardSpeed< -2&&gear.gear<0){assert.ok(s.on.RR.reverse&&!s.on.RR.stop&&!s.centerStop);backwards=true;break;}
 }
 for(let i=0;i<1500;i++){tick(1,0);
  if(gear.forwardSpeed< -1&&gear.gear<0){assert.ok(s.on.RR.stop&&s.on.RR.reverse);backwardsBraking=true;}
  if(gear.forwardSpeed>2&&gear.gear>0){assert.ok(!s.on.RR.reverse&&!s.on.RR.stop);forwardAgain=true;break;}
 }
 assert.ok(forwardBraking&&backwards&&backwardsBraking&&forwardAgain);assert.equal(sim.stats().guardHits,0);
});
