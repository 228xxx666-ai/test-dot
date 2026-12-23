import {test} from 'node:test';
import assert from 'node:assert/strict';
import {paintTrial} from './panel-skin.mjs';

test('In a real 30 km/h wall test the rendered bumper retains a local crease while ATTACHED after the force is removed',()=>{
 const r=paintTrial({target:30}).report,b=r.parts.frontBumper,h=r.parts.hood;
 assert.ok(Math.abs(r.entryKmh-30)<1);assert.equal(r.guards,0);assert.equal(b.points,48);
 assert.equal(b.detached,false);assert.ok(b.afterRmsCm>1.3 && b.maxSingleDistanceChangeCm>4 && b.afterRmsRangeCm<.8);
 assert.equal(h.detached,false);assert.ok(h.afterRmsCm>2.5 && h.maxSingleDistanceChangeCm>8);
 assert.ok(r.parts.doorFL.afterRmsCm<.7 && r.parts.doorFR.afterRmsCm<.7,'undamaged area did not receive a global dent');
});
test('At 55 km/h the paint deforms under the wall; after retraction a physical peel can release the scarred cover',()=>{
 const r=paintTrial({target:55,pullAfter:true}).report,b=r.parts.frontBumper;
 assert.ok(Math.abs(r.entryKmh-55)<1);assert.equal(r.guards,0);assert.equal(b.detached,true);assert.ok(b.detachAtMs>35&&b.detachAtMs<1000);
 assert.ok(b.maxWhileAttachedCm>1.05);assert.ok(b.atDetachCm>1.15);assert.ok(b.afterRmsCm>1.15&&b.maxSingleDistanceChangeCm>4&&b.afterRmsRangeCm<.8);
});
