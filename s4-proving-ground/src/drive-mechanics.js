// Explicit mechanical state. Nothing here reads vehicle impact speed, a global
// damage score, or a scenario ID. All gauges span actual moving material points.
const cap=(x,a,b)=>Math.max(a,Math.min(b,x)),unit=x=>cap(x,0,1);
const len=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
const bindLen=(a,b)=>Math.hypot(a.rx-b.rx,a.ry-b.ry,a.rz-b.rz);
const V=()=>({x:0,y:0,z:0});
function triad(a,b,c,d,bind){const X=bind?'rx':'x',Y=bind?'ry':'y',Z=bind?'rz':'z';
 let fx=a[X]-b[X],fy=a[Y]-b[Y],fz=a[Z]-b[Z],fl=Math.hypot(fx,fy,fz);if(fl<.11)return null;fx/=fl;fy/=fl;fz/=fl;
 const ux=c[X]-d[X],uy=c[Y]-d[Y],uz=c[Z]-d[Z];let rx=fy*uz-fz*uy,ry=fz*ux-fx*uz,rz=fx*uy-fy*ux,rl=Math.hypot(rx,ry,rz);if(rl<.085)return null;
 rx/=rl;ry/=rl;rz/=rl;return [rx,ry,rz,ry*fz-rz*fy,rz*fx-rx*fz,rx*fy-ry*fx,fx,fy,fz];}
