/** Closed-course comparative glazing stations. A sphere on a suspension arm
 * exchanges normal impulses with real mesh supports; its movement does not
 * depend on glass damage, vehicle speed thresholds, or a prerecorded timer. */
export const GLASS_STATIONS=Object.freeze([{name:'Windshield',x:44,z:43,ballX:44.37,ballZ:37},{name:'Side window',x:53,z:43,ballX:53.73,ballZ:27}].map(Object.freeze));
export function createGlazingRigs(){
 // The overhead head folds FORWARD then upward (not sideways through
 // the front passenger window); the offside arm instead folds OUTBOARD.
 // A mechanical detent needs only millimetres of actual arm travel.
 const heads=GLASS_STATIONS.map((s,i)=>{const ax=i?.86:.028;
  return {px:s.ballX,x:s.ballX,pz:s.ballZ,py:3.26,length:2.12,ax,az:-Math.sqrt(1-ax*ax),r:.092,
   mass:i?2.4:9.5,detent:i?.0018:.0048,park:i?.96:1.12,rate:i?142:91,damp:i?14:11,
   angle:0,omega:0,y:1.14,z:s.ballZ,hits:0,impulse:0,retracted:false};});
 function coords(b){const ds=b.length*Math.sin(b.angle);b.x=b.px+b.ax*ds;b.y=b.py-b.length*Math.cos(b.angle);b.z=b.pz+b.az*ds;}
 function reset(){for(const b of heads){b.angle=b.omega=b.hits=b.impulse=0;b.retracted=false;coords(b);b.prevX=b.x;b.prevY=b.y;b.prevZ=b.z;}}
 function advance(h){for(const b of heads){b.prevX=b.x;b.prevY=b.y;b.prevZ=b.z;if(b.omega===0&&b.angle===0)continue;
  // A spring-loaded over-centre catch is cocked when the rig is reset.
  // Actual arm rotation past its detent releases it; it has no link to glass state.
  // The head then stays clear of the following pillars and windows.
  if(b.angle>b.detent)b.retracted=true;
  const retract=b.retracted?b.rate*(b.park-b.angle)-b.damp*b.omega:0;
  b.omega+=(-9.81/b.length*Math.sin(b.angle)-.82*b.omega+retract)*h;b.angle+=b.omega*h;coords(b);}}
 function contact(x,y,z,r){
  if(x<41.9||x>56.5||y<.85-r||y>3.9+r||z<22||z>41)return null;
  for(const b of heads){const R=r+b.r,dx=x-b.x,dy=y-b.y,dz=z-b.z;
   if(Math.abs(dx)>=R||Math.abs(dy)>=R||Math.abs(dz)>=R)continue;
   const d=Math.hypot(dx,dy,dz);if(d>=R)continue;const nx=dx/(d||1),ny=dy/(d||1),nz=d>1e-8?dz/d:1;
   return response(b,nx,ny,nz,R-d);
  }return null;
 }
 function response(b,nx,ny,nz,depth){
   const dot=ny*Math.sin(b.angle)+(nx*b.ax+nz*b.az)*Math.cos(b.angle);
   return {type:'glazing head',sphere:b,nx,ny,nz,depth,mu:.10,restitution:.12,normalSpeed:b.length*b.omega*dot,invMassN:dot*dot/b.mass,
    react(j){if(!(j>0))return;b.omega-=dot*j/(b.mass*b.length);b.impulse+=j;b.hits++;}};
 }
 function sweep(x,y,z,X,Y,Z,r){
  if(Math.max(x,X)<41.8||Math.min(x,X)>56.8||Math.max(y,Y)<.82-r||Math.min(y,Y)>4+r||Math.max(z,Z)<21.5||Math.min(z,Z)>41.5)return null;
  let best=null;
  for(const b of heads){
   const bx=b.prevX??b.x,by=b.prevY??b.y,bz=b.prevZ??b.z,dx=x-bx,dy=y-by,dz=z-bz,
    vx=X-x-(b.x-bx),vy=Y-y-(b.y-by),vz=Z-z-(b.z-bz),R=r+b.r,
    aa=vx*vx+vy*vy+vz*vz,bb=dx*vx+dy*vy+dz*vz,cc=dx*dx+dy*dy+dz*dz-R*R,disc=bb*bb-aa*cc;
   if(aa<=1e-15||bb>=0||disc<0)continue;const toi=cc<=0?0:cc/(-bb+Math.sqrt(disc));
   if(toi>=1||(best&&toi>=best.toi))continue;
   const xx=dx+vx*toi,yy=dy+vy*toi,zz=dz+vz*toi,d=Math.hypot(xx,yy,zz);if(d<1e-9)continue;
   best={...response(b,xx/d,yy/d,zz/d,0),toi};
  }return best;
 }
 return {heads,advance,reset,contact,sweep};
}
