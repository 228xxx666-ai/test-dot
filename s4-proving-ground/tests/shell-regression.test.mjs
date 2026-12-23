import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectShell} from './shell-regression.mjs';

test('panels stay seated in normal use and preserve their own changed shape in a crash',async t=>{
 const result=await inspectShell();
 for(const criterion of result.checks)await t.test(criterion.name,()=>assert.ok(criterion.pass,criterion.name));
});
