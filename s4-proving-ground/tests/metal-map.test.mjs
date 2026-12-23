import {armPull} from './r5-structure-fixture.mjs';
import {test} from 'node:test';import assert from 'node:assert/strict';
import {createWorld,stationStart} from '../src/world.js';import {createVehicle} from '../src/vehicle.js';import {damageSVG} from './damage-svg-harness.mjs';
function frontendRun(n){const world=createWorld(),c=createVehicle({world,...stationStart(0,n)});for(let i=0;i<70;i++)c.step(1/120,{brake:.68});let contact=false;const original=world.contact;
 world.contact=(...a)=>{const s=original(...a);if(s?.type==='impact')contact=true;return s;};
 const draw=damageSVG();const initial=draw(c.telemetry());let after=0;for(let i=0;i<2400&&after<100;i++){c.step(1/120,{throttle:contact?0:1});if(contact)after++;}
 assert.ok(contact&&after===100,'car under its own power struck the in-game barrier');
 const t=c.telemetry(),map=draw(t);
 return{c,t,map,initial};
}
test('real moderate barrier impact paints the corresponding crease and attached bumper, not untouched rear doors',()=>{
 const {c,t,map,initial}=frontendRun(0);
 assert.equal(c.sim.stats().guardHits,0);
 for(const k of ['hood','frontBumper']){
  assert.equal(initial[k].state,'intact');
  const irreversible=c.sim.beams.filter(b=>b.part===k&&b.yielded&&!b.broken&&Math.abs(b.rest-b.original)>.002);
  assert.ok(irreversible.length>4,k+' has physical permanent panel deformation');
  assert.equal(c.sim.parts[k].detached,false);
  assert.ok(t.partDamage[k].plastified>4);assert.equal(map[k].state,'damaged');
 }
 for(const k of ['doorRL','doorRR']){assert.equal(c.sim.beams.filter(b=>b.part===k&&b.yielded).length,0);
  assert.equal(t.partDamage[k].damage,0);assert.equal(map[k].state,'intact');}
 assert.ok(t.statusEvents.some(q=>['hood','frontBumper'].includes(q.part)&&q.level==='damage'));
});
test('a powered crash followed by local peel distinguishes the physically detached bumper and attached dented hood',()=>{
 const {c,t:direct,map:atWall}=frontendRun(1);
 assert.equal(direct.partDamage.frontBumper.detached,c.sim.parts.frontBumper.free);
 assert.equal(atWall.frontBumper.state,c.sim.parts.frontBumper.free?'missing':'damaged');
 const jaw=armPull(c);jaw.on=true;for(let i=0;i<75&&!c.sim.parts.frontBumper.free;i++)c.step(1/120,{});
 for(let i=0;i<14;i++)c.step(1/120,{});
 const t=c.telemetry(),map=damageSVG()(t);
 assert.equal(c.sim.stats().guardHits,0);assert.equal(c.sim.parts.frontBumper.detached,true);assert.equal(c.sim.parts.hood.detached,false);
 assert.equal(t.partDamage.frontBumper.detached,true);assert.equal(map.frontBumper.state,'missing');assert.equal(map.hood.state,'damaged');
 assert.ok(t.statusEvents.some(q=>q.part==='frontBumper'&&q.level==='critical'));
 const draw=damageSVG();c.reset({x:0,z:13,y:.002});const after=draw(c.telemetry());assert.equal(after.frontBumper.state,'intact');assert.equal(after.hood.state,'intact');
});
