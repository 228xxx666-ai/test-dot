import test from 'node:test';
import assert from 'node:assert/strict';
import {createStructure} from '../src/structure.js';
const empty={height:()=>-10},cut=(s,goal)=>{
 for(const [i,b] of s.beams.entries())if(s.nodes[b.a].part===s.nodes[b.b].part&&!b._pad&&goal(b))s.breakBeam(i);
};
test('bending strip cannot transmit forces through its torn parent; remote surviving strip remains active',()=>{
 const s=createStructure({gravity:0});s.step(1/960,empty);
 const front=s.folds.find(q=>q.part==='chassis'&&s.nodes[q.b].rz<-1.5&&q.materialEdges.length>0),rear=s.folds.find(q=>q.part==='chassis'&&s.nodes[q.b].rz>1.5);
 assert.ok(front&&rear&&!front.broken&&!rear.broken);
 for(const b of front.materialEdges[0])s.breakBeam(s.beams.indexOf(b));
 s.step(1/960,empty);
 assert.ok(front.broken);assert.match(front.breakReason,/support-strip-torn|material-island-separated/);assert.equal(front.forceN,0);assert.ok(!rear.broken);
 s.reset();s.step(1/960,empty);assert.ok(!front.broken&&!rear.broken);
});
test('a bracket loses the interpolation cell, not every other joint, when a receiver island tears away',()=>{
 const s=createStructure({gravity:0});s.step(1/960,empty);
 const q=s.sockets.find(q=>q.part==='trunk'&&q.legs),isolate=q.base[0].id,remote=s.sockets.find(q=>q.part==='hood'&&!q.base.some(n=>n.id===isolate));
 cut(s,b=>b.a===isolate||b.b===isolate);s.step(1/960,empty);
 assert.ok(q.off);assert.equal(q.breakReason,'receiver-material-separated');assert.ok(!remote.off);
 assert.notEqual(s.materialIslandByNode[isolate],s.materialIslandByNode[q.base[1].id]);assert.equal(s.stats().guardHits,0);
});
