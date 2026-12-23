import {GLASS_STATIONS,createGlazingRigs} from './glass-rig.js';
import {sweepSphereSolid} from './r5-ccd.js';
import {SURFACES} from "./surfaces.js";
/** SI metres. The rendered geometry and physical collision map share this file. */
export const BAYS=[
 {name:'Barrier',subtitle:'Barrier',x:0,z:53,yaw:0},
 {name:'Suspension',subtitle:'Suspension',x:30,z:48,yaw:0},
 {name:'Free drive',subtitle:'Handling pad',x:-34,z:53,yaw:0},
 {name:'Glass',subtitle:'Glazing rig',x:44,z:43,yaw:0}
];
// Starting positions, not injected velocities. The centre of mass begins
// at rest at all three marks. Distances are rounded bumper-to-target gaps.
export const RUNUPS=Object.freeze([{mark:13,z:12.55},{mark:54,z:53},{mark:90,z:89.55}]);
// Material comes from where each wheel touches; choosing a pad changes only the start coordinates.
export const FREE_LANES=Object.freeze([{id:'dry',x:-34},{id:'wet',x:-22},{id:'gravel',x:-46},{id:'grass',x:-58}].map(Object.freeze));
export const APRON=Object.freeze({left:-66,right:66,back:94,front:-110});
export const GROUND_ZONES=Object.freeze([
 {id:'gravel',left:66,right:93,front:-71,back:73},{id:'gravel',left:-96,right:-66,front:-88,back:8},
 ...FREE_LANES.slice(1).map(l=>({id:l.id,left:l.x-5.45,right:l.x+5.45,front:-99,back:71}))
].map(Object.freeze));
const inside=(r,x,z)=>x>=r.left&&x<=r.right&&z>=r.front&&z<=r.back;
export function materialAt(x,z){for(const r of GROUND_ZONES)if(inside(r,x,z))return SURFACES[r.id];return inside(APRON,x,z)?SURFACES.dry:SURFACES.grass;}
export function stationStart(scenario=0,index=1,pad=0,glass=0){const b=BAYS[scenario]||BAYS[0];return scenario===0?{...b,z:(RUNUPS[index]||RUNUPS[1]).z}:scenario===2?{...b,x:(FREE_LANES[pad]||FREE_LANES[0]).x}:scenario===3?{...b,x:(GLASS_STATIONS[glass]||GLASS_STATIONS[0]).x}:{...b};}
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v)),sm=(a,b,x)=>{const u=clamp((x-a)/(b-a),0,1);return u*u*(3-2*u)};
const up=Object.freeze({x:0,y:1,z:0});
function terrainHeight(x,z){
 if(x<=20||x>=40||z>=37||z<=-48)return 0;
 const edge=sm(20,25,x)*sm(40,35,x);
 if(z>1){const u=35-z;
   const amp=sm(0,3.8,u)*sm(34,30,u)*(.071+.089*sm(4,26,u));
   const phase=sm(28.6,31.4,x)*2.02;
   return edge*amp*(.5-.5*Math.cos(u*(2*Math.PI/3.65)+phase));
 }
 if(z< -6){const u=-6-z;return edge*1.17*sm(0,13,u)*sm(42,27,u);}
 return 0;
}
const boxes=[
 {x:0,y:.825,z:-3.5,w:12.6,h:1.65,d:1.6,type:'impact',label:'BARRIER / 01'},
 {x:-46,y:.72,z:-46,w:7.8,h:1.44,d:2.0,type:'offset',label:'OFFSET / 02'},
 {x:7.6,y:1.5,z:-8.0,w:.68,h:3,d:.70,type:'sensor'},
 {x:75,y:4.7,z:4,w:19,h:9.4,d:58,type:'shed'},
 {x:76,y:3.1,z:58,w:21,h:6.2,d:22,type:'control'},
 {x:-81,y:3.4,z:-46,w:21,h:6.8,d:50,type:'shed'},
 {x:0,y:.76,z:-129,w:219,h:1.52,d:1.05,type:'perimeter'},
 {x:0,y:.76,z:111,w:219,h:1.52,d:1.05,type:'perimeter'},
 {x:109,y:.76,z:-9,w:1.05,h:1.52,d:241,type:'perimeter'},
 {x:-109,y:.76,z:-9,w:1.05,h:1.52,d:241,type:'perimeter'}
];
for(const s of GLASS_STATIONS)boxes.push({x:s.ballX+2.55,y:1.64,z:s.ballZ,w:.19,h:3.28,d:.20,type:'test-support'});
const shapes=boxes.map(b=>({...b,minX:b.x-b.w/2,maxX:b.x+b.w/2,minY:b.y-b.h/2,maxY:b.y+b.h/2,minZ:b.z-b.d/2,maxZ:b.z+b.d/2}));
// Conservative static xz tile lists: keep original index order in each list.
const TILE=8,MAX_R=1,MIN_X=-128,MIN_Z=-144,TX=32,TZ=36,bins=Array.from({length:TX*TZ},()=>[]);
const bx=x=>Math.floor((x-MIN_X)/TILE),bz=z=>Math.floor((z-MIN_Z)/TILE);
for(const a of shapes){const x0=Math.max(0,bx(a.minX-MAX_R)),x1=Math.min(TX-1,bx(a.maxX+MAX_R)),
 z0=Math.max(0,bz(a.minZ-MAX_R)),z1=Math.min(TZ-1,bz(a.maxZ+MAX_R));
 for(let z=z0;z<=z1;z++)for(let x=x0;x<=x1;x++)bins[z*TX+x].push(a);}
