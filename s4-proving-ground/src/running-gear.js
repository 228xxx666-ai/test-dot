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
const HUB_MASS=19, TREAD_MASS=10/(2*N), INERTIA=.68;
const APATCH=Math.PI*T*WIDTH/N, AREA_FACTOR=.5*N*Math.sin(TAU/N);
const VREF=AREA_FACTOR*(T*T-BEAD*BEAD)*WIDTH, AIRPA=225000;
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v)),sgn=Math.sign;
const v=(x=0,y=0,z=0)=>({x,y,z}),dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z;
const set=(a,x,y,z)=>{a.x=x;a.y=y;a.z=z;return a;};
const norm=(a)=>{const s=1/Math.max(1e-10,Math.hypot(a.x,a.y,a.z));return set(a,a.x*s,a.y*s,a.z*s);};
const cross=(a,b,out=v())=>set(out,a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x);
const addF=(n,x,y,z)=>{n.fx+=x;n.fy+=y;n.fz+=z;};
const CS=Array.from({length:N},(_,i)=>Math.cos(TAU*i/N)),SN=Array.from({length:N},(_,i)=>Math.sin(TAU*i/N));
const RATIOS=[-3.36,0,3.54,2.06,1.41,1.03,.82],FINAL=4.10;
const torqueCurve=[[0,0],[650,82],[900,104],[1800,138],[3200,157],[4250,160],[5000,153],[5800,134],[6500,89],[6800,0]];
function torqueAt(rpm){for(let i=1;i<torqueCurve.length;i++){const [x,y]=torqueCurve[i];if(rpm<=x){const [x0,y0]=torqueCurve[i-1];return y0+(y-y0)*clamp((rpm-x0)/(x-x0),0,1);}}return 0;}
function unitSpeed(n,a){return n.vx*a.x+n.vy*a.y+n.vz*a.z;}
function lengthBetween(a,b){return Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z);}
function fallbackPose(){return {right:v(1,0,0),up:v(0,1,0),forward:v(0,0,-1),velocity:v()};}
export const wheelSpec=Object.freeze({segmentsPerSide:N,treadPointCount:2*N,outerRadius:R,beadRadius:BEAD,treadNodeRadius:NR,width:.202,
  massPerWheel:HUB_MASS+N*2*TREAD_MASS,initialPressureKPa:AIRPA/1000,layout:'FWD',wheelbase:2.63,track:1.50});
