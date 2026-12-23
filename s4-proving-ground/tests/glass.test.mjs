import test from 'node:test';
import assert from 'node:assert/strict';
import {createVehicle} from '../src/vehicle.js';
import {createStructure} from '../src/structure.js';
import {createGlass,PANES} from '../src/glass.js';
import {createWorld} from '../src/world.js';

const plane=()=>({height:()=>0,normal:()=>({x:0,y:1,z:0}),grip:()=>1,contact:()=>null});
function run(c,n,input={}){for(let i=0;i<n;i++)c.step(1/120,input);}
const allIntact=g=>PANES.every(id=>!g.panes[id].open&&g.panes[id].stage===0);
function contactPane(id,speed,uv=[.79,.52]){
 const w=plane();w.height=()=>-50;
 const c=createVehicle({world:w,x:0,z:0,y:.01}),s=c.sim,g=c.glass;
 s.gravity=0;const [u,v]=uv,o=g.point(id,u,v);
 const normal=id==='front'?[0,0,-1]:id==='rear'?[0,0,1]:id.endsWith('L')?[-1,0,0]:[1,0,0];
 const R=.077,ball={x:o.x+normal[0]*(.26+R),y:o.y,z:o.z+normal[2]*(.26+R)};
 w.contact=(x,y,z,r)=>{
    const a=x-ball.x,b=y-ball.y,c=z-ball.z,d=Math.hypot(a,b,c);
    return d<R+r&&d>1e-8?{nx:a/d,ny:b/d,nz:c/d,depth:R+r-d}:null;
 };
 // Constant initial velocity applies to the car, not to an arbitrary fracture
 // state or "damage" method. The former pane face must touch a real collider.
 s.setVelocity(speed*normal[0],0,speed*normal[2]);
 for(let i=0;i<180&&!g.events.some(e=>e.pane===id);i++)c.step(1/120,{});
 w.contact=()=>null;w.height=()=>0;s.gravity=9.81;
 run(c,160);return c;
}
test('quiet road, 40 km/h brake, and 15 cm asymmetric test lane do not break any window',()=>{
 for(const mode of ['brake','ripple']){const c=createVehicle({world:mode==='brake'?plane():createWorld(),x:mode==='brake'?0:30,z:mode==='brake'?0:48,y:.002});
  run(c,200,{brake:.68});assert.ok(allIntact(c.glass));
  if(mode==='ripple'){for(let i=0;i<1680&&c.pose().z>0;i++)c.step(1/120,{throttle:.6});assert.ok(c.pose().z<=0);}
  else{for(let i=0;i<2400&&c.telemetry().kmh<40;i++)c.step(1/120,{throttle:1});assert.ok(c.telemetry().kmh>=40);run(c,220,{brake:1});}
  assert.ok(allIntact(c.glass),mode);assert.equal(c.glass.serial,0);assert.equal(c.sim.stats().guardHits,0);
 }
});
test('small elastic bend, local fracture and retained laminate are distinguished by a force on the actual centre pane mass',()=>{
 for(const [force,stage] of [[300,0],[1000,1],[2250,2]]){
  const sim=createStructure({gravity:0}),g=createGlass(sim),p=g.panes.front,n=sim.parts.glassFront.nodes[4];
  for(let i=0;i<38;i++)sim.step(1/120,{height:()=>-1e4},()=>sim.applyForce(n,0,-force*.7,force*.65));
  assert.equal(p.stage,stage);assert.equal(p.open,false);assert.equal(sim.parts.glassFront.detached,false);
  assert.ok(PANES.every(id=>id==='front'||g.panes[id].stage===0),'unloaded lights remain undamaged');
  if(stage){assert.ok(p.hits.length&&p.hits[0].reason==='sheet-bend');}
 }
});
test('each of six isolated true point contacts affects only its own window, at the incoming UV',()=>{
 for(let i=0;i<PANES.length;i++){
  const id=PANES[i],uv=i%2?[.21,.52]:[.79,.52],c=contactPane(id,8,uv),g=c.glass,p=g.panes[id],s=c.sim;
  assert.ok(PANES.every(k=>k===id||g.panes[k].stage===0),id);
  const hits=g.events.filter(e=>e.pane===id);assert.deepEqual(hits.map(e=>e.type),id==='front'?['crack','craze']:['crack','shatter','eject']);
  assert.ok(Math.abs(hits[0].u-uv[0])<.10&&Math.abs(hits[0].v-uv[1])<.10,id+' source tracks probe point');
  assert.ok(hits.every((e,j)=>e.serial===j+1&&e.power>=0&&e.power<=1));assert.ok(p.hits.length>0);
  assert.equal(p.open,id!=='front');if(id==='rear')assert.ok(s.parts.glassRear.detached);if(!p.winds)assert.ok(!s.parts[p.hostName].detached,'broken window is not a lost door');
  c.reset({x:4,z:28,yaw:.7});assert.equal(g.serial,0);assert.ok(allIntact(g));assert.ok(!g.events.length&&PANES.every(k=>g.panes[k].hits.length===0));assert.equal(s.stats().broken,0);
 }
});
test('small contact chips a side pane but leaves the opening closed and its door intact',()=>{
 const c=contactPane('FL',2.8),p=c.glass.panes.FL;
 assert.deepEqual(c.glass.events.map(e=>e.type),['crack']);assert.ok(!p.open&&!c.sim.parts.doorFL.detached);assert.equal(p.stage,1);
});

test('moving pendulum uses relative normal velocity and the shared effective mass for a real node',()=>{
 const s=createStructure({gravity:0}),i=s.addNode({part:'instrument',mass:2,x:12,y:5,z:0,radius:.02}),n=s.nodes[i];
 n.vz=-3;let headV=1,delivered=0,inputDepth=0,rawZ=0;
 const w={height:()=>-1e4,contact(x,y,z,r,p){if(p!==n)return null;rawZ=z;inputDepth=.012;
  return {nx:0,ny:0,nz:1,depth:inputDepth,restitution:0,mu:0,invMassN:1/3,normalSpeed:headV,
    react(j){delivered+=j;headV-=j/3;}};
 }};
 s.step(1/960,w);
 assert.ok(Math.abs(delivered-4.8)<1e-10);
 assert.ok(Math.abs(n.vz-headV)<1e-10);assert.ok(Math.abs(2*n.vz+3*headV-(-6+3))<1e-10);
 assert.ok(Math.abs(n.z-(rawZ+inputDepth*.6))<1e-12,'node gets only its share of positional correction');
});
test('a contact face moving with the window does not inject a fake impact; a stopped head takes the opposite impulse',()=>{
 const s=createStructure({gravity:0}),g=createGlass(s);s.setVelocity(-5,0,0);
 const o=g.point('FL',.50,.52);let headV=-5,J=0,probeCount=0;
 const w={height:()=>-1e4,contact(x,y,z,r,p){if(p?.tag!=='glass-surface'||p.part!=='doorFL'||Math.abs(o.y-y)>.025||Math.abs(o.z-z)>.025)return null;
  probeCount++;return {nx:1,ny:0,nz:0,depth:.019,normalSpeed:headV,invMassN:.20,react(j){J+=j;headV-=j*.20;}};
 }};
 // The fixture initially tracks alongside the vehicle with equal velocity.
 for(let i=0;i<5;i++)s.step(1/120,w);
 assert.ok(probeCount>=5);assert.equal(J,0);assert.ok(allIntact(g));
 headV=0;s.step(1/120,w);assert.ok(J>0&&headV<0);assert.ok(g.panes.FL.stage>0);assert.ok(PANES.every(id=>id==='FL'||g.panes[id].stage===0));
});
