import {createUpright} from './upright.js';
import {createWheelMechanics,createPowerMechanics} from './drive-mechanics.js';
import {createMassProperties} from './mass-properties.js';
import {SURFACES,surfaceOf} from './surfaces.js';
import {normalizeGarage,DRIVELINES,ENGINES,TYRES} from './garage-spec.js';
/*
 * Palisade S4 running gear — independent, original SI-unit simulation.
 * Public engineering background: BeamNG's pressure-wheel and JBeam docs
 * https://documentation.beamng.com/modding/vehicle/sections/wheels/
 * The equations and all constants here are ours, not BeamNG code or vehicle data.
 *
 * Four moving hub masses and 128 rotating tread masses are integrated by
 * structure.step. Bands and diagonal belts carry tension, radial/crosswise
 * bead compliance transfers force between each tread point and a spinning
 * rim with its own moment of inertia. One gas-volume estimate is shared by
 * both sidewalls per tyre. This is a reduced pneumatic model, not pressure
 * forces on a full triangular finite-element volume or a Pacejka lookup.
 * No yaw, velocity or location of the car is commanded by the controller.
 */
const N=16, TAU=2*Math.PI, ATM=101325, G=9.81;
const R=.31, NR=.022, T=R-NR, BEAD=.203, HALF=.079, WIDTH=HALF*2;
// Of each 29 kg unsprung assembly, 6 kg travel with the flexible outer
// shoulders. Inner carcass, bead, rim, bearing and brake travel with the hub;
// the rotating subset of that group also contributes the disc inertia.
const HUB_MASS=23, TREAD_MASS=6/(2*N), INERTIA=.98;
const S_HALF_ARC=Math.sin(Math.PI/N);
const APATCH=Math.PI*T*WIDTH/N, AREA_FACTOR=.5*N*Math.sin(TAU/N);
const VREF=AREA_FACTOR*(T*T-BEAD*BEAD)*WIDTH, AIRPA=225000;
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v)),sgn=Math.sign;
const v=(x=0,y=0,z=0)=>({x,y,z}),dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z;
const set=(a,x,y,z)=>{a.x=x;a.y=y;a.z=z;return a;};
const norm=(a)=>{const s=1/Math.max(1e-10,Math.hypot(a.x,a.y,a.z));return set(a,a.x*s,a.y*s,a.z*s);};
const cross=(a,b,out=v())=>set(out,a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x);
const addF=(n,x,y,z)=>{n.fx+=x;n.fy+=y;n.fz+=z;};
// Spatial quadrature stays -/+ relative to the contact normal, while the
// physical tread masses rotate underneath it. C1 quadratic shape functions
// return every road reaction to three actual neighbouring tread masses.
const ARC=TAU/N,QS=ARC/4,QL=8;
const UC=Array.from({length:2*QL+1},(_,j)=>Math.cos((j-QL)*QS));
const US=Array.from({length:2*QL+1},(_,j)=>Math.sin((j-QL)*QS));
const CS=Array.from({length:N},(_,i)=>Math.cos(TAU*i/N)),SN=Array.from({length:N},(_,i)=>Math.sin(TAU*i/N));
const RATIOS=[-3.36,0,3.54,2.06,1.41,1.03,.82],FINAL=4.10;
function torqueAt(torqueCurve,rpm){for(let i=1;i<torqueCurve.length;i++){const [x,y]=torqueCurve[i];if(rpm<=x){const [x0,y0]=torqueCurve[i-1];return y0+(y-y0)*clamp((rpm-x0)/(x-x0),0,1);}}return 0;}
function unitSpeed(n,a){return n.vx*a.x+n.vy*a.y+n.vz*a.z;}
function lengthBetween(a,b){return Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z);}
function fallbackPose(){return {right:v(1,0,0),up:v(0,1,0),forward:v(0,0,-1),velocity:v()};}
export const wheelSpec=Object.freeze({segmentsPerSide:N,treadPointCount:2*N,outerRadius:R,beadRadius:BEAD,treadNodeRadius:NR,width:.202,
  spinInertiaKgM2:INERTIA,transverseInertiaKgM2:.71,massPerWheel:HUB_MASS+N*2*TREAD_MASS,initialPressureKPa:AIRPA/1000,layout:'FWD',wheelbase:2.63,track:1.50});