function frame(q,b,d){const set=(a,i,s)=>{a.x=s*(q[0]*b[i]+q[3]*b[i+3]+q[6]*b[i+6]);a.y=s*(q[1]*b[i]+q[4]*b[i+3]+q[7]*b[i+6]);a.z=s*(q[2]*b[i]+q[5]*b[i+3]+q[8]*b[i+6]);};set(d.right,0,1);set(d.up,1,1);set(d.forward,2,-1);}
export function createWheelMechanics(sim,w,frontFraction,sprungMass){
 const ns=sim.nodes,h=w.center,lo=ns[w.lower],fo=ns[w.fore],af=ns[w.aft],top=ns[w.anchor],rest=triad(fo,af,top,lo,true);
 const mount={right:V(),up:V(),forward:V()},rack={right:V(),up:V(),forward:V()},m=w.mechanical={};
 const axle=sim.wheels.filter(s=>s.z===w.z).sort((a,b)=>a.x-b.x),left=ns[axle[0].lower],right=ns[axle[1].lower];
 const idx=sim.parts['fender'+w.key]?.nodes||[],arch=idx.map(i=>ns[i]);
 w.archProbes=arch;w.archClearanceM=.050;w.archHits=[];
 // Road wheel rate, not arbitrary arcade force. R10 = +50% elastic rate,
 // matched dampers on compression and rebound. Static pickup geometry,
 // preload (in N), stop travel, unsprung mass and fracture travel do not scale.
 const wheelRate=w.front?47250:40500,cbump=2650,crebound=3250;
 const L0=bindLen(top,h),vert0=Math.abs(top.ry-h.ry)/L0,Kspring=wheelRate/(vert0*vert0);
 const upperR=(top.rx-h.rx)/L0,upperU=(top.ry-h.ry)/L0,upperF=-(top.rz-h.rz)/L0;
 const preload=sprungMass*9.81*(w.front?frontFraction:1-frontFraction)*.5/vert0;w.strutAxis=V();
 const add=(name,anchor,k,c,y,py,bt,bc)=>{
  return {name,anchor,k,c,y,py,bt,bc,side:0,fore:0,force:0,plastic:0,damage:0,broken:false,reason:null,failureAtS:null,deflection:0};};
 // One long lateral link, two oblique fore/aft locating links and a
 // telescopic strut per wheel. The lower links meet at a spherical joint of
 // the reduced upright. Their inboard pins lie on distinct material
 // cross-sections, not in an imaginary guide plane that rotates with a mount.
 const members=w.members=[add('lower',w.lower,173000,1460,.061,.17,.22,.205),
  add('fore',w.fore,100000,1200,.107,.18,.27,.25),add('aft',w.aft,100000,1200,.107,.18,.27,.25),
  add('strut',w.anchor,Kspring,cbump,.105,.12,.145,.205)];
 const pickups=sim.wheels.find(t=>t.x===-w.x&&t.z===w.z);
 // Fixed fractions along each real transverse member place the lateral
 // pivot farther inboard (~0.55 m transverse arm), and the tension/compression
 // links closer to the rail. The latter need a useful longitudinal lever;
 // making them almost transverse stores excessive spring energy on braking.
 const centers=[[.34,'lower'],[.09,'fore'],[.09,'aft']];
 for(let i=0;i<3;i++){const m=members[i],n=ns[m.anchor],[s,name]=centers[i],o=m.inner=ns[pickups[name]];m.mix=s;
   const ex=h.rx-(n.rx*(1-s)+o.rx*s),ey=h.ry-(n.ry*(1-s)+o.ry*s),ez=h.rz-(n.rz*(1-s)+o.rz*s);
   m.pinLength=Math.hypot(ex,ey,ez);m.side=ex/m.pinLength;m.fore=-ez/m.pinLength;
 }
 function reset(){w.archHits.length=0;Object.assign(m,{toeRad:0,camberRad:w.side*.009,brake:1,steering:1,shaft:1,bearing:1,archNormalN:0,archTorqueNm:0,archHeatJ:0,
   peakArchN:0,castDamage:0,steerBias:0,brakeHoseStretchM:0,shaftPlungeM:0,peakShaftPlungeM:0,hoseBroken:false,shaftBroken:false,tieBroken:false,source:'local mount lengths / wheelhouse contact'});
  for(const z of members)Object.assign(z,{force:0,plastic:0,damage:0,broken:false,reason:null,failureAtS:null,deflection:0});
  w.mountPose=mount;const q=triad(fo,af,top,lo,false)||rest;frame(q,rest,mount);}
 function updateFrame(){const q=triad(fo,af,top,lo,false);if(q)frame(q,rest,mount);return mount;}
 // Rack zero follows the transverse subframe carrying the tie rods, not
 // one longitudinal control-arm leg. Those arms point obliquely as the
 // independently loaded engine bay settles; their yaw is not steering input.
 // This is a material-to-material frame, free to yaw, twist or break.
 function rackFrame(){const u=mount.up;if(m.tieBroken)return mount;
  const dx=right.x-left.x,dy=right.y-left.y,dz=right.z-left.z,ip=dx*u.x+dy*u.y+dz*u.z,
    x=dx-ip*u.x,y=dy-ip*u.y,z=dz-ip*u.z,l=Math.hypot(x,y,z);
  if(l<.24)return mount;
  const r=rack.right,f=rack.forward;r.x=x/l;r.y=y/l;r.z=z/l;Object.assign(rack.up,u);
  f.x=u.y*r.z-u.z*r.y;f.y=u.z*r.x-u.x*r.z;f.z=u.x*r.y-u.y*r.x;return rack;}
 function fail(a,why){if(a.broken)return;a.broken=true;a.reason=why;a.failureAtS=sim.time;a.damage=1;a.force=0;}
 function state(a,e,ev,dt){if(a.broken)return 0;const plastic0=a.plastic,y=a.y+.13*Math.abs(plastic0),ex=e-plastic0;
  if(Math.abs(ex)>y){const inc=(Math.abs(ex)-y)*Math.sign(ex)*Math.min(1,dt*62);a.plastic=cap(plastic0+inc,-a.py,a.py);a.damage+=Math.abs(a.plastic-plastic0)/(2.3*a.py);}
  a.deflection=e;const limit=e>0?a.bt:a.bc;if(Math.abs(e)>limit||a.damage>=1){fail(a,e>=0?'joint pullout':'arm buckling');return 0;}
  const f=-a.k*(e-a.plastic)-a.c*ev;a.force=f;return f;}
 function force(n,x,y,z){n.fx+=x;n.fy+=y;n.fz+=z;}
 function suspension(dt){
  m.archNormalN=m.archTorqueNm=0;if(w.detached){w.compression=w.springLoad=0;return;}
  const r=mount.right,u=mount.up,f=mount.forward;let Fx=0,Ff=0,mx=0,mf=0;
  for(let i=0;i<3;i++){const a=members[i],n=ns[a.anchor];
   // The Jacobian of pin-to-hub length is (+axis,-nw*axis,-s*axis).
   // The three forces sum to zero and their moments sum to zero around
   // every origin, including when a subframe twists in a crash. Applying
   // horizontal forces to two points at different heights broke that law.
   const s=a.mix,o=a.inner,nw=1-s;
   if(sim.materialIslandByNode&&sim.materialIslandByNode[n.id]!==sim.materialIslandByNode[o.id])fail(a,'crossmember separated');
   const dx=h.x-nw*n.x-s*o.x,dy=h.y-nw*n.y-s*o.y,dz=h.z-nw*n.z-s*o.z,L=Math.max(.001,Math.hypot(dx,dy,dz)),ax=dx/L,ay=dy/L,az=dz/L;
   const ex=L-a.pinLength,ev=(h.vx-nw*n.vx-s*o.vx)*ax+(h.vy-nw*n.vy-s*o.vy)*ay+(h.vz-nw*n.vz-s*o.vz)*az;
   const q=state(a,ex,ev,dt);Fx+=q*(ax*r.x+ay*r.y+az*r.z);Ff+=q*(ax*f.x+ay*f.y+az*f.z);
   mx+=a.side*a.plastic;mf+=a.fore*a.plastic;
   force(h,q*ax,q*ay,q*az);force(n,-nw*q*ax,-nw*q*ay,-nw*q*az);force(o,-s*q*ax,-s*q*ay,-s*q*az);}
  // The strut is a 3-D telescopic link between two pins. A projection on
  // a body-up axis would leave a wheel attached metres to one side after
  // the transverse control arm failed.
  const s=members[3],ux=top.x-h.x,uy=top.y-h.y,uz=top.z-h.z,L=Math.max(.001,Math.hypot(ux,uy,uz));
  const ax=ux/L,ay=uy/L,az=uz/L;w.strutAxis.x=ax;w.strutAxis.y=ay;w.strutAxis.z=az;
  const rate=(top.vx-h.vx)*ax+(top.vy-h.vy)*ay+(top.vz-h.vz)*az;
  const travel=L0-L,bump=Math.max(0,travel-.148),droop=Math.max(0,-travel-.165),ex=droop-bump;
  state(s,ex,rate,dt);w.travel=travel;w.compression=preload/Kspring+travel+s.plastic;
  let Fs=s.broken?0:-Kspring*w.compression+rate*(rate<0?cbump:crebound)-bump*(120000+170000*bump)+droop*105000;
  // A real strut top is not an unlimited ball-and-socket. After the lower
  // links tear, a tensioned damper can fold far beyond the rubber top-mount
  // cone even without stretching much farther. Resolve that tensile force
  // sideways past 30 degrees of free articulation in the *deformed* mount.
  // Severe pure axial rebound is still covered by the separate travel stop.
  if(Fs>12000){const cs=cap(ax*(upperR*r.x+upperU*u.x+upperF*f.x)+ay*(upperR*r.y+upperU*u.y+upperF*f.y)+az*(upperR*r.z+upperU*u.z+upperF*f.z),-1,1);
   if(cs<.8660254037844386){const side=Fs*(.8660254037844386*Math.sqrt(Math.max(0,1-cs*cs))-.5*cs);
    if(side>12000){fail(s,'upper mount pry-out');Fs=0;}}}
  s.force=Fs;w.springLoad=-Fs;force(h,Fs*ax,Fs*ay,Fs*az);force(top,-Fs*ax,-Fs*ay,-Fs*az);
  // Race brinelling and eventual bearing separation are local overload failures;
  // an isolated radius-arm fracture is not a wheel detachment.
  const radial=Math.hypot(Fx,Ff);const excess=Math.max(0,radial-27500);m.castDamage+=Math.pow(excess/27000,1.8)*dt*17;
  m.bearing=unit(1-m.castDamage);w.axleDamage=Math.max(1-m.bearing,...members.map(j=>j.damage));
  if(!m.bearing||members.every(a=>a.broken))return true;
  const steerLoss=unit((Math.abs(mf)+Math.abs(mx)*.28-.018)/.115);
  m.steering=Math.min(m.steering,1-steerLoss*.86);
  if(w.front&&(Math.abs(members[1].deflection-members[2].deflection)>.34||members[0].broken&&members[1].broken))m.tieBroken=true;
  if(m.tieBroken)m.steering=0;
  const topDY=(top.x-lo.x)*u.x+(top.y-lo.y)*u.y+(top.z-lo.z)*u.z;
  const upperSide=(top.x-lo.x)*r.x+(top.y-lo.y)*r.y+(top.z-lo.z)*r.z-(top.rx-lo.rx);
  m.camberRad=cap(w.side*.009+upperSide/Math.max(.22,topDY)+mx*.48+w.side*travel*.14,-.48,.48);
  const aX=(fo.x-af.x)*r.x+(fo.y-af.y)*r.y+(fo.z-af.z)*r.z-(fo.rx-af.rx);
  m.toeRad=cap(aX*.44+w.side*(members[1].plastic-members[2].plastic)*1.95,-.56,.56);
  // A torn tie rod no longer follows the rack. The scrub radius transfers
  // a limited self-aligning moment under real lateral contact force.
  if(m.tieBroken){m.steerBias=cap(m.steerBias+(w.fyLat||0)*.000010*dt,-.60,.60);m.toeRad+=m.steerBias;}
  const hoseEx=Math.max(0,len(top,h)-bindLen(top,h)-.085);m.brakeHoseStretchM=hoseEx;
  if(hoseEx>.165)m.hoseBroken=true;
  const carrier=unit((Math.max(Math.abs(members[0].plastic),Math.abs(mf)*.7)-.034)/.12);
  m.brake=m.hoseBroken?0:Math.min(m.brake,1-.80*carrier);
  return false;}
 function archContact(dt){w.archHits.length=0;if(w.detached||sim.parts['fender'+w.key]?.detached)return;
  // Real sector of the wheelhouse lip versus rubber shoulder sample points.
  // Resting clearances are not invisible surfaces joining front to rear.
  const u=w.up,f=w.forward,r=w.right,N=16,TAU=2*Math.PI;
  for(const a of arch){const dx=a.x-h.x,dy=a.y-h.y,dz=a.z-h.z,rx=dx*r.x+dy*r.y+dz*r.z,uy=dx*u.x+dy*u.y+dz*u.z,fz=dx*f.x+dy*f.y+dz*f.z;
   if(Math.abs(rx)>.18||Math.abs(Math.hypot(uy,fz)-.285)>.069)continue;
   const ang=Math.atan2(fz,uy),j=Math.round((ang-w.angle)*N/TAU),row=rx>=0?1:0,s=w.states[(j&15)+N*row],n=s.n;
   const bx=n.x-a.x,by=n.y-a.y,bz=n.z-a.z,L=Math.hypot(bx,by,bz),pen=w.archClearanceM-L;if(pen<=0||L<1e-8)continue;
   const ix=bx/L,iy=by/L,iz=bz/L,vx=n.vx-a.vx,vy=n.vy-a.vy,vz=n.vz-a.vz,vn=vx*ix+vy*iy+vz*iz,im=n.invMass+a.invMass;
   // Backward-Euler normal spring; dissipative friction limited to zero slip in one step.
   const k=42000,c=40;const fn=Math.max(0,(k*pen-(c+dt*k)*vn)/(1+dt*(c+dt*k)*im));
   const tx=vx-vn*ix,ty=vy-vn*iy,tz=vz-vn*iz,vt=Math.hypot(tx,ty,tz),d=vt>1e-6?Math.min(.63*fn/vt,1/(dt*im)):0;
   const x=fn*ix-d*tx,y=fn*iy-d*ty,z=fn*iz-d*tz;force(n,x,y,z);force(a,-x,-y,-z);
   if(fn>0)w.archHits.push({a,n,fn});m.archNormalN+=fn;m.archTorqueNm+=Math.abs((uy*(x*f.x+y*f.y+z*f.z)-fz*(x*u.x+y*u.y+z*u.z)));
   m.archHeatJ+=d*vt*vt*dt;m.peakArchN=Math.max(m.peakArchN,m.archNormalN);}
 }
 return{reset,updateFrame,rackFrame,suspension,archContact};
}
export function createPowerMechanics(sim,gear){
 const ns=sim.nodes,W=gear.wheels,block=sim.parts.engine.nodes.map(i=>ns[i]),caseLinks=[];
 for(const a of block)for(const b of block)if(b.id>a.id&&[a.rx===b.rx,a.ry===b.ry,a.rz===b.rz].filter(Boolean).length===2)
   caseLinks.push([a,b,bindLen(a,b)]);
 const near=(x,y,z)=>ns[sim.nearest(x,y,z,'chassis')],gauge=(a,b)=>[a,b,bindLen(a,b)],crush=g=>Math.max(0,g[2]-len(g[0],g[1])),travel=g=>Math.abs(g[2]-len(g[0],g[1]));
 const front=[-1,1].map(s=>near(.67*s,.68,-2.015)),aft=[-1,1].map(s=>near(.67*s,.73,-1.67));
 const rad=[gauge(front[0],aft[0]),gauge(front[1],aft[1])],width=gauge(front[0],front[1]);
 const engineRails=[gauge(block[0],near(-.63,.32,-1.32)),gauge(block[1],near(.63,.32,-1.32)),gauge(block[4],near(-.63,.32,-.97)),gauge(block[5],near(.63,.32,-.97))];
 const shaftEnds=W.map(w=>{const side=w.x<0?0:1;return w.front?[block[side],block[4+side]]:[ns[W[2].lower],ns[W[3].lower]];});
 function shaftLength(w,ends,bind=false){const a=ends[0],b=ends[1],h=w.center,x=bind?'rx':'x',y=bind?'ry':'y',z=bind?'rz':'z';return Math.hypot(h[x]-.5*(a[x]+b[x]),h[y]-.5*(a[y]+b[y]),h[z]-.5*(a[z]+b[z]));}
 const inner=shaftEnds.map((p,i)=>shaftLength(W[i],p,true));
 const m=gear.mechanical={};let phases=0;
 function reset(){phases=0;Object.assign(m,{engine:1,gearbox:1,selector:1,radiator:1,coolantL:6,temperatureC:87,block:1,thermal:1,
    engineMountExcursionM:0,radiatorCrushM:0,peakCastingStrain:0,leakLps:0,shaftAvailability:1,heatSeizure:0});}
 function measure(){let ep=0;for(const g of caseLinks)ep=Math.max(ep,travel(g)/g[2]);m.peakCastingStrain=Math.max(m.peakCastingStrain,ep);
  const crushM=Math.max(crush(rad[0]),crush(rad[1]),.6*crush(width));m.radiatorCrushM=Math.max(m.radiatorCrushM,crushM);
  m.radiator=Math.min(m.radiator,1-unit((crushM-.032)/.15));
  const displacement=Math.max(...engineRails.map(travel));m.engineMountExcursionM=Math.max(m.engineMountExcursionM,displacement);
  m.block=Math.min(m.block,1-unit((ep-.039)/.155)); // engine block/cylinder geometry
  // The engine and transaxle can move together while their gear teeth still
  // mesh. Case distortion costs clutch/gear capacity; bracket excursion can
  // instead stretch or break the selector cable and leave the current gear engaged.
  m.gearbox=Math.min(m.gearbox,1-unit((ep-.038)/.154));
  m.selector=Math.min(m.selector,1-unit((displacement-.095)/.210));
  for(let i=0;i<4;i++){const w=W[i],z=w.mechanical;let d=Math.abs(shaftLength(w,shaftEnds[i])-inner[i]);z.shaftPlungeM=d;z.peakShaftPlungeM=Math.max(z.peakShaftPlungeM,d);
   if(d>.195||w.detached)z.shaftBroken=true;
   z.shaft=z.shaftBroken?0:Math.min(z.shaft,1-.80*unit((d-.062)/.13));}
 }
 function step(dt,throttle,omega){
  if(!(phases++%4))measure();
  const temp=m.temperatureC,pressure=unit((temp-35)/55),leak=(1-m.radiator)*(.040+.205*pressure);
  m.leakLps=m.coolantL>0?leak:0;m.coolantL=Math.max(0,m.coolantL-m.leakLps*dt);
  // A ruptured core leaks progressively. A cold/inactive engine is not killed
  // on contact; the remaining thermal mass and ram/fan cooling still matter.
  const heatJps=omega>5&&m.block>0&&!sim.parts.engine.detached?(6200+throttle*.34*Math.max(0,gear.engineTorque*omega)):0;
  const thermostat=unit((temp-81)/12),flow=unit(m.coolantL/3.5)*m.radiator,air=105+Math.min(190,Math.abs(gear.forwardSpeed)*6.5);
  const C=72000+4180*m.coolantL;m.temperatureC+=(heatJps-(temp-20)*(20+thermostat*flow*air))*dt/C;
  if(m.temperatureC>139)m.heatSeizure=unit(m.heatSeizure+(m.temperatureC-139)*dt*.00068);
  m.thermal=(1-.81*unit((m.temperatureC-110)/30))*(1-m.heatSeizure);m.engine=m.block*m.thermal;
 }
 return {reset,step};
}
