import test from 'node:test';import assert from 'node:assert/strict';import {createWorld,BAYS} from '../src/world.js';
const w=createWorld();
test('flat launch pads with clear wheel and body positions',()=>{for(const t of BAYS){assert.equal(w.height(t.x,t.z),0);assert.equal(w.contact(t.x,.44,t.z,.32),null)}});
test('impact stand front face and oncoming normal',()=>{assert.equal(w.contact(0,.66,-2.5,.1),null);const c=w.contact(0,.66,-2.69,.06);assert.ok(Math.abs(c.nz-1)<1e-6&&c.depth>.048);assert.equal(w.contact(7,.5,-3,.1),null)});
test('lane surface valid: ripple / ramp / normals',()=>{let m=0,g=0;for(let z=-48;z<37;z+=.2){m=Math.max(m,w.height(30,z));const n=w.normal(30,z);assert.ok(Math.abs(Math.hypot(n.x,n.y,n.z)-1)<1e-8);g=Math.max(g,Math.abs(n.z))}assert.ok(m>1.1&&g>.08);assert.equal(w.height(0,14),0);assert.ok(w.grip(75,0)<w.grip(0,0))});