export function createRunningGear(sim) {
  const nodes=sim.nodes;
  function point(spec){
    const idx=sim.addNode({...spec,radius:0,contact:false,collision:false});
    if(!Number.isInteger(idx))throw Error('S4: addNode must return index');
    return idx;
  }
  const wheels=sim.wheels.map((spec,wid)=>{
    const {x,y,z,key}=spec,side=Math.sign(x),front=z<0,angle=0;
    const hub=point({id:'gear.'+key+'.hub',x,y,z,mass:HUB_MASS,part:'wheel_'+key});
    const w={...spec,key:key||['FL','FR','RL','RR'][wid],front,side,hub,center:nodes[hub],tread:[[],[]],links:[],states:[],
      right:v(1,0,0),up:v(0,1,0),forward:v(0,0,-1),omega:0,angle,steer:0,load:0,springLoad:0,compression:0,deflection:0,
      detached:false,punctured:false,pressureKPa:AIRPA/1000,volumeRatio:1,air:1,grounded:false,contactCount:0,slip:0,
      axleDamage:0,sidewallDamage:0,axleTorque:0,freeW:v(),prevBasis:false,phCos:1,phSin:0};
    const lo=nodes[spec.lower],fo=nodes[spec.fore],af=nodes[spec.aft];
    // Geometry of the real mount triangle: rear fore-pickup is slightly
    // further outboard. Do not introduce artificial rear track/toe at rest.
    w.restSide=x-(.42*lo.rx+.29*(fo.rx+af.rx));
    w.restFore=-(z-(.42*lo.rz+.29*(fo.rz+af.rz)));
    w.restArmSide=fo.rx-af.rx;
    for(let sideIdx=0;sideIdx<2;sideIdx++)for(let i=0;i<N;i++){
      const lateral=(sideIdx?1:-1)*HALF,ox=lateral,oy=T*CS[i],oz=-T*SN[i];
      const id=point({id:'gear.'+w.key+'.t'+sideIdx+'.'+i,x:x+ox,y:y+oy,z:z+oz,mass:TREAD_MASS,part:'tyre_'+w.key});
      w.tread[sideIdx].push(id);
      w.states.push({n:nodes[id],i,lateral,ox,oy,oz,bx:0,by:0,bz:0});
    }
    const link=(i,j,k,c)=>{const a=w.states[i].n,b=w.states[j].n;w.links.push({a,b,k,c,l:lengthBetween(a,b)});};
    for(let i=0;i<N;i++){const j=(i+1)%N;link(i,j,56000,15);link(N+i,N+j,56000,15);link(i,i+N,26500,12);link(i,N+j,12500,7);link(N+i,j,12500,7);}
    return w;
  });
  const gear={wheels,rpm:870,gear:1,engineOmega:870*TAU/60,engineTorque:0,driveTorque:0,
    speedKmh:0,forwardSpeed:0,steerRack:0,shiftTime:0,odometer:0,elapsed:0,engineConnected:true};
  sim.runningGear=gear;
  function detachWheel(key){const w=typeof key==='string'?wheels.find(a=>a.key===key):wheels[key];if(!w||w.detached)return false;
    w.detached=true;w.axleDamage=1;w.axleTorque=0;w.springLoad=0;return true;}
  function punctureWheel(key){const w=typeof key==='string'?wheels.find(a=>a.key===key):wheels[key];if(!w)return false;w.punctured=true;return true;}
  gear.detachWheel=detachWheel;gear.punctureWheel=punctureWheel;
  function basis(w,pose,dt){
    if(w.detached){
      // A detached rolling assembly retains its plane, then tilts as transverse
      // contact couples act upon its finite transverse inertia.
      const o=w.freeW,spin=(a)=>{const x=a.x,y=a.y,z=a.z;
        a.x+=dt*(o.y*z-o.z*y);a.y+=dt*(o.z*x-o.x*z);a.z+=dt*(o.x*y-o.y*x);};
      spin(w.right);spin(w.up);norm(w.right);const p=dot(w.up,w.right);
      w.up.x-=p*w.right.x;w.up.y-=p*w.right.y;w.up.z-=p*w.right.z;norm(w.up);cross(w.up,w.right,w.forward);return;
    }
    const sec=w.front?gear.steerRack:0,tw=Math.tan(sec);
    w.steer=Math.atan(2.63*tw/(2.63-w.side*.75*tw)); // Ackermann rack.
    const ds=Math.sin(w.steer),dc=Math.cos(w.steer),{right:r,up:u,forward:f}=pose;
    const fw=w.forward,rt=w.right;
    set(fw,f.x*dc+r.x*ds,f.y*dc+r.y*ds,f.z*dc+r.z*ds);
    set(rt,r.x*dc-f.x*ds,r.y*dc-f.y*ds,r.z*dc-f.z*ds);
    // Small static negative camber; live toe also follows damaged lower fore/aft arms.
    const fore=nodes[w.fore],aft=nodes[w.aft];
    if(fore&&aft){const ax=fore.x-aft.x,ay=fore.y-aft.y,az=fore.z-aft.z;
      const toe=clamp((ax*r.x+ay*r.y+az*r.z-w.restArmSide)*.44,-.32,.32),co=Math.cos(toe),si=Math.sin(toe);
      const fx=fw.x,fy=fw.y,fz=fw.z;
      set(fw,fx*co+rt.x*si,fy*co+rt.y*si,fz*co+rt.z*si);
      set(rt,rt.x*co-fx*si,rt.y*co-fy*si,rt.z*co-fz*si);
    }
    const cam=w.side*.009,cc=Math.cos(cam),ss=Math.sin(cam),rx=rt.x,ry=rt.y,rz=rt.z;
    set(rt,rx*cc+u.x*ss,ry*cc+u.y*ss,rz*cc+u.z*ss);
    set(w.up,u.x*cc-rx*ss,u.y*cc-ry*ss,u.z*cc-rz*ss);
  }
  function suspension(w,p,dt){
    if(w.detached){w.compression=0;w.springLoad=0;return;}
    const h=w.center,A=nodes[w.anchor],lo=nodes[w.lower],fo=nodes[w.fore],af=nodes[w.aft];
    const u=p.up,r=p.right,f=p.forward;
    const ax=.42*lo.x+.29*(fo.x+af.x),ay=.42*lo.y+.29*(fo.y+af.y),az=.42*lo.z+.29*(fo.z+af.z);
    const vx=.42*lo.vx+.29*(fo.vx+af.vx),vy=.42*lo.vy+.29*(fo.vy+af.vy),vz=.42*lo.vz+.29*(fo.vz+af.vz);
    const dx=h.x-ax,dy=h.y-ay,dz=h.z-az,rvx=h.vx-vx,rvy=h.vy-vy,rvz=h.vz-vz;
    const ex=dx*r.x+dy*r.y+dz*r.z-w.restSide,ef=dx*f.x+dy*f.y+dz*f.z-w.restFore;
    const exv=rvx*r.x+rvy*r.y+rvz*r.z,efv=rvx*f.x+rvy*f.y+rvz*f.z;
    const K=w.front?31500:27000,staticF=1234*G*(w.front?.56:.44)/2;
    const length=(A.x-h.x)*u.x+(A.y-h.y)*u.y+(A.z-h.z)*u.z;
    const rate=(A.vx-h.vx)*u.x+(A.vy-h.vy)*u.y+(A.vz-h.vz)*u.z;
    const rest=.37+staticF/K,c=rest-length;
    w.compression=c;w.travel=.37-length;
    // Progressive bump/rebound stops, asymmetric damper; four independently
    // resolved wheel masses, with equal and opposite forces on the actual mounts.
    const bump=Math.max(0,.222-length),droop=Math.max(0,length-.535);
    const Fs=-K*c+rate*(rate<0?1750:2370)-bump*(120000+170000*bump)+droop*105000;
    const Fr=-188000*ex-1720*exv,Ff=-122000*ef-1280*efv;
    const strain=Math.max(Math.abs(ex)/.18,Math.abs(ef)/.23,bump/.19,droop/.21);
    if(strain>1)w.axleDamage+=dt*(strain-1)*32;
    if(w.axleDamage>=1||Math.abs(ex)>.40||Math.abs(ef)>.46||length>.98){detachWheel(w.key);return;}
    const rx=Fr*r.x+Ff*f.x,ry=Fr*r.y+Ff*f.y,rz=Fr*r.z+Ff*f.z;
    const sx=Fs*u.x,sy=Fs*u.y,sz=Fs*u.z;
    addF(h,rx+sx,ry+sy,rz+sz);addF(A,-sx,-sy,-sz);
    addF(lo,-.42*rx,-.42*ry,-.42*rz);addF(fo,-.29*rx,-.29*ry,-.29*rz);addF(af,-.29*rx,-.29*ry,-.29*rz);
    w.springLoad=-Fs;
  }
  function antiroll(a,b,p,rate){
    if(a.detached||b.detached)return;
    const F=clamp((a.compression-b.compression)*rate,-2900,2900),u=p.up;
    const x=F*u.x,y=F*u.y,z=F*u.z;
    addF(a.center,-x,-y,-z);addF(nodes[a.anchor],x,y,z);
    addF(b.center,x,y,z);addF(nodes[b.anchor],-x,-y,-z);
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
    w.pressureKPa=w.air*Math.max(0,((ATM+AIRPA)/Math.pow(ratio,1.25)-ATM)/1000);
  }
  function belts(w) {
    for(let i=0;i<w.links.length;i++){const t=w.links[i],a=t.a,b=t.b;
      const x=b.x-a.x,y=b.y-a.y,z=b.z-a.z,L=Math.sqrt(x*x+y*y+z*z);
      if(L<1e-7)continue;const inv=1/L,rate=((b.vx-a.vx)*x+(b.vy-a.vy)*y+(b.vz-a.vz)*z)*inv;
      const k=L<t.l?t.k*.52:t.k;
      const mag=(k*(L-t.l)+t.c*rate)*inv,fx=x*mag,fy=y*mag,fz=z*mag;
      addF(a,fx,fy,fz);addF(b,-fx,-fy,-fz);
    }
  }
  const contactTmp={nx:0,ny:1,nz:0,depth:0};
  function floorContact(world,n){
    const gy=world.height?world.height(n.x,n.z):0;
    let dep=gy+NR-n.y;
    if(dep<=0)return null;
    let normal=world.normal?.(n.x,n.z);
    let nx=normal?.x??normal?.nx??0,ny=normal?.y??normal?.ny??1,nz=normal?.z??normal?.nz??0;
    dep=NR-(n.y-gy)*ny;if(dep<=0)return null;
    contactTmp.nx=nx;contactTmp.ny=ny;contactTmp.nz=nz;contactTmp.depth=dep;return contactTmp;
  }
  function friction(w,s,world,dt){
    const n=s.n;let c=world.contact?.(n.x,n.y,n.z,NR,n);
    if(!c||!(c.depth>0))c=floorContact(world,n);
    if(!c){s.bx=s.by=s.bz=0;return;}
    const nx=c.nx??0,ny=c.ny??1,nz=c.nz??0;
    const vn=n.vx*nx+n.vy*ny+n.vz*nz;
    const FN=Math.max(0,167000*c.depth-106*vn*clamp(c.depth/.002,0,1));
    if(FN<=0){s.bx=s.by=s.bz=0;return;}
    const tx=n.vx-vn*nx,ty=n.vy-vn*ny,tz=n.vz-vn*nz,slip=Math.sqrt(tx*tx+ty*ty+tz*tz);
    let bx=s.bx+tx*dt,by=s.by+ty*dt,bz=s.bz+tz*dt;
    const bn=bx*nx+by*ny+bz*nz;bx-=bn*nx;by-=bn*ny;bz-=bn*nz;
    const k=23300,d=37;
    let fx=-k*bx-d*tx,fy=-k*by-d*ty,fz=-k*bz-d*tz;
    const grip=clamp(world.grip?.(n.x,n.z)??1,.12,1.6);
    // Slip and load sensitivity, combined Coulomb limit: braking uses up
    // lateral force reserve. Bristles retain static friction at zero speed.
    const mu=grip*(w.punctured?.64:1)*(1.08-.25*slip/(slip+1.12))*clamp(1-.034*(FN/960-1),.83,1.06);
    const cap=FN*mu,ft=Math.sqrt(fx*fx+fy*fy+fz*fz);
    if(ft>cap){const f=cap/ft;fx*=f;fy*=f;fz*=f;
      bx=-(fx+d*tx)/k;by=-(fy+d*ty)/k;bz=-(fz+d*tz)/k;
      // Do not store an ever-growing bristle on very large slips.
      const m=Math.sqrt(bx*bx+by*by+bz*bz),max=cap/k+.007;if(m>max){bx*=max/m;by*=max/m;bz*=max/m;}
    }
    s.bx=bx;s.by=by;s.bz=bz;addF(n,FN*nx+fx,FN*ny+fy,FN*nz+fz);
    w.load+=FN;w.contactCount++;w.slip+=FN*slip;
    if(FN>7200&&-vn>5.8)w.sidewallDamage+=.035*Math.min(4,-vn/7);
  }
  function tyre(w,world,dt,drive,brake,hand,p){
    const r=w.right,u=w.up,f=w.forward,h=w.center;
    let qspin=0,mx=0,my=0,mz=0,sumX=0,sumY=0,sumZ=0,def=0;
    w.load=0;w.contactCount=0;w.slip=0;
    gas(w,dt);belts(w);
    const C=Math.cos(w.angle),S=Math.sin(w.angle),P=w.pressureKPa*1000;
    const globalP=(P-AIRPA*w.air)*APATCH*.55;
    const gasK=P*APATCH/(T-BEAD)*.87;
    const invdt=1/dt;
    for(let j=0;j<w.states.length;j++){
      const s=w.states[j],n=s.n,i=s.i,cs=CS[i]*C-SN[i]*S,sn=SN[i]*C+CS[i]*S;
      const rx=u.x*cs+f.x*sn,ry=u.y*cs+f.y*sn,rz=u.z*cs+f.z*sn;
      const tx=f.x*cs-u.x*sn,ty=f.y*cs-u.y*sn,tz=f.z*cs-u.z*sn;
      const ox=r.x*s.lateral+rx*T,oy=r.y*s.lateral+ry*T,oz=r.z*s.lateral+rz*T;
      const dx=n.x-h.x-ox,dy=n.y-h.y-oy,dz=n.z-h.z-oz;
      const vx=n.vx-h.vx-(w.prevBasis?(ox-s.ox)*invdt:0),vy=n.vy-h.vy-(w.prevBasis?(oy-s.oy)*invdt:0),vz=n.vz-h.vz-(w.prevBasis?(oz-s.oz)*invdt:0);
      s.ox=ox;s.oy=oy;s.oz=oz;
      const dr=dx*rx+dy*ry+dz*rz,drV=vx*rx+vy*ry+vz*rz;
      const da=dx*r.x+dy*r.y+dz*r.z,dtan=dx*tx+dy*ty+dz*tz;
      // Pressured-beam term plus elastic rubber; tensile sidewall resists
      // centrifugal expansion. The rim becomes a progressive final stop.
      let Fr=globalP-dr*(11700+gasK/(1+clamp(dr/(T-BEAD)*.52,-.63,.8))+(dr>0?52000:0))-59*drV;
      if(dr<-.063)Fr+=(-.063-dr)*91000;
      const Ft=-23700*dtan-41*(vx*tx+vy*ty+vz*tz),Fa=-26000*da-44*(vx*r.x+vy*r.y+vz*r.z);
      const fx=Fr*rx+Ft*tx+Fa*r.x,fy=Fr*ry+Ft*ty+Fa*r.y,fz=Fr*rz+Ft*tz+Fa*r.z;
      addF(n,fx,fy,fz);sumX-=fx;sumY-=fy;sumZ-=fz;
      // Equal and opposite generalized torque about the spinning virtual rim.
      qspin-=T*Ft;
      if(w.detached){mx-=oy*fz-oz*fy;my-=oz*fx-ox*fz;mz-=ox*fy-oy*fx;}
      def=Math.max(def,-dr);
      friction(w,s,world,dt);
    }
    w.prevBasis=true;addF(h,sumX,sumY,sumZ);w.deflection=def;w.grounded=w.contactCount>0;
    if(w.load>0)w.slip/=w.load;
    if(def>.080)w.sidewallDamage+=dt*(def-.080)*95;
    if(w.sidewallDamage>=1)w.punctured=true;
    const spin=w.omega,rollCap=(w.punctured?.033:.010)*w.load*R;
    let driveQ=w.detached?0:drive;
    const parking=w.front?0:1480*hand;
    const brMax=w.detached?0:(w.front?1290:805)*brake+parking;
    const resist=rollCap+(w.detached?.26:.48)+.0035*Math.abs(spin);
    // Brake and rolling resistance oppose predicted impulse; they cannot
    // reverse the wheel beyond zero by themselves within one integration step.
    const pred=spin*INERTIA/dt+qspin+driveQ;
    const bq=clamp(-pred,-brMax,brMax);
    const rr=clamp(-(pred+bq),-resist,resist);
    const total=qspin+driveQ+bq+rr;
    w.omega+=total*dt/INERTIA;w.angle+=w.omega*dt;
    // Keep trigonometry well conditioned during long sessions.
    if(Math.abs(w.angle)>1e5)w.angle%=TAU;
    w.axleTorque=driveQ;
    if(!w.detached){
      // Reaction torque on suspension mounts — pitch/weight transfer is
      // caused by forces in the actual structure, not a graphics animation.
      const arm=nodes[w.fore],back=nodes[w.aft],lever=Math.max(.36,lengthBetween(arm,back));
      const tq=(driveQ+bq)/lever;
      addF(arm,p.up.x*tq,p.up.y*tq,p.up.z*tq);addF(back,-p.up.x*tq,-p.up.y*tq,-p.up.z*tq);
    }else{
      const axial=mx*r.x+my*r.y+mz*r.z;
      const sdt=dt/.71,wf=w.freeW,loss=Math.max(0,1-.10*dt);
      wf.x=clamp((wf.x+(mx-axial*r.x)*sdt)*loss,-57,57);
      wf.y=clamp((wf.y+(my-axial*r.y)*sdt)*loss,-57,57);
      wf.z=clamp((wf.z+(mz-axial*r.z)*sdt)*loss,-57,57);
    }
  }
  function powertrain(dt,input,p,brake){
    const throttle=clamp(+input.throttle||0,0,1),rev=!!input.reverse,vel=p.velocity;
    let vf=vel&&Number.isFinite(vel.x)?dot(vel,p.forward):0;
    if(!vel){for(const w of wheels)vf+=unitSpeed(w.center,p.forward)/4;}
    gear.forwardSpeed=vf;gear.speedKmh=Math.abs(vf)*3.6;
    if(gear.gear<0&&!rev&&Math.abs(vf)<1.25){gear.gear=1;gear.shiftTime=.14;}
    if(gear.gear>0&&rev&&Math.abs(vf)<1.25){gear.gear=-1;gear.shiftTime=.14;}
    const gasOK=rev===(gear.gear<0),acc=gasOK?throttle:0;
    const wheelSpeed=(wheels[0].omega+wheels[1].omega)*.5;
    let ratio=RATIOS[gear.gear+1]*FINAL,omega=gear.engineOmega,rpm=omega*60/TAU;
    if(gear.gear>0&&gear.shiftTime<=0){
      const inRpm=Math.abs(wheelSpeed*ratio)*60/TAU;
      if(gear.gear<5&&inRpm>3550+acc*1950){gear.gear++;gear.shiftTime=.22;}
      else if(gear.gear>1&&inRpm<1420+acc*205){gear.gear--;gear.shiftTime=.19;}
    }
    ratio=RATIOS[gear.gear+1]*FINAL;const inputOmega=wheelSpeed*ratio;
    gear.engineConnected=!sim.parts?.engine?.detached;
    const frictionTorque=8.6+.014*omega+.000022*omega*omega;
    const idle=Math.min(62,Math.max(0,(920-rpm)*.144));
    const eng=gear.engineConnected?torqueAt(rpm)*acc+(1-acc)*idle:0;
    // Finite launch clutch instead of instant gear-speed locking. Differential
    // uses mean axle speed and sends equal torque to the two connected shafts.
    const engaged=gasOK&&gear.engineConnected&&!wheels[0].detached&&!wheels[1].detached;
    const launch=clamp((rpm-580)/1300,.12,1);
    const roll=clamp((Math.abs(inputOmega)-53)/70,0,1);
    const capacity=engaged&&gear.shiftTime<=0?188*Math.max(roll,acc*launch)*(1-.75*brake*(1-roll)):0;
    const clutch=clamp((omega-inputOmega)*4.65,-capacity,capacity);
    gear.engineOmega=clamp(omega+(eng-frictionTorque-clutch)*dt/.21,gear.engineConnected?51:0,736);
    gear.rpm=gear.engineOmega*60/TAU;gear.engineTorque=eng;gear.driveTorque=clutch*ratio*.925;
    gear.shiftTime=Math.max(0,gear.shiftTime-dt);
    gear.odometer+=Math.abs(vf)*dt;gear.elapsed+=dt;
  }
  const flat={height:()=>0};
  gear.step=(dt,input={},world=flat)=>{
    if(!(dt>0)||dt>.008)return;
    const p=sim.pose?.()||fallbackPose(),br=clamp(+input.brake||0,0,1),hand=clamp(+input.handbrake||0,0,1);
    const cmd=clamp(+input.steer||0,-1,1)*.52;
    gear.steerRack+=clamp(cmd-gear.steerRack,-dt*1.75,dt*1.75);
    powertrain(dt,input,p,br);
    for(const w of wheels){basis(w,p,dt);suspension(w,p,dt);}
    antiroll(wheels[0],wheels[1],p,9900);antiroll(wheels[2],wheels[3],p,6100);
    for(const w of wheels)tyre(w,world,dt,w.front?gear.driveTorque*.5:0,br,hand,p);
    // Streamlined sedan drag force acts through chassis nodes, never sets
    // a speed cap. CdA 0.67 m², air density 1.21 kg/m³.
    const vel=p.velocity;if(vel){const v2=vel.x*vel.x+vel.y*vel.y+vel.z*vel.z;
      if(v2>.01){const f=-.5*1.21*.67*Math.sqrt(v2)/4;for(const w of wheels)addF(nodes[w.anchor],vel.x*f,vel.y*f,vel.z*f);}
    }
  };
  // Call just after sim.reset() if reusing the same vehicle. This clears tyre
  // bristle and driveline memory; only sim.reset deals with spatial positions.
  gear.reset=()=>{
    Object.assign(gear,{rpm:870,gear:1,engineOmega:870*TAU/60,engineTorque:0,driveTorque:0,speedKmh:0,forwardSpeed:0,steerRack:0,shiftTime:0,odometer:0,elapsed:0,engineConnected:true});
    for(const w of wheels){
      Object.assign(w,{omega:0,angle:0,steer:0,load:0,springLoad:0,compression:0,travel:0,deflection:0,detached:false,punctured:false,
        pressureKPa:AIRPA/1000,volumeRatio:1,air:1,grounded:false,contactCount:0,slip:0,axleDamage:0,sidewallDamage:0,axleTorque:0,prevBasis:false});
      set(w.freeW,0,0,0);set(w.right,1,0,0);set(w.up,0,1,0);set(w.forward,0,0,-1);
      for(const s of w.states)s.bx=s.by=s.bz=0;
    }
  };
  gear.tyreLinkCount=wheels.reduce((sum,w)=>sum+w.links.length,0);
  gear.apply=(dt,world,input)=>gear.step(dt,input,world);
  gear.forces=(_s,dt,world,input)=>gear.step(dt,input,world);
  gear.telemetry=()=>({rpm:gear.rpm,gear:gear.gear,speedKmh:gear.speedKmh,forwardSpeed:gear.forwardSpeed,
    engineTorque:gear.engineTorque,driveTorque:gear.driveTorque,engineConnected:gear.engineConnected,
    wheels:wheels.map(w=>({key:w.key,omega:w.omega,load:w.load,springLoad:w.springLoad,pressureKPa:w.pressureKPa,
      compression:w.compression,deflection:w.deflection,slip:w.slip,grounded:w.grounded,detached:w.detached,punctured:w.punctured}))});
  return gear;
}
