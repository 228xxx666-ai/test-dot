import {test} from 'node:test';import assert from 'node:assert/strict';import {inspectRoad,roadChecks} from './road-regression.mjs';
test('measured tyre forces, four surfaces and timing of visible samples',async t=>{const r=await inspectRoad();for(const q of roadChecks(r))await t.test(q.name,()=>assert.ok(q.pass));});
