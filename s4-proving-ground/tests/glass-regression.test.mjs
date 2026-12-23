import {test} from 'node:test';import assert from 'node:assert/strict';import {inspectGlass} from './glass-regression.mjs';
test('six locally loaded game windows, actual mesh and SVG, with isolated body control',async t=>{const r=inspectGlass();for(const q of r.checks)await t.test(q.name,()=>assert.ok(q.pass));});
