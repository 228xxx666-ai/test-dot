import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene } from 'three';
import { createCity } from '../src/city.js';
import { START, BOUNDS, clear } from '../src/sim.js';

// The sign atlas is the only bit of createCity requiring a browser.
// Obstacles and destinations, including their random seeded placements, are real.
function buildMap(){
  const previous = Object.getOwnPropertyDescriptor(globalThis,'document');
  const paint = {fillRect(){},strokeRect(){},fillText(){}};
  Object.defineProperty(globalThis,'document',{configurable:true,value:{
    createElement(tag){
      assert.equal(tag,'canvas');
      return {getContext(type){assert.equal(type,'2d');return paint;}};
    },
  }});
  try {return createCity(new Scene());}
  finally {
    if(previous)Object.defineProperty(globalThis,'document',previous);
    else delete globalThis.document;
  }
}
const {obstacles,stops}=buildMap();
const STEP=.50, MIN=-Math.ceil(BOUNDS), N=Math.round(-2*MIN/STEP)+1;
const off=(ix,iz)=>iz*N+ix;
const at=i=>MIN+i*STEP;
const snap=n=>Math.round((n-MIN)/STEP);
const pickupRadius=2.65;

function raster(radius){
  const grid=new Uint8Array(N*N);
  // A continuous path, not just free samples: every point on a horizontal or
  // vertical STEP-long edge lies within STEP/2 of one checked endpoint. The
  // additional clearance prevents jumping a thin barrier or clipping a corner.
  const sweptRadius=radius+STEP/2+.001;
  for(let iz=0;iz<N;iz++) for(let ix=0;ix<N;ix++){
    grid[off(ix,iz)]=Number(clear(at(ix),at(iz),sweptRadius,obstacles));
  }
  return grid;
}
function flood(grid,from){
  const distance=new Int32Array(N*N).fill(-1),q=new Int32Array(N*N);
  let head=0,tail=0;assert.equal(grid[from],1,'route must begin in free space');
  q[tail++]=from;distance[from]=0;
  while(head<tail){
    const i=q[head++],x=i%N,z=(i/N)|0;
    const add=(j)=>{if(grid[j]&&distance[j]===-1){distance[j]=distance[i]+1;q[tail++]=j;}};
    if(x>0)add(i-1);if(x+1<N)add(i+1);if(z>0)add(i-N);if(z+1<N)add(i+N);
  }
  return distance;
}
function targetCell(stop,distance){
  let best=-1,bestD=Infinity;
  for(let iz=Math.max(0,snap(stop.z)-6);iz<=Math.min(N-1,snap(stop.z)+6);iz++){
    for(let ix=Math.max(0,snap(stop.x)-6);ix<=Math.min(N-1,snap(stop.x)+6);ix++){
      const i=off(ix,iz),d=Math.hypot(at(ix)-stop.x,at(iz)-stop.z);
      if(distance[i]<0||d>=pickupRadius-.005)continue;
      if(d<bestD||(d===bestD&&distance[i]<distance[best])){best=i;bestD=d;}
    }
  }
  return {i:best,offset:bestD};
}
test('real city has six unique postcard stops and actual colliders',()=>{
  assert.equal(stops.length,6);
  assert.equal(new Set(stops.map(s=>s.name)).size,stops.length);
  assert.ok(obstacles.length>30);
  for(const s of stops)assert.ok(Number.isFinite(s.x)&&Number.isFinite(s.z), s.name);
});
for(const [mode,radius] of [['on foot',.37],['on a bicycle',.55]]){
  test('connected route from spawn through all six deliveries '+mode,t=>{
    assert.equal(at(snap(START.x)),START.x);assert.equal(at(snap(START.z)),START.z);
    const grid=raster(radius);let here=off(snap(START.x),snap(START.z));
    const legs=[];let total=0;
    for(const stop of stops){
      const distances=flood(grid,here),next=targetCell(stop,distances);
      assert.notEqual(next.i,-1,'unreachable stop: '+stop.name);
      const metres=distances[next.i]*STEP;total+=metres;
      legs.push(stop.name+': '+metres+' m ('+Number(next.offset.toFixed(2))+' m from centre)');
      here=next.i;
    }
    t.diagnostic(legs.join('; ')+'; whole grid route '+total+' m');
  });
}
