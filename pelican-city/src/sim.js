/** Deterministic gameplay on the XZ plane. Player faces local -Z; yaw is in radians. */
export const BOUNDS=77.4, START={x:0,z:25,yaw:0};
export const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
export const approach=(v,t,d)=>v<t?Math.min(t,v+d):Math.max(t,v-d);
export const smooth=(v,t,k,dt)=>t+(v-t)*Math.exp(-k*dt);
export const angleDiff=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
export const angleEase=(a,b,k,dt)=>a+angleDiff(b,a)*(1-Math.exp(-k*dt));
export function clear(x,z,r,boxes) {
  if(Math.abs(x)>BOUNDS-r||Math.abs(z)>BOUNDS-r)return false;
  for(const b of boxes){
    if(x < b.minX-r || x > b.maxX+r || z < b.minZ-r || z > b.maxZ+r)continue;
    const dx=x-clamp(x,b.minX,b.maxX), dz=z-clamp(z,b.minZ,b.maxZ);
    if(dx*dx+dz*dz<r*r)return false;
  }
  return true;
}
// Signed distance outside an oriented car rectangle (positive outside).
// Compare with the last point so a yielding vehicle can never trap the player.
function trafficSdf(x,z,c) {
  const dx=x-c.x,dz=z-c.z,sn=Math.sin(c.yaw),cs=Math.cos(c.yaw);
  const a=Math.abs(dx*cs-dz*sn)-c.width*.46,b=Math.abs(dx*sn+dz*cs)-c.length*.47;
  return Math.hypot(Math.max(0,a),Math.max(0,b))+Math.min(Math.max(a,b),0);
}
export function createSim(boxes=[],stops=[],traffic=[]){
  const s={...START,bikeX:START.x,bikeZ:START.z,bikeYaw:0,speed:0,steer:0,riding:true,phase:0,ring:0,delivered:0,clock:0,finished:false,rideMetres:0,walkMetres:0,cooldown:0,boosting:false};
  const distBike=()=>Math.hypot(s.x-s.bikeX,s.z-s.bikeZ);
  function canMove(x,z,r){
    if(!clear(x,z,r,boxes))return false;
    for(const c of traffic){
      if(Math.abs(x-c.x)>4||Math.abs(z-c.z)>4)continue;
      const next=trafficSdf(x,z,c);if(next<r&&next+1e-6<trafficSdf(s.x,s.z,c))return false;
    }
    return true;
  }
  function reset(){
    if(!s.riding){s.x=s.bikeX;s.z=s.bikeZ;s.yaw=s.bikeYaw;s.riding=true;}
    else {Object.assign(s,START);s.bikeX=s.x;s.bikeZ=s.z;s.bikeYaw=s.yaw;}
    s.speed=0;s.steer=0;s.cooldown=0;
    if(s.finished){s.delivered=0;s.clock=0;s.finished=false;}
  }
  function toggle(){
    if(s.riding){
      // Try both sides, then the back. Never drop the bird inside a building.
      for(const [side,forward] of [[1.18,0],[-1.18,0],[.7,1.05],[-.7,1.05],[0,-1.55],[0,1.5],[.6,0],[-.6,0]]){
        const x=s.x+side*Math.cos(s.yaw)-forward*Math.sin(s.yaw),z=s.z-side*Math.sin(s.yaw)-forward*Math.cos(s.yaw);
        if(canMove(x,z,.37)){s.bikeX=s.x;s.bikeZ=s.z;s.bikeYaw=s.yaw;s.riding=false;s.x=x;s.z=z;s.speed=0;s.steer=0;s.cooldown=.15;return 'walk';}
      }
      return 'blocked';
    }
    if(distBike()>3.5)return 'far';
    s.x=s.bikeX;s.z=s.bikeZ;s.yaw=s.bikeYaw;s.riding=true;s.speed=0;s.steer=0;s.cooldown=.15;return 'ride';
  }
  function step(input,dt,cameraYaw,onLetter){
    dt=clamp(dt,0,.048);if(!dt)return;
    const x=clamp(input.x||0,-1,1),y=clamp(input.y||0,-1,1),boost=!!input.boost&&!input.brake;
    s.cooldown=Math.max(0,s.cooldown-dt);s.ring=Math.max(0,s.ring-dt);s.boosting=boost;
    if(!s.finished)s.clock+=dt;
    let dx=0,dz=0;
    if(s.riding){
      if(input.brake)s.speed=approach(s.speed,0,15*dt);
      else if(y>.06){s.speed=approach(s.speed,(boost?14.5:10.1)*y,(s.speed<0?11:boost?7.3:5.7)*dt);}
      else if(y<-.06){s.speed=approach(s.speed,2.8*y,(s.speed>0?10:4)*dt);}
      else s.speed=approach(s.speed,0,(1.25+.13*Math.abs(s.speed))*dt);
      s.steer=smooth(s.steer,x,10,dt);
      // A slight toe pivot at rest makes narrow streets usable with thumbs.
      const speedFraction=Math.min(1,Math.abs(s.speed)/2.3);
      const turn=(.75+1.23*speedFraction)/(1+.036*Math.abs(s.speed));
      s.yaw-=s.steer*turn*dt*(s.speed<-.15?-1:1);
      dx=-Math.sin(s.yaw)*s.speed*dt;dz=-Math.cos(s.yaw)*s.speed*dt;
    }else{
      const len=Math.min(1,Math.hypot(x,y));
      let vx=x*Math.cos(cameraYaw)-y*Math.sin(cameraYaw),vz=-x*Math.sin(cameraYaw)-y*Math.cos(cameraYaw);
      const n=Math.hypot(vx,vz);
      if(n>.065){vx/=n;vz/=n;s.yaw=angleEase(s.yaw,Math.atan2(-vx,-vz),15,dt);}
      s.speed=approach(s.speed,(boost?5.9:3.55)*len,(len>.05?18:22)*dt);
      dx=-Math.sin(s.yaw)*s.speed*dt;dz=-Math.cos(s.yaw)*s.speed*dt;s.steer=0;
    }
    const r=s.riding?.55:.37,ox=s.x,oz=s.z;
    if(canMove(s.x+dx,s.z,r))s.x+=dx;
    if(canMove(s.x,s.z+dz,r))s.z+=dz;
    const traveled=Math.hypot(s.x-ox,s.z-oz),effort=Math.hypot(dx,dz);
    if(effort>.001&&traveled<effort*.16)s.speed*=Math.exp(-10*dt);
    s.phase+=traveled*(s.riding?2.45:3.3);
    if(s.riding){s.rideMetres+=traveled;s.bikeX=s.x;s.bikeZ=s.z;s.bikeYaw=s.yaw;}else s.walkMetres+=traveled;
    const t=stops[s.delivered];
    if(t&&Math.hypot(s.x-t.x,s.z-t.z)<2.65){
      s.delivered++;s.finished=s.delivered>=stops.length;onLetter?.(t,s.finished);
    }
  }
  return {s,step,toggle,reset,distBike,nearBike:()=>distBike()<=3.5};
}
/** A low cost camera obstruction query on the same solid buildings as the player. */
export function cameraFraction(ax,az,bx,bz,boxes){
  let limit=1;
  for(const b of boxes){
    if((b.height??9)<2.1)continue;
    const d=[bx-ax,bz-az],p=[ax,az],lo=[b.minX-.2,b.minZ-.2],hi=[b.maxX+.2,b.maxZ+.2];
    let near=0,far=1;
    for(let i=0;i<2;i++){
      if(Math.abs(d[i])<1e-8){if(p[i]<lo[i]||p[i]>hi[i]){near=2;break;}continue;}
      let a=(lo[i]-p[i])/d[i],c=(hi[i]-p[i])/d[i];if(a>c)[a,c]=[c,a];
      near=Math.max(near,a);far=Math.min(far,c);
    }
    if(near>0.015&&near<=far&&near<limit)limit=Math.max(.12,near-.045);
  }
  return limit;
}