const no=[];function candidates(x,z,r){
 if(!(r<=MAX_R))return shapes;const X=bx(x),Z=bz(z);
 if(X<0||X>=TX||Z<0||Z>=TZ)return shapes; // oversized/external probes keep checked semantics
 return bins[Z*TX+X]||no;}
export function createWorld(){
 const rigs=createGlazingRigs();const pole={x:-19,z:-74,r:.42,h:3.7};
 function normal(x,z){
   if(x<19.98||x>40.02||z>37.02||z< -48.02)return up;
   const d=.025,dx=(terrainHeight(x+d,z)-terrainHeight(x-d,z))/(2*d),dz=(terrainHeight(x,z+d)-terrainHeight(x,z-d))/(2*d),n=1/Math.sqrt(1+dx*dx+dz*dz);
   return {x:-dx*n,y:n,z:-dz*n};
 }
 function contact(x,y,z,r){
  const moving=rigs.contact(x,y,z,r);if(moving)return moving;
  for(const a of candidates(x,z,r)){
   if(x<a.minX-r||x>a.maxX+r||y<a.minY-r||y>a.maxY+r||z<a.minZ-r||z>a.maxZ+r)continue;
   const dx=x-clamp(x,a.minX,a.maxX),dy=y-clamp(y,a.minY,a.maxY),dz=z-clamp(z,a.minZ,a.maxZ),d2=dx*dx+dy*dy+dz*dz;
   if(d2>=r*r)continue;
   if(d2>1e-14){const d=Math.sqrt(d2);return {nx:dx/d,ny:dy/d,nz:dz/d,depth:r-d,type:a.type};}
   let q=a.maxZ-z,nx=0,ny=0,nz=1;
   if(z-a.minZ<q){q=z-a.minZ;nz=-1;}
   if(a.maxX-x<q){q=a.maxX-x;nx=1;nz=0;}
   if(x-a.minX<q){q=x-a.minX;nx=-1;nz=0;}
   if(a.maxY-y<q){q=a.maxY-y;ny=1;nx=nz=0;}
   // At the base of grounded boxes, horizontal ejection avoids pushing through asphalt.
   return {nx,ny,nz,depth:r+q,type:a.type};
  }
  if(Math.abs(x-pole.x)<1.5+r&&Math.abs(z-pole.z)<1.5+r&&y<pole.h+r&&y>-r){
   const dx=x-pole.x,dz=z-pole.z,d=Math.hypot(dx,dz);if(d<pole.r+r){
    if(y>=pole.h-.02)return {nx:0,ny:1,nz:0,depth:pole.h+r-y,type:'pole'};
    return {nx:d>.000001?dx/d:0,ny:0,nz:d>.000001?dz/d:1,depth:pole.r+r-d,type:'pole'};
   }
  }
  return null;
 }
 function sweep(x,y,z,X,Y,Z,r){
  let h=rigs.sweep(x,y,z,X,Y,Z,r);
  for(const a of shapes){const q=sweepSphereSolid(x,y,z,X,Y,Z,r,a);if(q&&(!h||q.toi<h.toi))h=q;}
  const p=sweepSphereSolid(x,y,z,X,Y,Z,r,pole,true);return p&&(!h||p.toi<h.toi)?p:h;
 }
 return {sweep,rigs:rigs.heads,contactSpheres:rigs.heads,advance:rigs.advance,resetProps:rigs.reset,height:terrainHeight,normal,contact,surface:materialAt,grip(x,z){return materialAt(x,z).muStatic/SURFACES.dry.muStatic;},boxes:shapes,pole,bays:BAYS};
}
