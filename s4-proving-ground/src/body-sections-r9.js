// Four-point torsion of a folded, welded sheet bay. P1-P2 is the real edge
// transmitting a couple between its two transverse levers (P0-P1, P3-P2).
// The coordinates/energies are objective: a common rigid rotation produces no
// moment. Only angular strain is resisted, not the length of the edge or the
// position/orientation of the whole passenger cell.
const wrap=x=>x>Math.PI?x-Math.PI*2:x < -Math.PI?x+Math.PI*2:x;
export function twistGeometry(q,gradient=false){
 const [p0,p1,p2,p3]=q.n, ax=p0.x-p1.x,ay=p0.y-p1.y,az=p0.z-p1.z,
   bx=p3.x-p2.x,by=p3.y-p2.y,bz=p3.z-p2.z,dx=p2.x-p1.x,dy=p2.y-p1.y,dz=p2.z-p1.z,
   L=Math.sqrt(dx*dx+dy*dy+dz*dz);
 if(L<q.minAxis)return NaN;
 const ux=dx/L,uy=dy/L,uz=dz/L,au=ax*ux+ay*uy+az*uz,bu=bx*ux+by*uy+bz*uz,
   acx=uy*az-uz*ay,acy=uz*ax-ux*az,acz=ux*ay-uy*ax,
   bcx=uy*bz-uz*by,bcy=uz*bx-ux*bz,bcz=ux*by-uy*bx,
   a2=acx*acx+acy*acy+acz*acz,b2=bcx*bcx+bcy*bcy+bcz*bcz;
 if(Math.min(a2,b2)<q.minLever2)return NaN;
 const angle=Math.atan2(acx*bx+acy*by+acz*bz,ax*bx+ay*by+az*bz-au*bu);
 if(gradient){
  // d atan2 / dp: endpoint moment gradients and equal reactions on the
  // moving, changing-length axle. Includes the motion of the axle itself.
  const g=q.g, k=-1/a2,m=1/b2;
  for(let n=0;n<3;n++){
   const ga=n===0?acx*k:n===1?acy*k:acz*k,gb=n===0?bcx*m:n===1?bcy*m:bcz*m,gd=-(au*ga+bu*gb)/L;
   g[n]=ga;g[3+n]=-ga-gd;g[6+n]=-gb+gd;g[9+n]=gb;
  }
 }
 return angle;
}
export function twistEnergy(_s,q,force=false){if(q.broken&&!force)return 0;const a=twistGeometry(q),t=wrap(a-q.rest);return Number.isFinite(t)?.5*q.k*t*t:0;}
const D=Math.PI/180;
export function makeTorsionSections(s){
 // Effective GJ (N m²) of the folded underbody and closed sills, not a coupon
 // modulus; measured on the assembled truss at the actual suspension towers.
 const kFloor=2.52e6,cabFactor=1.25;
 const by=new Map();for(const b of s.beams)if(b.kind==='skeleton'){const p=Math.min(b.a,b.b)*65536+Math.max(b.a,b.b);by.set(p,b);}
 const at=(a,b)=>by.get(Math.min(a,b)*65536+Math.max(a,b)),bars=[];
 const add=(a,b,c,d,GJ)=>{
   const ids=[a,b,c,d],n=ids.map(i=>s.nodes[i]),beams=[at(a,b),at(b,c),at(c,d)];
   if(beams.some(b=>!b))throw Error('missing material edge '+ids.join(':'));
   const dz=Math.hypot(n[2].x-n[1].x,n[2].y-n[1].y,n[2].z-n[1].z);
   const q={ids,n,role:'boxed floor bay',beams,g:new Float64Array(12),minAxis:dz*.46,minLever2:.22*.22,
    k:GJ/dz,rest:0,plastic:0,peak:0,yieldAngle:0,tearAngle:9*D,broken:false,breakReason:null};
   q.yieldAngle=(8400+500*(GJ/800000))/q.k;q.original=q.rest=twistGeometry(q);twistGeometry(q,true);
   const inv=n.reduce((r,p,i)=>r+p.invMass*(q.g[i*3]**2+q.g[i*3+1]**2+q.g[i*3+2]**2),0);
   q.c=.10*Math.sqrt(q.k/inv);bars.push(q);
 };
 const R=s.sections.rings;
 for(let j=2;j<8;j++){
  const r=R[j],n=R[j+1],GJ=kFloor*(j>=4&&j<7?cabFactor:1);
  // Two sides of the actual support pan; neither spans more than one bay.
  for(let a=0;a<2;a++)add(r[1-a],r[a],n[a],n[1-a],GJ*.5);
 }
 function update(h){
  const en=s.energy;for(const q of bars){
   if(q.broken)continue;const a=twistGeometry(q,true),e=wrap(a-q.rest);
   const cut=q.beams[0].broken||q.beams[1].broken||q.beams[2].broken;
   if(cut||!Number.isFinite(a)||Math.abs(wrap(a-q.original))>q.tearAngle){
    if(en.audit)en.sums.fractureJ+=twistEnergy(s,q,true);
    q.broken=true;q.breakReason=cut?'support-edge-fracture':Number.isFinite(a)?'section-twist-tear':'section-degenerate';continue;
   }
   let ex=e;const y=q.yieldAngle,over=Math.abs(e)-y;
   if(over>0){
    const shift=Math.sign(e)*over*.55;ex-=shift;if(en.audit)en.sums.plasticJ+=.5*q.k*(e*e-ex*ex);
    q.rest=wrap(q.rest+shift);q.plastic=wrap(q.rest-q.original);
   }
   q.peak=Math.max(q.peak,Math.abs(wrap(a-q.original)));const g=q.g,n=q.n;
   let rate=0;for(let i=0;i<4;i++){const p=n[i],o=i*3;rate+=p.vx*g[o]+p.vy*g[o+1]+p.vz*g[o+2];}
   const dam=-q.c*rate,f=-q.k*ex+dam;for(let i=0;i<4;i++){
    const p=n[i],o=i*3,x=g[o],y=g[o+1],z=g[o+2];p.fx+=f*x;p.fy+=f*y;p.fz+=f*z;
    if(en.audit){p._dfx+=dam*x;p._dfy+=dam*y;p._dfz+=dam*z;}
   }
   if(en.audit)en.sums.nominalDampingJ+=q.c*rate*rate*h;
  }
 }
 const reset=()=>{for(const q of bars){q.rest=q.original;q.peak=q.plastic=0;q.broken=false;q.breakReason=null;}};
 return {bars,update,reset};
}