// Rack travel for a NEW input. A stationary wheel never recentres because speed
// changes. Small inputs stay precise; intentional near-lock increments retain
// extra throw at road speed. This is purely a driver-to-rack mapping.
export function steeringTravel(magnitude,speed){
  const q=clamp(magnitude,0,1),v=Math.abs(speed);
  const old=Math.min(.52,Math.atan2(2.63*11.85,v*v+.01)+.023);
  const small=Math.min(.52,old+.012*(1-Math.exp(-v/15)));
  const extra=Math.min(.52-small,.14*(1-Math.exp(-v*v/156))/(1+(v/35)**2));
  return small*q*(.88+.12*q*q)+extra*q*q*q;
}
export function createRunningGear(sim,config={}) {
  const nodes=sim.nodes;
  function point(spec){
    const idx=sim.addNode({...spec,radius:0,contact:false,collision:false});
    if(!Number.isInteger(idx))throw Error('S4: addNode must return index');
    return idx;
  }
  const sprungMass=nodes.reduce((s,n)=>s+n.mass,0),sprungZ=nodes.reduce((s,n)=>s+n.mass*n.rz,0)/sprungMass;
  const zFront=Math.min(...sim.wheels.map(w=>w.z)),zRear=Math.max(...sim.wheels.map(w=>w.z)),frontFraction=clamp((zRear-sprungZ)/(zRear-zFront),0,1);
  const wheels=sim.wheels.map((spec,wid)=>{
    const {x,y,z,key}=spec,side=Math.sign(x),front=z<0,angle=0;
    const hub=point({id:'gear.'+key+'.hub',x,y,z,mass:HUB_MASS,part:'wheel_'+key});
    const w={...spec,key:key||['FL','FR','RL','RR'][wid],front,side,hub,center:nodes[hub],tread:[[],[]],links:[],states:[],
      right:v(1,0,0),up:v(0,1,0),forward:v(0,0,-1),omega:0,angle,steer:0,load:0,springLoad:0,compression:0,deflection:0,
      detached:false,punctured:false,pressureKPa:AIRPA/1000,volumeRatio:1,air:1,grounded:false,contactCount:0,slip:0,
      axleDamage:0,sidewallDamage:0,axleTorque:0,freeW:v(),prevBasis:false,phCos:1,phSin:0,
      shearLong:0,shearLat:0,usage:0,skid:0,slipAngle:0,rolling:.009,surface:'dry',
      patch:Array.from({length:56},()=>({})),patchN:0};
    const lo=nodes[spec.lower],fo=nodes[spec.fore],af=nodes[spec.aft];
    // Geometry of the real mount triangle: rear fore-pickup is slightly
    // further outboard. Do not introduce artificial rear track/toe at rest.
    w.restSide=x-(.42*lo.rx+.29*(fo.rx+af.rx));
    w.restFore=-(z-(.42*lo.rz+.29*(fo.rz+af.rz)));
    w.restArmSide=fo.rx-af.rx;
    for(let sideIdx=0;sideIdx<2;sideIdx++)for(let i=0;i<N;i++){
      const lateral=(sideIdx?1:-1)*HALF,ox=lateral,oy=T*CS[i],oz=-T*SN[i];
      const id=point({id:'gear.'+w.key+'.t'+sideIdx+'.'+i,x:x+ox,y:y+oy,z:z+oz,mass:TREAD_MASS,part:'tyre_'+w.key});
      // The structural contact pass resolves obstacle CCD once; compliant road footprint
      // below supplies terrain only, never a second wall force.
      Object.assign(nodes[id],{tyreObstacleContact:true,tyreRadius:NR,mu:.63});
      w.tread[sideIdx].push(id);
      w.states.push({n:nodes[id],i,lateral,ox,oy,oz,bx:0,by:0,bz:0});
    }
    const link=(i,j,k,c,hoop=false)=>{const a=w.states[i].n,b=w.states[j].n;w.links.push({a,b,sa:w.states[i],sb:w.states[j],k,c,hoop,l:lengthBetween(a,b)});};
    for(let i=0;i<N;i++){const j=(i+1)%N;link(i,j,81000,15,true);link(N+i,N+j,81000,15,true);link(i,i+N,26500,12);link(i,N+j,12500,7);link(N+i,j,12500,7);}
    Object.assign(w.center,{tyreObstacleContact:true,tyreRadius:BEAD,tyreRimAxis:w.right,tyreRimHalfWidth:.084,mu:.39});
    w.spinInertiaKgM2=INERTIA;w.transverseInertiaKgM2=.71;
    w.hardware=createWheelMechanics(sim,w,frontFraction,sprungMass);w.upright=createUpright(sim,w);return w;
  });
  const gear={wheels,rpm:870,gear:1,engineOmega:870*TAU/60,engineTorque:0,driveTorque:0,
    speedKmh:0,forwardSpeed:0,steerRack:0,shiftTime:0,odometer:0,elapsed:0,engineConnected:true};
  let driveline,engine,lastSteer=0,steerTarget=0,boostFill=0,frontShare=1;
  gear.setConfig=(next={})=>{
    gear.config=normalizeGarage(next);driveline=DRIVELINES[gear.config.drive];engine=ENGINES[gear.config.engine];
    const pair=TYRES[gear.config.tyres];for(const w of wheels)w.compound=w.front?pair.front:pair.rear;
    return gear.config;
  };
  gear.setConfig(config);
  sim.runningGear=gear;gear.spinInertiaKgM2=INERTIA;gear.transverseInertiaKgM2=.71;
  const mechanical=createPowerMechanics(sim,gear);gear.massProperties=createMassProperties(sim,gear);
  // The thermostat and coolant clock do not freeze when a confirmed stationary
  // fleet car skips its truss solve. No wheel/body forces or pose changes here.
  gear.stepParked=dt=>mechanical.step(dt,0,gear.engineOmega);
  let splitRear=0;
  function detachWheel(key){const w=typeof key==='string'?wheels.find(a=>a.key===key):wheels[key];if(!w||w.detached)return false;
    w.detached=true;w.axleDamage=1;w.axleTorque=0;w.springLoad=0;
    w.mechanical.shaft=0;w.mechanical.shaftBroken=true;w.mechanical.brake=0;w.mechanical.steering=0;w.mechanical.bearing=0;
    // The rotating tread/hub ARE the same mass points after separation.
    // Inherit transverse angular velocity of the last intact upright.
    return true;}
  function punctureWheel(key){const w=typeof key==='string'?wheels.find(a=>a.key===key):wheels[key];if(!w)return false;w.punctured=true;return true;}
  gear.detachWheel=detachWheel;gear.punctureWheel=punctureWheel;
  function basis(w,pose,dt){
    if(w.detached){w.upright.orientation(dt,false);return;}
    w.hardware.updateFrame();const {right:r,up:u,forward:f}=w.hardware.rackFrame();
    const sec=w.front?gear.steerRack*w.mechanical.steering:0,tw=Math.tan(sec);
    w.steer=Math.atan(2.63*tw/(2.63-w.side*.75*tw)); // Ackermann rack, not prescribed yaw.
    const ds=Math.sin(w.steer+w.mechanical.toeRad),dc=Math.cos(w.steer+w.mechanical.toeRad);
    const fx=f.x*dc+r.x*ds,fy=f.y*dc+r.y*ds,fz=f.z*dc+r.z*ds,rx=r.x*dc-f.x*ds,ry=r.y*dc-f.y*ds,rz=r.z*dc-f.z*ds;
    const cam=w.mechanical.camberRad,cc=Math.cos(cam),ss=Math.sin(cam),target=w.upright.target;
    set(target.forward,fx,fy,fz);set(target.right,rx*cc+u.x*ss,ry*cc+u.y*ss,rz*cc+u.z*ss);
    set(target.up,u.x*cc-rx*ss,u.y*cc-ry*ss,u.z*cc-rz*ss);w.upright.orientation(dt,true);
  }
  function antiroll(a,b,p,rate){
    if(a.detached||b.detached||a.members[3].broken||b.members[3].broken){a.antirollN=b.antirollN=0;return;}
    const F=clamp((a.compression-b.compression)*rate,-2900,2900),u=a.strutAxis,v=b.strutAxis;
    a.antirollN=F;b.antirollN=-F;addF(a.center,-F*u.x,-F*u.y,-F*u.z);addF(nodes[a.anchor],F*u.x,F*u.y,F*u.z);
    addF(b.center,F*v.x,F*v.y,F*v.z);addF(nodes[b.anchor],-F*v.x,-F*v.y,-F*v.z);
  }
  function gas(w,dt) {
    // Deformed polygon area of each shoulder, minus circular bead area,
    // averaged across measured width. Adiabatic-ish pV^1.25 closure.
    let A=0,ws=0;const h=w.center,u=w.up,f=w.forward,r=w.right;
    for(let row=0;row<2;row++){let prev=w.states[row*N+N-1].n;
      let px=(prev.x-h.x)*u.x+(prev.y-h.y)*u.y+(prev.z-h.z)*u.z,pz=(prev.x-h.x)*f.x+(prev.y-h.y)*f.y+(prev.z-h.z)*f.z;
      for(let i=0;i<N;i++){const n=w.states[row*N+i].n,x=n.x-h.x,y=n.y-h.y,z=n.z-h.z;
        const yy=x*u.x+y*u.y+z*u.z,zz=x*f.x+y*f.y+z*f.z;A+=px*zz-pz*yy;px=yy;pz=zz;
        ws+=(row?1:-1)*(x*r.x+y*r.y+z*r.z);
      }
    }
    const ratio=clamp((A*.25-AREA_FACTOR*BEAD*BEAD)*Math.max(.055,ws/N)/VREF,.55,1.38);
    w.volumeRatio=ratio;
    if(w.punctured)w.air=Math.max(0,w.air-dt*1.72);
    // Once open and vented, the inner gas follows atmospheric pressure.
    w.pressureKPa=w.air*Math.max(0,((ATM+w.compound.pressure)/Math.pow(ratio,1.25)-ATM)/1000);
  }
  function belts(w,dt) {
    // A pressure-loaded closed belt is already in tension when perfectly
    // round. One shoulder carries half of p * band width * radius. The equal
    // outward pressure resultant is applied separately to each shoulder mass.
    // Leaving out this pair gives a soft ring an artificial standing wave at
    // ordinary road speed and consumes the engine's power as damper heat.
    const tension=w.pressureKPa*1000*WIDTH*T*.5;
    for(let i=0;i<w.links.length;i++){const t=w.links[i],a=t.a,b=t.b;
      const x=b.x-a.x,y=b.y-a.y,z=b.z-a.z,L=Math.sqrt(x*x+y*y+z*z);
      if(L<1e-7)continue;const inv=1/L,rate=((b.vx-a.vx)*x+(b.vy-a.vy)*y+(b.vz-a.vz)*z)*inv;
      if(t.broken){t.forceN=0;continue;}
      // Steel/textile belts are finite-strain laminates. Their original
      // circumference and their plastic rest length are different quantities.
      const total=t.strain=(L-t.l)/t.l,ext=L-(t.rest??t.l);t.peakTension=Math.max(t.peakTension||0,total);t.peakCompression=Math.max(t.peakCompression||0,-total);
      if(total>.54||((t.damage||0)>.54)){t.broken=true;t.forceN=0;
        t.breakReason=total>.54?'cord rupture':'cord fatigue';
        // A torn reinforcement strand is not by itself a through-hole.
        // An already failed adjacent bead exposes the cavity; an intact
        // shoulder retains its air until the independent seal law fails.
        w.brokenCordCount++;if(t.sa.beadTorn||t.sb.beadTorn)w.punctured=true;continue;}
      const over=ext-.115*t.l;
      if(over>0){const prev=t.rest??t.l;t.rest=Math.min(1.37*t.l,prev+over*Math.min(1,dt*230));
        // Strands fracture in tension; simple closing/buckling and
        // repeated rubber contact during landing cannot consume a tensile
        // tear allowance. The local knit remains even if one strand tears.
        t.damage=(t.damage||0)+Math.max(0,t.rest-prev)/t.l;}
      const e=L-(t.rest??t.l);let k=L<(t.rest??t.l)?t.k*.52:t.k,pre=t.hoop?tension:0;
      // Post-buckled cloth and steel layers no longer support their original
      // compressive stiffness. The gas is lost through an open carcass.
      if(total<-.19){k*=Math.max(.09,.19/Math.abs(total));}
      const C=t.c*.24;
      // This large-deformation branch is an implicit scalar material force:
      // equivalent spring/damper evaluated at the end of the mass-pair kick.
      // Healthy rolling remains exactly on the previous elastic calibration.
      let F=pre+k*e+C*rate;if(over>0||t.damage||total<-.19)
        F=(pre+k*e+(C+dt*k)*rate)/(1+dt*(C+dt*k)*(a.invMass+b.invMass));
      t.forceN=F;const mag=F*inv,fx=x*mag,fy=y*mag,fz=z*mag;
      addF(a,fx,fy,fz);addF(b,-fx,-fy,-fz);
    }
  }
  // Smooth envelope of the *deformed* two shoulders. This is not a ray from
  // a rigid wheel: every quadrature probe follows measured rolling tread
  // masses and distributes force back to them. Unlike point-on-ground hits,
  // support is independent of whether a discrete vertex happens to be down.
  function roadPatch(w,world,dt){
    const h=w.center,r=w.right,u=w.up,f=w.forward,omega=w.omega;
    const floor=world.height?world.height(h.x,h.z):0;
    w.patchN=0;w.shoulder0=w.shoulder1=0;w.usage=0;w.skid=0;w.slipAngle=0;w.slipRatio=0;w.fxLong=w.fyLat=w.roadLoad=w.capLong=w.capLat=0;
    if(h.y-floor>.68){w.shearLong=w.shearLat=0;return;}
    const hn=world.normal?.(h.x,h.z);
    const hx=hn?.x??hn?.nx??0,hy=hn?.y??hn?.ny??1,hz=hn?.z??hn?.nz??0;
    const du=u.x*hx+u.y*hy+u.z*hz,df=f.x*hx+f.y*hy+f.z*hz;
    const bottom=Math.atan2(-df,-du),cb=Math.cos(bottom),sb=Math.sin(bottom);
    const flatAxle=Math.abs(r.x*hx+r.y*hy+r.z*hz)>.85, count=flatAxle?24:UC.length, weightArc=flatAxle?N/24:.25;
    let shoulder0=0,shoulder1=0,load=0,vx=0,vy=0,vz=0,nxx=0,nyy=0,nzz=0,peakMu=0,slideMu=0,transition=0,exp=0,roll=0,shear=0,most=0;
    for(let row=0;row<2;row++)for(let q=0;q<count;q++){
      const a=bottom+(flatAxle?(q-12)*TAU/24:(q-QL)*QS);
      const ca=flatAxle?Math.cos(a):cb*UC[q]-sb*US[q],sa=flatAxle?Math.sin(a):sb*UC[q]+cb*US[q];
      const ix=(a-w.angle)/ARC,j=Math.floor(ix+.5),t=ix-j,a0=.5-t,a1=.5+t;
      const wa=.5*a0*a0,wb=.75-t*t,wc=.5*a1*a1;
      const A=w.states[row*N+((j-1)&15)],B=w.states[row*N+(j&15)],C=w.states[row*N+((j+1)&15)];
      const ox=r.x*A.lateral+T*(u.x*ca+f.x*sa),oy=r.y*A.lateral+T*(u.y*ca+f.y*sa),oz=r.z*A.lateral+T*(u.z*ca+f.z*sa);
      const x=h.x+ox+(wa*A.dx+wb*B.dx+wc*C.dx),y=h.y+oy+(wa*A.dy+wb*B.dy+wc*C.dy),z=h.z+oz+(wa*A.dz+wb*B.dz+wc*C.dz);
      const gh=world.height?world.height(x,z):0;
      if(y-gh>NR+.025)continue;
      const n=world.normal?.(x,z),nx=n?.x??n?.nx??0,ny=n?.y??n?.ny??1,nz=n?.z??n?.nz??0;
      const depth=NR-(y-gh)*ny;if(depth<=0)continue;
      const tx=f.x*ca-u.x*sa,ty=f.y*ca-u.y*sa,tz=f.z*ca-u.z*sa;
      const Av=A.n,Bv=B.n,Cv=C.n;
      // Material velocity at the smooth circular arc, including the small
      // angular offset missed by simply interpolating straight chords.
      const pvx=wa*Av.vx+wb*Bv.vx+wc*Cv.vx+omega*T*(tx-wa*A.tx-wb*B.tx-wc*C.tx);
      const pvy=wa*Av.vy+wb*Bv.vy+wc*Cv.vy+omega*T*(ty-wa*A.ty-wb*B.ty-wc*C.ty);
      const pvz=wa*Av.vz+wb*Bv.vz+wc*Cv.vz+omega*T*(tz-wa*A.tz-wb*B.tz-wc*C.tz);
      // A spinning material point enters/leaves a contact patch even when the
      // wheel's envelope has constant height. Damp envelope motion only: using
      // material vy here burns power and makes a tyre beat once per tread node.
      const dax=1/ARC,da=-a0*dax,db=-2*t*dax,dc=a1*dax;
      const ex=pvx-omega*(T*tx+da*A.dx+db*B.dx+dc*C.dx);
      const ey=pvy-omega*(T*ty+da*A.dy+db*B.dy+dc*C.dy);
      const ez=pvz-omega*(T*tz+da*A.dz+db*B.dz+dc*C.dz);
      const vn=ex*nx+ey*ny+ez*nz;
      const fn=Math.max(0,183000*depth-140*vn*clamp(depth/.002,0,1))*weightArc;
      if(!(fn>0))continue;
      const ob=w.patch[w.patchN++];ob.a=Av;ob.b=Bv;ob.c=Cv;ob.wa=wa;ob.wb=wb;ob.wc=wc;ob.fn=fn;
      ob.x=x;ob.y=y;ob.z=z;ob.nx=nx;ob.ny=ny;ob.nz=nz;
      const sf=surfaceOf(world,x,z),scale=world.surface?1:clamp(world.grip?.(x,z)??1,.12,1.6);
      if(fn>most){most=fn;w.surface=sf.id;}
      if(row)shoulder1+=fn;else shoulder0+=fn;
      peakMu+=sf.muStatic*scale*fn;slideMu+=sf.muSlide*scale*fn;transition+=sf.stribeck*fn;exp+=sf.stribeckExp*fn;
      roll+=sf.rolling*fn;shear+=sf.shear*fn;vx+=pvx*fn;vy+=pvy*fn;vz+=pvz*fn;nxx+=nx*fn;nyy+=ny*fn;nzz+=nz*fn;load+=fn;
    }
    if(load<.01){w.shearLong=w.shearLat=0;w.rolling=SURFACES.dry.rolling;return;}
    const il=1/load,ni=1/(Math.sqrt(nxx*nxx+nyy*nyy+nzz*nzz)||1),nx=nxx*ni,ny=nyy*ni,nz=nzz*ni;
    const nf=f.x*nx+f.y*ny+f.z*nz,fx=f.x-nf*nx,fy=f.y-nf*ny,fz=f.z-nf*nz;
    const fi=1/(Math.sqrt(fx*fx+fy*fy+fz*fz)||1),lx=fx*fi,ly=fy*fi,lz=fz*fi;
    const sx=ly*nz-lz*ny,sy=lz*nx-lx*nz,sz=lx*ny-ly*nx;
    vx*=il;vy*=il;vz*=il;
    const sl=(vx*lx+vy*ly+vz*lz),st=(vx*sx+vy*sy+vz*sz);
    const patchSlip=Math.sqrt(sl*sl+st*st),vroll=Math.abs(h.vx*lx+h.vy*ly+h.vz*lz);
    const hubLat=h.vx*sx+h.vy*sy+h.vz*sz;
    w.slipAngle=Math.atan2(hubLat,Math.max(.5,vroll));w.rolling=roll*il*w.compound.rolling;
    // Relaxing transport brush: loaded rubber stores a finite shear displacement;
    // new rubber enters the footprint as it rolls. This preserves static grip
    // at rest and does not erase the contact history at each vertex crossing.
    const soft=shear*il*w.compound.shear*(w.punctured?.55:1),loadRate=clamp(Math.sqrt(load/3300),.18,1.45);
    const klong=188000*soft*loadRate,klat=174000*soft*loadRate;
    const adv=Math.max(vroll,Math.abs(omega)*.245),foot=clamp((load/3300)**.22,.72,1.19);
    w.relaxLong=.46*foot;w.relaxLat=.44*foot;const relL=adv/w.relaxLong,relT=adv/w.relaxLat;
    // Measured mean longitudinal material velocity in the patch is zero in pure rolling.
    // Symmetric denominator remains finite at standstill, wheelspin, and in reverse.
    w.slipRatio=-sl/Math.max(.7,vroll,Math.abs(h.vx*lx+h.vy*ly+h.vz*lz-sl));
    w.shearLong=(w.shearLong+sl*dt)/(1+relL*dt);
    w.shearLat=(w.shearLat+st*dt)/(1+relT*dt);
    // The tread has extra viscoelastic damping while a loaded footprint
    // dwells almost still. Its effect decays as fresh rubber rolls in.
    // It acts on the measured slip, never on a commanded vehicle speed.
    const dwellDamping=740/(1+(adv/1.35)**2);
    const damLong=(245+dwellDamping)*soft,damLat=(310+dwellDamping)*soft;
    let fl=-klong*w.shearLong-damLong*sl,fs=-klat*w.shearLat-damLat*st;
    const mus=peakMu*il*w.compound.peak,mud=slideMu*il*w.compound.slide,vs=Math.max(.08,transition*il);
    const stribeck=1/(1+Math.pow(patchSlip/vs,exp*il));
    const grip=(mud+(mus-mud)*stribeck)*(w.punctured?.62:1);
    // Tread supports a slightly different lateral limit; loose ground yields laterally
    // earlier than a stiff paved footprint. One ellipse, not two independent caps.
    // Two shoulders have separate normal reactions. A contact footprint
    // carried mostly by one shoulder cannot make the same lateral force
    // as a level, evenly loaded tread. f(N)=N*(1+k)/(1+k*N/Nref) is
    // concave and normalized at half nominal wheel load; the lateral
    // limit thus responds to camber, load transfer *and* actual road
    // contact without reading roll angle or erecting a no-roll barrier.
    const cap=Math.max(.01,load*grip*clamp(1-.05*(load/3300-1),.82,1.055));
    const lateralN=1.17*(shoulder0/(1+.17*shoulder0/1650)+shoulder1/(1+.17*shoulder1/1650));
    const cy=Math.max(.01,grip*lateralN*(.90+.10*clamp(shear*il,0,1))),ratio=Math.hypot(fl/cap,fs/cy);
    w.shoulder0=shoulder0;w.shoulder1=shoulder1;
    w.capLong=cap;w.capLat=cy;w.roadLoad=load;
    w.usage=clamp(ratio,0,1);
    if(ratio>1){fl/=ratio;fs/=ratio;
      w.shearLong=clamp(-(fl+damLong*sl)/klong,-cap/klong-.006,cap/klong+.006);
      w.shearLat=clamp(-(fs+damLat*st)/klat,-cap/klat-.006,cap/klat+.006);
    }
    w.fxLong=fl;w.fyLat=fs;w.roadShearWorkJ+=(fl*sl+fs*st)*dt;w.skid=clamp((ratio-.82)/.32,0,1)*clamp((patchSlip-.32)/2.0,0,1);
    const tangX=(fl*lx+fs*sx)*il,tangY=(fl*ly+fs*sy)*il,tangZ=(fl*lz+fs*sz)*il;
    for(let i=0;i<w.patchN;i++){const o=w.patch[i],ffx=(o.nx+tangX)*o.fn,ffy=(o.ny+tangY)*o.fn,ffz=(o.nz+tangZ)*o.fn;
      addF(o.a,o.wa*ffx,o.wa*ffy,o.wa*ffz);addF(o.b,o.wb*ffx,o.wb*ffy,o.wb*ffz);addF(o.c,o.wc*ffx,o.wc*ffy,o.wc*ffz);}
    w.load+=load;w.contactCount+=w.patchN;w.slip+=patchSlip*load;
  }
  function tyre(w,world,dt,drive,brake,hand,p){
    const r=w.right,u=w.up,f=w.forward,h=w.center;
    let qspin=0,mx=0,my=0,mz=0,sumX=0,sumY=0,sumZ=0,def=0;
    w.load=0;w.contactCount=0;w.slip=0;w.obstacleImpulseNs=0;w.obstacleContacts=0;
    gas(w,dt);belts(w,dt);
    const C=Math.cos(w.angle),S=Math.sin(w.angle),P=w.pressureKPa*1000;
    const gasBias=(P-w.compound.pressure*w.air)*APATCH*.55;
    // Two tensioned neighbour links contribute -2*tension*sin(pi/N).
    const globalP=P*WIDTH*T*S_HALF_ARC+gasBias;
    const gasK=P*APATCH/(T-BEAD)*.87;
    const invdt=1/dt;
    for(let j=0;j<w.states.length;j++){
      const s=w.states[j],n=s.n,i=s.i,cs=CS[i]*C-SN[i]*S,sn=SN[i]*C+CS[i]*S;
      const rx=u.x*cs+f.x*sn,ry=u.y*cs+f.y*sn,rz=u.z*cs+f.z*sn;
      const tx=f.x*cs-u.x*sn,ty=f.y*cs-u.y*sn,tz=f.z*cs-u.z*sn;
      const ox=r.x*s.lateral+rx*T,oy=r.y*s.lateral+ry*T,oz=r.z*s.lateral+rz*T;
      const dx=n.x-h.x-ox,dy=n.y-h.y-oy,dz=n.z-h.z-oz;
      const vx=n.vx-h.vx-(w.prevBasis?(ox-s.ox)*invdt:0),vy=n.vy-h.vy-(w.prevBasis?(oy-s.oy)*invdt:0),vz=n.vz-h.vz-(w.prevBasis?(oz-s.oz)*invdt:0);
      s.ox=ox;s.oy=oy;s.oz=oz;s.dx=dx;s.dy=dy;s.dz=dz;s.tx=tx;s.ty=ty;s.tz=tz;
      const dr=dx*rx+dy*ry+dz*rz,drV=vx*rx+vy*ry+vz*rz;
      const da=dx*r.x+dy*r.y+dz*r.z,dtan=dx*tx+dy*ty+dz*tz;
      // Pressured-beam term plus elastic rubber; tensile sidewall resists
      // centrifugal expansion. The rim becomes a progressive final stop.
      // Textile cords carry tension, not unlimited squared strain. If a
      // shoulder is pulled through its bead seat its material length grows
      // irreversibly and finally strips. No impact-speed test or node clamp.
      const cordStrain=Math.max(0,dr-(s.cordSet||0)),cordYield=.017;
      if(cordStrain>cordYield){s.cordSet=(s.cordSet||0)+cordStrain-cordYield;
        if(s.cordSet>.038&&!s.beadTorn){s.beadTorn=true;w.punctured=true;}}
      const cord=Math.max(0,Math.min(cordYield,dr-(s.cordSet||0)));
      const cordF=s.beadTorn?0:155000*(1+.85*Math.min(1.3,cord/.015))*cord;
      const rubberTangent=11700+gasK/(1+clamp(dr/(T-BEAD)*.52,-.63,.8)),bead=s.beadTorn?.27:1;
      const drate=drV+w.omega*dtan;let Fr=globalP-bead*(dr*rubberTangent+cordF+18*drate);
      if(dr<-.063){const im=n.invMass+h.invMass;
        Fr+=Math.max(0,(91000*(-.063-dr)-dt*91000*drate)/(1+dt*dt*91000*im));}
      const Ft=bead*(-33700*dtan-12*(vx*tx+vy*ty+vz*tz-w.omega*dr)),Fa=bead*(-39600*da-19*(vx*r.x+vy*r.y+vz*r.z));
      s.radialN=Fr;s.tangentN=Ft;s.lateralN=Fa;const fx=Fr*rx+Ft*tx+Fa*r.x,fy=Fr*ry+Ft*ty+Fa*r.y,fz=Fr*rz+Ft*tz+Fa*r.z;
      addF(n,fx,fy,fz);sumX-=fx;sumY-=fy;sumZ-=fz;
      // Equal and opposite generalized torque about the spinning virtual rim.
      qspin+=Fr*dtan-(T+dr)*Ft;
      const ax=ox+dx,ay=oy+dy,az=oz+dz;
      mx-=ay*fz-az*fy;my-=az*fx-ax*fz;mz-=ax*fy-ay*fx;
      def=Math.max(def,-dr);
      const jwall=n.tyreObstacleImpulseNs||0;if(jwall>0){w.obstacleImpulseNs+=jwall;w.obstacleContacts++;
        const speed=n.tyreObstacleSpeedMps||0;if(speed>5.8)w.sidewallDamage+=jwall*Math.min(3,speed/9)*.0019;}
    }
    w.prevBasis=true;addF(h,sumX,sumY,sumZ);w.deflection=def;
    roadPatch(w,world,dt);w.grounded=w.contactCount>0;
    if(w.load>0)w.slip/=w.load;
    if(def>.080)w.sidewallDamage+=dt*(def-.080)*95;
    if(w.sidewallDamage>=1)w.punctured=true;
    const spin=w.omega,rollCap=(w.punctured?.038:w.rolling)*w.load*R;
    let driveQ=w.detached?0:drive;
    const parking=w.front?0:1480*hand*w.mechanical.bearing;
    const brMax=w.detached?0:(w.front?1290:805)*brake*w.mechanical.brake+parking;
    const resist=rollCap+(w.detached?.26:.48)+.0035*Math.abs(spin);
    // Brake and rolling resistance oppose predicted impulse; they cannot
    // reverse the wheel beyond zero by themselves within one integration step.
    const pred=spin*INERTIA/dt+qspin+driveQ;
    const bq=clamp(-pred,-brMax,brMax);
    const rr=clamp(-(pred+bq),-resist,resist);w.brakeTorqueNm=bq;w.rollingTorqueNm=rr;w.brakeCapacityNm=brMax;
    const total=qspin+driveQ+bq+rr;
    w.omega+=total*dt/INERTIA;w.angle+=w.omega*dt;w.brakeWorkJ+=bq*.5*(w.omega+spin)*dt;w.rollingWorkJ+=rr*.5*(w.omega+spin)*dt;
    // Keep trigonometry well conditioned during long sessions.
    if(Math.abs(w.angle)>1e5)w.angle%=TAU;
    w.axleTorque=driveQ;
    set(w.upright.load,mx,my,mz);if(!w.detached){
      // Motor and brake torques react on the actual surviving mount nodes.
      w.upright.distribute(r.x*(driveQ+bq),r.y*(driveQ+bq),r.z*(driveQ+bq));
    }
  }
  function powertrain(dt,input,p,brake){
    const throttle=clamp(+input.throttle||0,0,1),rev=!!input.reverse,vel=p.velocity;
    let vf=vel&&Number.isFinite(vel.x)?dot(vel,p.forward):0;
    if(!vel){for(const w of wheels)vf+=unitSpeed(w.center,p.forward)/4;}
    gear.forwardSpeed=vf;gear.speedKmh=Math.abs(vf)*3.6;
    if(gear.mechanical.selector>.05&&gear.gear<0&&!rev&&Math.abs(vf)<1.25){gear.gear=1;gear.shiftTime=.14;}
    if(gear.mechanical.selector>.05&&gear.gear>0&&rev&&Math.abs(vf)<1.25){gear.gear=-1;gear.shiftTime=.14;}
    const gasOK=rev===(gear.gear<0),acc=gasOK?throttle:0;
    // A disconnected shaft opens its axle differential; the AWD splitter can
    // isolate that axle. The *same* fractions reflect speed and deliver torque:
    // shaft power equals the sum of wheel input powers (apart from efficiency).
    const f0=driveline.front,r0=1-f0;
    const fS=Math.min(wheels[0].mechanical.shaft,wheels[1].mechanical.shaft),rS=Math.min(wheels[2].mechanical.shaft,wheels[3].mechanical.shaft);
    const fa=wheels[0].detached||wheels[1].detached||!fS?0:f0,ra=wheels[2].detached||wheels[3].detached||!rS?0:r0;
    const total=fa+ra;frontShare=total?fa/total:0;
    const rearShare=splitRear=total?ra/total:0;gear.mechanical.shaftAvailability=frontShare*fS+rearShare*rS;
    const wheelSpeed=.5*(frontShare*(wheels[0].omega+wheels[1].omega)+rearShare*(wheels[2].omega+wheels[3].omega));
    let ratio=RATIOS[gear.gear+1]*FINAL,omega=gear.engineOmega,rpm=omega*60/TAU;
    if(gear.mechanical.selector>.05&&gear.gear>0&&gear.shiftTime<=0){
      const inRpm=Math.abs(wheelSpeed*ratio)*60/TAU;
      if(gear.gear<5&&inRpm>engine.shiftLow+acc*(engine.shiftHigh-engine.shiftLow)){gear.gear++;gear.shiftTime=.22;}
      else if(gear.gear>1&&inRpm<engine.down+acc*205){gear.gear--;gear.shiftTime=.19;}
    }
    ratio=RATIOS[gear.gear+1]*FINAL;const inputOmega=wheelSpeed*ratio;
    gear.engineConnected=!sim.parts?.engine?.detached&&gear.mechanical.engine>.01;
    const frictionTorque=(8.6+.014*omega+.000022*omega*omega)*engine.drag;
    const idle=Math.min(72,Math.max(0,(engine.idle-rpm)*.144));
    // Turbo table is the full-boost curve; manifold filling depends on rpm/load
    // and relaxes on lift-off, not an instant force multiplier at the tyres.
    const wantBoost=engine.boost?acc*clamp((rpm-1050)/1150,0,1):0;
    boostFill+=(wantBoost-boostFill)*Math.min(1,dt/(wantBoost>boostFill?.32:.12));
    const eng=gear.engineConnected?gear.mechanical.engine*(torqueAt(engine.curve,rpm)*(1-engine.boost*(1-boostFill))*acc+(1-acc)*idle):0;
    // Finite launch clutch instead of instant gear-speed locking. Differential
    // uses mean axle speed and sends equal torque to the two connected shafts.
    const engaged=gasOK&&gear.engineConnected&&total>0;
    const launch=clamp((rpm-580)/engine.launchBand,.12,1);
    const roll=clamp((Math.abs(inputOmega)-53)/70,0,1);
    const capacity=engaged&&gear.shiftTime<=0?engine.clutch*gear.mechanical.gearbox*gear.mechanical.shaftAvailability*Math.max(roll,acc*launch)*(1-.75*brake*(1-roll)):0;
    const clutch=clamp((omega-inputOmega)*4.65,-capacity,capacity);
    gear.engineOmega=clamp(omega+(eng-frictionTorque-clutch)*dt/engine.inertia,gear.engineConnected?51:0,(engine.limiter+230)*TAU/60);
    gear.rpm=gear.engineOmega*60/TAU;gear.engineTorque=eng;gear.driveTorque=clutch*ratio*driveline.eff;
    gear.shiftTime=Math.max(0,gear.shiftTime-dt);
    gear.odometer+=Math.abs(vf)*dt;gear.elapsed+=dt;
  }
  const flat={height:()=>0};
  gear.step=(dt,input={},world=flat)=>{
    if(!(dt>0)||dt>.008)return;
    const p=sim.pose?.()||fallbackPose(),br=clamp(+input.brake||0,0,1),hand=clamp(+input.handbrake||0,0,1);
    const speed=Math.abs(gear.forwardSpeed),driver=clamp(+input.steer||0,-1,1);
    if(driver!==lastSteer){
      const abs=Math.abs(driver),prev=Math.abs(lastSteer);
      if(!driver)steerTarget=0;
      else if(driver*lastSteer<=0)steerTarget=sgn(driver)*steeringTravel(abs,speed);
      else if(abs>prev)steerTarget=sgn(driver)*Math.min(.52,Math.abs(steerTarget)+steeringTravel(abs,speed)-steeringTravel(prev,speed));
      else steerTarget*=steeringTravel(abs,speed)/Math.max(1e-10,steeringTravel(prev,speed));
      lastSteer=driver;
    }
    const rate=clamp(2.05/(1+.075*speed),.45,1.75);
    gear.steerRack+=clamp(steerTarget-gear.steerRack,-dt*rate,dt*rate);
    for(const w of wheels){basis(w,p,dt);if(w.hardware.suspension(dt))detachWheel(w.key);}
    mechanical.step(dt,clamp(+input.throttle||0,0,1),gear.engineOmega);powertrain(dt,input,p,br);
    antiroll(wheels[0],wheels[1],p,9900);antiroll(wheels[2],wheels[3],p,6100);
    for(const w of wheels){tyre(w,world,dt,gear.driveTorque*.5*(w.front?frontShare:splitRear),br,hand,p);w.hardware.archContact(dt);}
    // Streamlined sedan drag force acts through chassis nodes, never sets
    // a speed cap. CdA 0.67 m², air density 1.21 kg/m³.
    const vel=p.velocity;if(vel){const v2=vel.x*vel.x+vel.y*vel.y+vel.z*vel.z;
      if(v2>.01){const f=-.5*1.21*.67*Math.sqrt(v2)/4;for(const w of wheels)addF(nodes[w.anchor],vel.x*f,vel.y*f,vel.z*f);}
    }
  };
  // Call just after sim.reset() if reusing the same vehicle. This clears tyre
  // bristle and driveline memory; only sim.reset deals with spatial positions.
  gear.reset=()=>{
    lastSteer=steerTarget=boostFill=0;frontShare=driveline.front;
    const startRpm=engine.idle-50;
    Object.assign(gear,{rpm:startRpm,gear:1,engineOmega:startRpm*TAU/60,engineTorque:0,driveTorque:0,speedKmh:0,forwardSpeed:0,steerRack:0,shiftTime:0,odometer:0,elapsed:0,engineConnected:true});
    gear.massEpoch=(gear.massEpoch||0)+1;mechanical.reset();for(const w of wheels){
      w.hardware.reset();w.upright.reset();Object.assign(w,{omega:0,angle:0,steer:0,load:0,springLoad:0,compression:0,travel:0,deflection:0,detached:false,punctured:false,
        pressureKPa:w.compound.pressure/1000,volumeRatio:1,air:1,grounded:false,contactCount:0,slip:0,axleDamage:0,sidewallDamage:0,axleTorque:0,prevBasis:false,shearLong:0,shearLat:0,usage:0,skid:0,slipAngle:0,rolling:.009,surface:'dry',patchN:0,brokenCordCount:0,roadShearWorkJ:0,brakeWorkJ:0,rollingWorkJ:0,antirollN:0,shoulder0:0,shoulder1:0,roadLoad:0,fxLong:0,fyLat:0,capLong:0,capLat:0,relaxLong:.46,relaxLat:.44,slipRatio:0,brakeTorqueNm:0,rollingTorqueNm:0,brakeCapacityNm:0,obstacleImpulseNs:0,obstacleContacts:0});
      set(w.freeW,0,0,0);const local=w.mountPose;Object.assign(w.right,local.right);Object.assign(w.up,local.up);Object.assign(w.forward,local.forward);
      w.center.tyreObstacleImpulseNs=w.center.tyreObstacleSpeedMps=0;
      for(const t of w.links){t.forceN=0;t.rest=t.l;t.damage=0;t.broken=false;t.breakReason=null;t.peakTension=t.peakCompression=t.strain=0;}for(const s of w.states){s.bx=s.by=s.bz=s.cordSet=s.radialN=s.tangentN=s.lateralN=0;s.beadTorn=false;s.n.tyreObstacleImpulseNs=s.n.tyreObstacleSpeedMps=0;}
    }
  };
  gear.tyreLinkCount=wheels.reduce((sum,w)=>sum+w.links.length,0);
  gear.apply=(dt,world,input)=>gear.step(dt,input,world);
  gear.forces=(_s,dt,world,input)=>gear.step(dt,input,world);
  gear.telemetry=()=>({rpm:gear.rpm,gear:gear.gear,speedKmh:gear.speedKmh,forwardSpeed:gear.forwardSpeed,
    engineTorque:gear.engineTorque,driveTorque:gear.driveTorque,engineConnected:gear.engineConnected,mechanical:{...gear.mechanical},config:gear.config,steerRack:gear.steerRack,
    wheels:wheels.map(w=>({key:w.key,axleTorque:w.axleTorque,omega:w.omega,load:w.load,springLoad:w.springLoad,pressureKPa:w.pressureKPa,
      compression:w.compression,deflection:w.deflection,brokenCordCount:w.brokenCordCount,peakCordTension:Math.max(...w.links.map(t=>t.peakTension)),peakCordCompression:Math.max(...w.links.map(t=>t.peakCompression)),slip:w.slip,grounded:w.grounded,detached:w.detached,punctured:w.punctured,surface:w.surface,usage:w.usage,skid:w.skid,slipAngle:w.slipAngle,slipRatio:w.slipRatio,roadLoad:w.roadLoad,shoulderLoadsN:[w.shoulder0,w.shoulder1],fxLong:w.fxLong,fyLat:w.fyLat,capLong:w.capLong,capLat:w.capLat,
      relaxLong:w.relaxLong,relaxLat:w.relaxLat,roadShearWorkJ:w.roadShearWorkJ,brakeWorkJ:w.brakeWorkJ,rollingWorkJ:w.rollingWorkJ,antirollN:w.antirollN,brakeTorqueNm:w.brakeTorqueNm,obstacleImpulseNs:w.obstacleImpulseNs,mechanical:{...w.mechanical},
      members:w.members.map(m=>({name:m.name,anchor:m.anchor,force:m.force,plastic:m.plastic,broken:m.broken,damage:m.damage,reason:m.reason,failureAtS:m.failureAtS}))}))});
  gear.reset();return gear;
}
