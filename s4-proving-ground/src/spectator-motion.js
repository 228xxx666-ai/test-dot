// Free-camera coordinates use the same axes and yaw as the physical S4:
// a yaw of zero faces -Z. Pitch changes the view, not the footprint on the ground.
const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
const finite=(v,f=0)=>Number.isFinite(v)?v:f;
const RADIUS=.18, CLEARANCE=.36, TOP=120, MAX_PITCH=Math.PI*.489;
export const FLY_SPEED=9.5, FLY_BOOST=31;

function flightBounds(world){
  const walls=(world.boxes||[]).filter(b=>b.type==='perimeter');
  const end=walls.filter(b=>b.w>b.d).sort((a,b)=>a.z-b.z);
  const side=walls.filter(b=>b.w<b.d).sort((a,b)=>a.x-b.x);
  return Object.freeze({
    xMin:side.length>=2?side[0].maxX+RADIUS+.02:-108,
    xMax:side.length>=2?side[side.length-1].minX-RADIUS-.02:108,
    zMin:end.length>=2?end[0].maxZ+RADIUS+.02:-128,
    zMax:end.length>=2?end[end.length-1].minZ-RADIUS-.02:110,
    ceiling:TOP,clearance:CLEARANCE
  });
}

export function createFlightMotion(world){
  const bounds=flightBounds(world);
  const pose={x:0,y:4,z:55,yaw:0,pitch:-.16};
  const floor=(x,z)=>finite(world.height(x,z));
  // Position queries only: looking at a moving glazing rig cannot advance it,
  // impart an impulse, or change any other part of the driving simulation.
  function constrain(x,y,z){
    for(let i=0;i<4;i++){
      x=clamp(x,bounds.xMin,bounds.xMax);z=clamp(z,bounds.zMin,bounds.zMax);
      y=clamp(y,floor(x,z)+CLEARANCE,TOP);
      const h=world.contact?.(x,y,z,RADIUS);
      if(!h||!(h.depth>0)||i===3)break;
      x+=h.nx*(h.depth+.0001);y+=h.ny*(h.depth+.0001);z+=h.nz*(h.depth+.0001);
    }
    pose.x=x;pose.y=y;pose.z=z;
  }
  function begin(position,direction){
    constrain(finite(position?.x,pose.x),finite(position?.y,pose.y),finite(position?.z,pose.z));
    const dx=finite(direction?.x),dy=finite(direction?.y),dz=finite(direction?.z),h=Math.hypot(dx,dz);
    if(h>1e-6)pose.yaw=Math.atan2(-dx,-dz);
    if(h+Math.abs(dy)>1e-6)pose.pitch=clamp(Math.atan2(dy,h),-MAX_PITCH,MAX_PITCH);
  }
  function step(dt,i){
    const touch=!!i.touch;
    const turn=finite(i.lookX)*(touch?.0059:.00375);
    if(turn)pose.yaw=Math.atan2(Math.sin(pose.yaw-turn),Math.cos(pose.yaw-turn));
    pose.pitch=clamp(pose.pitch-finite(i.lookY)*(touch?.00535:.0035),-MAX_PITCH,MAX_PITCH);
    const f=clamp(finite(i.forward),-1,1),s=clamp(finite(i.strafe),-1,1),u=clamp(finite(i.lift),-1,1);
    const n=Math.hypot(f,s,u),len=clamp(finite(dt),0,.1)*(i.boost?FLY_BOOST:FLY_SPEED)/Math.max(1,n);
    if(!n||!len)return;
    const c=Math.cos(pose.yaw),a=Math.sin(pose.yaw),dx=(s*c-f*a)*len,dy=u*len,dz=(-f*c-s*a)*len;
    // Small sensor steps also catch the thin stationary rig uprights during a
    // boosted flight on a slow frame. No casts or position work while idle.
    const steps=Math.max(1,Math.ceil(n*len/.23));
    for(let j=0;j<steps;j++)constrain(pose.x+dx/steps,pose.y+dy/steps,pose.z+dz/steps);
  }
  function spawnPose(){
    // Exactly below the observer, never an aim ray or a nearest free station.
    // Fleet validation independently checks the *entire* oriented footprint.
    return {x:pose.x,y:floor(pose.x,pose.z),z:pose.z,yaw:pose.yaw};
  }
  return {pose,bounds,begin,step,spawnPose};
}
