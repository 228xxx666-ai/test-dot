/*
 * PALISADE S4  |  original four-door saloon, model and skinning system.
 * All dimensions in metres. -Z is forward, -X is the driver's left.
 * Mesh vertices are embedded in the current physical nodes of their OWN part.
 * No predetermined "damaged" model and no damage-threshold model swaps.
 */
import * as T from 'three';
const PI=Math.PI,TAU=2*PI,V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),U=V(0,1,0),
 IDQ=new T.Quaternion(),UNIT=V(1,1,1),rad=(x=0,y=0,z=0)=>new T.Quaternion().setFromEuler(new T.Euler(x,y,z));
const C={body:0x3978a8,edge:0x437fab,shade:0x285c87,deep:0x23485f,inner:0x283e4a,
 rubber:0x202426,seam:0x18202a,black:0x141b20,plastic:0x303a40,vinyl:0x47535b,seat:0x626e74,
 cloth:0x78838a,steel:0xa3afb1,chrome:0xc9d2cf,darkmetal:0x5d6a71,red:0xbf2739,
 redOn:0xfb3d48,amber:0xe7953e,ivory:0xeee9d7,glass:0xb8d3d9,white:0xd9e4e0};
const COLOR=new Map();function rgb(col){if(!COLOR.has(col))COLOR.set(col,new T.Color(col));return COLOR.get(col)}
const clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x));
function interp(tab,z){if(z<=tab[0][0])return tab[0][1];for(let i=1;i<tab.length;i++)if(z<=tab[i][0]){
 const f=(z-tab[i-1][0])/(tab[i][0]-tab[i-1][0]);return tab[i-1][1]*(1-f)+tab[i][1]*f;}return tab.at(-1)[1]}
function mix3(a,b,t){return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t]}

function mkMat(){
 const surface=(props)=>new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,...props});
 return {
  paint:surface({roughness:.36,metalness:.25}),trim:surface({roughness:.77,metalness:.025}),
  satin:surface({roughness:.39,metalness:.31}),glass:surface({roughness:.19,metalness:.11,transparent:true,opacity:.48,depthWrite:false}),
  lenses:surface({roughness:.22,metalness:.16,transparent:true,opacity:.24,depthWrite:false}),
  brake:surface({roughness:.34,metalness:.09,emissive:0x8c0910,emissiveIntensity:.13}),
  light:surface({roughness:.30,metalness:.13,emissive:0xffe6b5,emissiveIntensity:.075})
 }
}
// Geometry construction is all local to createSedan; no external model or textures.
class Builder{
 constructor(){this.b={};this.state=[]}
 buf(mat){return this.b[mat]??=( {p:[],c:[],parts:[],ix:[]} )}
 vertex(b,part,col,v){const k=b.parts.length,cc=rgb(col);b.p.push(v[0],v[1],v[2]);b.c.push(cc.r,cc.g,cc.b);b.parts.push(part);return k}
 face(part,mat,col,vs){const b=this.buf(mat);const index=vs.map(v=>this.vertex(b,part,col,v));for(let i=1;i<index.length-1;i++)b.ix.push(index[0],index[i],index[i+1])}
 grid(part,mat,col,rows,flip=false){if(!rows.length)return;const b=this.buf(mat),base=b.parts.length,n=rows[0].length;
  rows.forEach(row=>row.forEach(v=>this.vertex(b,part,col,v)));
  for(let i=0;i<rows.length-1;i++)for(let j=0;j<n-1;j++){
   const a=base+i*n+j,c=a+n+1,d=a+n,e=a+1;
   if(flip)b.ix.push(a,e,c,a,c,d);else b.ix.push(a,d,c,a,c,e)
  }
 }
 poly(part,mat,col,geo,at=[0,0,0],q=IDQ,scale=UNIT){
  geo.applyMatrix4(new T.Matrix4().compose(V(...at),q,scale));
  const b=this.buf(mat),base=b.parts.length,pt=geo.attributes.position;
  for(let i=0;i<pt.count;i++)this.vertex(b,part,col,[pt.getX(i),pt.getY(i),pt.getZ(i)]);
  if(geo.index){for(let i=0;i<geo.index.count;i++)b.ix.push(base+geo.index.getX(i))}
  else for(let i=0;i<pt.count;i++)b.ix.push(base+i);
  geo.dispose()
 }
 box(part,mat,col,at,s,q=IDQ){this.poly(part,mat,col,new T.BoxGeometry(...s),at,q)}
 ell(part,mat,col,at,s,q=IDQ,seg=12,r=7){this.poly(part,mat,col,new T.SphereGeometry(1,seg,r),at,q,V(...s))}
 rod(part,mat,col,aa,bb,r1,r2=r1,seg=7){
  const a=V(...aa),b=V(...bb),d=b.clone().sub(a),len=d.length();if(len<.00001)return;
  this.poly(part,mat,col,new T.CylinderGeometry(r2,r1,len,seg),a.lerp(b,.5).toArray(),new T.Quaternion().setFromUnitVectors(U,d.multiplyScalar(1/len)))
 }
 line(part,mat,col,path,r,seg=6){for(let j=1;j<path.length;j++)this.rod(part,mat,col,path[j-1],path[j],r,r,seg)}
 slab(part,mat,col,profile,front,back){const vs=profile.map(([x,y])=>[x,y,front]),ws=profile.map(([x,y])=>[x,y,back]);
  this.face(part,mat,col,vs);this.face(part,mat,col,ws.slice().reverse());
  for(let i=0;i<vs.length;i++){let j=(i+1)%vs.length;this.face(part,mat,col,[vs[i],ws[i],ws[j],vs[j]])}
 }
}
const WIDTH=[[-2.23,.722],[-2.13,.804],[-1.95,.841],[-1.60,.870],[-1.26,.876],[-.85,.863],
 [.15,.861],[.92,.864],[1.35,.881],[1.77,.855],[2.08,.817],[2.23,.743]];
const BELT=[[-2.23,.663],[-2.12,.716],[-1.88,.752],[-1.52,.796],[-1.20,.824],[-.88,.868],
 [-.75,.891],[.1,.895],[.68,.909],[1.20,.930],[1.70,.924],[2.12,.878],[2.23,.842]];
const width=z=>interp(WIDTH,z),belt=z=>interp(BELT,z);
function low(z){
 let y=.239;const tip=Math.abs(z);if(tip>1.907)y=Math.max(y,.239+.299*clamp((tip-1.907)/.050,0,1));for(const wheel of [-1.32,1.31]){const dd=(z-wheel)/.365;if(Math.abs(dd)<1)y=Math.max(y,.310+.361*Math.sqrt(1-dd*dd))}
 return y
}
function sideX(z,y){
 const w=width(z),u=clamp((y-.24)/(belt(z)-.24),0,1);
 return w+.014*Math.sin(PI*u)-.015*(1-u)**3-.013*u**7
}
function shortCuts(a,b,n,more=[]){let r=[a,b,...more.filter(x=>x>a&&x<b)];for(let j=1;j<n;j++)r.push(a+(b-a)*j/n);return [...new Set(r.map(x=>+x.toFixed(5)))].sort((a,b)=>a-b)}
function makeShell(B){
 const P=C.body,E=C.edge,seal=C.seam;
 const wheelCuts=[];for(const wh of [-1.32,1.31]){
  for(let j=0;j<=16;j++)wheelCuts.push(wh+.365*Math.cos(j/16*PI));
  wheelCuts.push(wh-.366,wh+.366,wh-.374,wh+.374,-1.957,-1.907,1.907,1.957)
 }
 // Doors/fenders are separate outer skins. The arch is a real hole in the mesh.
 for(const s of [-1,1]){
  const L=s<0?'L':'R';
  for(const [suffix,lo,hi] of [['fenderF',-2.139,-.888],['doorF',-.880,.158],['doorR',.167,1.132],['fenderR',1.142,2.139]]){
   const part=suffix+L,zs=shortCuts(lo,hi,7,[...wheelCuts,...BELT.map(p=>p[0])]);
   B.grid(part,'paint',P,zs.map(z=>{
    const yl=low(z),yh=belt(z);return [0,.08,.28,.62,.792,.817,.94,1].map(f=>{
     const y=yl+(yh-yl)*f,x=sideX(z,y)+.0065*Math.sin(PI*f)-.004*Math.max(0,1-Math.abs(.79-f)/.028);
     return [s*x,y,z]
    })
   }),s>0);
   // Returns behind hems and underside of doors so a torn panel has volume.
   B.grid(part,'paint',C.shade,zs.map(z=>[[s*sideX(z,low(z)),low(z),z],[s*(sideX(z,low(z))-.050),low(z)+.014,z]]));
   B.grid(part,'trim',C.inner,zs.map(z=>[[s*(sideX(z,low(z))-.051),low(z)+.015,z],
     [s*(sideX(z,belt(z))-.051),belt(z)-.007,z]]),s<0);
   for(const z of [lo,hi]){
    const arr=[low(z),low(z)+.03,(low(z)+belt(z))/2,belt(z)];
    B.grid(part,'paint',C.deep,arr.map(y=>[[s*sideX(z,y),y,z],[s*(sideX(z,y)-.052),y,z]]));
   }
   for(let j=0;j<zs.length-1;j++){
    const a=zs[j],d=zs[j+1],m=(a+d)*.5;
    // The matte side rub rail stops before the wheel openings.
    const ry=.516+.021*(m/2.2);if(low(a)<ry-.018&&low(d)<ry-.018){
     const x1=sideX(a,ry),x2=sideX(d,ry);
     B.grid(part,'trim',C.rubber,[[[s*(x1+.005),ry-.022,a],[s*(x1+.014),ry-.013,a],[s*(x1+.015),ry+.013,a],[s*(x1+.003),ry+.023,a]],
              [[s*(x2+.005),ry-.022,d],[s*(x2+.014),ry-.013,d],[s*(x2+.015),ry+.013,d],[s*(x2+.003),ry+.023,d]]]);
    }
   }
   if(suffix.startsWith('door')){
    const hz=hi-.131,hy=belt(hz)-.102,hx=sideX(hz,hy);
    B.box(part,'trim',C.black,[s*(hx+.006),hy-.006,hz],[.022,.052,.150]);
    B.box(part,'paint',C.edge,[s*(hx+.023),hy+.004,hz-.006],[.035,.021,.129],rad(0,0,s*.035));
   }
  }
  for(const [wh,part] of [[-1.32,'fenderF'+L],[1.31,'fenderR'+L]]){
   // Folded wheel lip, deep charcoal wheelhouse, exposed inner chassis when the wing comes off.
   const rows=[],walls=[];
   for(let k=0;k<=24;k++){
    const a=PI*k/24, z=wh+.365*Math.cos(a),y=.309+.361*Math.sin(a);
    const pid=(wh>0&&z<1.135)?'doorR'+L:part;
    if(k>0){
     const [z0,y0]=rows.at(-1),x0=sideX(z0,y0),x1=sideX(z,y);
     B.face(pid,'paint',E,[[s*x0,y0,z0],[s*(x0+.006),y0+.014,z0],[s*(x1+.006),y+.014,z],[s*x1,y,z]]);
    }
    rows.push([z,y]);const rz=wh+.375*Math.cos(a),ry=.31+.367*Math.sin(a);
    walls.push([[s*.625,ry,rz],[s*.793,ry,rz],[s*.838,ry-.003,rz]])
   }
   B.grid('chassis','trim',C.black,walls,s<0);
  }
  B.grid('chassis','trim',C.rubber,[[-.966,.264],[.944,.264]].map(([z,y])=>[
   [s*.723,.18,z],[s*.809,.184,z],[s*.831,.208,z],[s*.832,y,z],[s*.744,y,z]
  ]),s>0);
  // Upper metal shoulders bordering bonnet and rear deck.
  for(const [a,d,n] of [[-2.102,-.826,'fenderF'+L],[1.22,2.10,'fenderR'+L]]){
   const rows=shortCuts(a,d,9).map(z=>{const y=belt(z),x=width(z);
    const xx=n.startsWith('fenderF')?.718-.037*Math.max(0,(-z-1.72)/.39):.700;
    return [[s*(x-.013),y,z],[s*(x-.037),y+.018,z],[s*xx,y+.030,z]]
   });B.grid(n,'paint',P,rows,s<0);
  }
 }
 // Flat floorpan with strengthened rockers; no solid "brick" behind detachable panels.
 B.box('chassis','trim',C.inner,[0,.274,.14],[1.44,.105,2.29]);
 B.box('chassis','trim',C.inner,[0,.499,-.713],[1.48,.390,.095],rad(.065));
 B.box('chassis','trim',C.inner,[0,.481,1.345],[1.39,.31,.095]);
 B.box('chassis','trim',C.inner,[0,.537,1.69],[1.35,.085,.84]);
 B.box('chassis','trim',C.inner,[0,.324,-1.56],[1.23,.062,1.12]);
 for(const s of [-1,1]){
  B.box('chassis','satin',C.deep,[s*.486,.287,-1.49],[.09,.112,1.05]);
  B.box('chassis','trim',C.deep,[s*.69,.367,.12],[.095,.164,2.19]);
  B.box('chassis','trim',C.inner,[s*.72,.510,-1.44],[.078,.26,1.10]);
  B.box('chassis','trim',C.deep,[s*.72,.654,1.73],[.079,.287,.78]);
  B.box('chassis','trim',C.deep,[s*.65,.75,1.72],[.100,.120,.74]);
 }
 B.box('chassis','satin',C.darkmetal,[0,.417,-2.047],[1.54,.151,.093]);
 B.box('chassis','satin',C.darkmetal,[0,.418,2.055],[1.56,.105,.082]);
 // Floor exhaust is present even when body and motor have separated.
 B.line('chassis','satin',C.darkmetal,[[.20,.26,-1.31],[.19,.203,-.74],[.15,.184,.56],[.28,.197,1.27],[.43,.22,1.79]],.035);
 B.ell('chassis','satin',C.darkmetal,[.42,.235,1.81],[.108,.073,.189]);
 B.rod('chassis','satin',C.chrome,[.434,.213,1.93],[.44,.196,2.204],.042,.042);
 B.rod('chassis','trim',C.black,[.44,.196,2.196],[.44,.195,2.208],.030,.030);
 function deck(part,zmin,zmax,steps,back){
  const zs=shortCuts(zmin,zmax,steps),tx=[-1,-.971,-.85,-.68,-.29,0,.29,.68,.85,.971,1];
  const rows=zs.map(z=>tx.map(t=>{
   const w=back?.698:.714-.037*Math.max(0,(-z-1.72)/.39),a=Math.abs(t);
   const hump=(back?.032:.041)*(1-t*t)+.010*Math.exp(-((a-.68)**2)/.009);
   return[t*w,belt(z)+.032+hump,z]
  }));
  B.grid(part,'paint',P,rows);
  const underside=rows.map(row=>row.map(([x,y,z])=>[x,y-.027,z]));B.grid(part,'trim',C.deep,underside,true);
  if(!back){
   // Folded, painted leading edge closes the bonnet above the lamps and upper grille.
   const lip=rows[0].map(([x,y,z])=>[x,.737+.005*(1-(x/.72)**2),-2.139+.012*(Math.abs(x)/.72)**3]);
   B.grid(part,'paint',P,[rows[0],rows[0].map(([x,y,z])=>[x,y-.012,z-.017]),lip],true);
   B.grid(part,'trim',C.seam,[lip,lip.map(([x,y,z])=>[x,y-.008,z+.001])],true);
  }
  for(const i of [0,tx.length-1])B.grid(part,'paint',C.shade,rows.map((r,j)=>[r[i],underside[j][i]]));
  for(const i of [0,rows.length-1])B.grid(part,'paint',C.shade,rows[i].map((p,j)=>[p,underside[i][j]]));
  for(const s of [-1,1]){
   B.line(part,'trim',C.inner,[[s*.49,belt(zmin+.16)+.022,zmin+.16],[s*.19,belt((zmin+zmax)/2)+.025,(zmin+zmax)/2],[s*.51,belt(zmax-.13)+.021,zmax-.13]],.022,5)
  }
 }
 deck('hood',-2.092,-.827,12,false);deck('trunk',1.328,2.101,8,true);
}
function makeCabin(B){
 const roofXs=[[-.324,.596],[-.211,.624],[.06,.649],[.55,.645],[.724,.621],[.814,.592]];
 const roofYs=[[-.324,1.377],[-.211,1.421],[.07,1.447],[.46,1.450],[.663,1.429],[.814,1.374]];
 const rx=z=>interp(roofXs,z),ry=z=>interp(roofYs,z);
 const zs=shortCuts(-.324,.814,8,[...roofYs.map(a=>a[0])]);
 B.grid('chassis','paint',C.body,zs.map(z=>[-1,-.958,-.878,-.6,0,.6,.878,.958,1].map(t=>[t*rx(z),ry(z)-.049*t*t-.008*Math.abs(t)**8,z])));
 for(const s of [-1,1]){
  B.line('chassis','paint',C.edge,zs.map(z=>[s*rx(z),ry(z)-.056,z]),.014);
  const F=s<0?'doorFL':'doorFR',R=s<0?'doorRL':'doorRR',Q=s<0?'fenderRL':'fenderRR';
  // A- and C-pillars bridge the lower belt to the arched roof edge, without filling the windows.
  B.grid('chassis','paint',C.body,[
   [[s*.800,.884,-.860],[s*.814,.906,-.778]],
   [[s*.713,1.127,-.617],[s*.728,1.132,-.538]],
   [[s*.597,1.355,-.320],[s*.636,1.369,-.232]]
  ]);
  B.grid(Q,'paint',C.body,[
   [[s*.614,1.358,.709],[s*.595,1.342,.839]],
   [[s*.693,1.165,.912],[s*.663,1.182,1.060]],
   [[s*.799,.929,1.138],[s*.733,.956,1.356]]
  ]);
  B.grid('chassis','trim',C.plastic,[
   [[s*.793,.889,.128],[s*.793,.895,.204]],
   [[s*.630,1.357,.124],[s*.632,1.356,.203]]
  ]);
  const sideGlass=(part,lo,hi,q1,q2)=>{
   const a=[s*.802,belt(lo)+.029,lo],b=[s*.804,belt(hi)+.029,hi],c=[s*(rx(q2)-.010),ry(q2)-.067,q2],d=[s*(rx(q1)-.010),ry(q1)-.067,q1];
   B.grid(part,'glass',C.glass,[ [a,b],[d,c] ]);
   for(const [v,w] of [[a,b],[b,c],[c,d],[d,a]])B.line(part,'trim',C.seam,[v,w],.013,5);
   // Rubbed aluminium edge on a door attached to the same physics nodes as its glass.
   B.line(part,'satin',C.darkmetal,[[s*.826,belt(lo)+.012,lo],[s*.833,belt(hi)+.012,hi]],.010,5);
   B.grid(part,'paint',C.edge,[[[s*(width(lo)-.014),belt(lo),lo],[s*.803,belt(lo)+.027,lo]],[[s*(width(hi)-.014),belt(hi),hi],[s*.804,belt(hi)+.027,hi]]]);
   B.grid(part,'trim',C.vinyl,[[[s*.788,.388,(lo+.050)],[s*.787,belt(lo)-.025,lo]],[[s*.791,.389,hi-.07],[s*.794,belt(hi)-.025,hi]]]);
   const center=(lo+hi)*.5;B.box(part,'trim',C.plastic,[s*.757,.649,center],[.089,.065,Math.min(.46,hi-lo-.14)]);
   B.line(part,'satin',C.darkmetal,[[s*.752,.72,lo+.14],[s*.738,.727,lo+.21],[s*.745,.73,lo+.27]],.011);
  };
  sideGlass(F,-.775,.114,-.216,.099);sideGlass(R,.202,1.127,.211,.695);
  const m=s<0?'mirrorL':'mirrorR';
  B.grid(F,'trim',C.seam,[[[s*.806,.901,-.786],[s*.806,.902,-.636]],[[s*.762,1.003,-.665],[s*.761,1.005,-.639]]]);
  B.rod(m,'trim',C.black,[s*.809,.933,-.701],[s*.913,.959,-.681],.038,.036,7);
  const p0=[s*.922,.96,-.717];B.ell(m,'paint',C.body,p0,[.101,.063,.078],rad(.05,0,s*.035),12,7);
  B.box(m,'trim',C.rubber,[s*.937,.958,-.677],[.147,.091,.058],rad(0,s*.18,s*.04));
  B.box(m,'satin',0xa2c2cd,[s*.944,.961,-.648],[.125,.069,.009],rad(0,s*.18,s*.04));
 }
 function win(front){
  const n=front?'glassFront':'glassRear',rows=[];
  for(const a of [0,.03,.24,.50,.76,.97,1]){
   const y=front?.90+a*.422:.955+a*.366,w=front?.760-a*.164:.719-a*.127,z=front?-.812+a*.488:1.324-a*.510;
   rows.push([-1,-.54,0,.54,1].map(t=>[w*t,y+(.031+.020*a)*(1-t*t),z+(front?-.020:.018)*(1-a)*(1-t*t)]));
  }
  B.grid(n,'glass',C.glass,rows,front);
  B.line(n,'trim',C.seam,rows[0],.014);B.line(n,'trim',C.seam,rows.at(-1),.014);
  for(const end of [0,4])B.line(n,'trim',C.seam,rows.map(r=>r[end]),.012);
  if(!front){
   for(let j=1;j<=7;j++){
    const a=.1+.095*j,w=.719-a*.122,y=.955+a*.409,z=1.324-a*.505;
    B.line(n,'satin',0x907864,[[-w*.94,y+.007,z+.002],[0,y+.031,z+.019],[w*.94,y+.007,z+.002]],.0018,4)
   }
  }else{
   // Wipers stay on the scuttle, not the detachable glass.
   for(const a of [-.40,.31]){
    B.line('chassis','trim',C.rubber,[[a,.90,-.825],[a-.063,.931,-.796],[a-.207,.944,-.775]],.008,5);
    B.line('chassis','trim',C.plastic,[[a-.330,.929,-.786],[a-.170,.947,-.772],[a+.037,.956,-.760]],.011,5)
   }
  }
 }
 win(true);win(false);
 // parcel deck and padded interior, visible through real glazing and after a door detaches.
 B.box('chassis','trim',C.plastic,[0,.884,1.128],[1.41,.067,.40]);
 B.box('chassis','brake',0x962639,[0,.937,1.248],[.268,.038,.058]);
 B.box('chassis','trim',C.rubber,[0,.769,-.598],[1.414,.176,.291],rad(.035));
 B.box('chassis','trim',C.vinyl,[0,.862,-.595],[1.416,.056,.265],rad(.055));
 for(let k=0;k<5;k++)B.box('chassis','trim',C.black,[-.132+.060*k,.845,-.441],[.043,.043,.015]);
 for(const x of [-.35,.35]){
  B.ell('chassis','trim',C.vinyl,[x,.456,-.075],[.277,.106,.291],rad(.04),12,7);
  B.box('chassis','trim',C.cloth,[x,.536,-.068],[.359,.049,.424],rad(.055));
  B.box('chassis','trim',C.seat,[x,.742,.168],[.472,.460,.145],rad(.135));
  B.box('chassis','trim',C.cloth,[x,.741,.084],[.328,.352,.034],rad(.135));
  for(const d of [-.074,.074])B.rod('chassis','satin',C.steel,[x+d,.919,.192],[x+d,1.057,.211],.009,.009,5);
  B.box('chassis','trim',C.seat,[x,1.047,.212],[.25,.148,.127],rad(.08));
  for(const px of [-.118,-.06,0,.06,.118])B.line('chassis','trim',C.seat,[[x+px,.545,-.245],[x+px,.568,.072]],.003);
 }
 B.box('chassis','trim',C.seat,[0,.488,.828],[1.291,.145,.451],rad(.035));
 B.box('chassis','trim',C.seat,[0,.696,1.019],[1.289,.411,.159],rad(.115));
 for(const x of [-.37,.37])B.box('chassis','trim',C.vinyl,[x,.902,1.049],[.252,.132,.153],rad(.07));
 B.box('chassis','trim',C.plastic,[0,.471,-.186],[.20,.142,.522],rad(-.10));
 B.rod('chassis','trim',C.rubber,[0,.527,-.181],[0,.665,-.184],.025,.014);
 B.ell('chassis','trim',C.black,[0,.671,-.183],[.03,.024,.031]);
 B.rod('chassis','trim',C.rubber,[-.351,.80,-.48],[-.351,.837,-.384],.035);
 B.poly('chassis','trim',C.black,new T.TorusGeometry(.141,.016,7,30),[-.351,.831,-.361],rad(-.31));
 for(const aa of [-.10,PI+.10,PI*1.5]){
  B.rod('chassis','trim',C.plastic,[-.351,.831,-.361],[-.351+.130*Math.cos(aa),.831+.130*Math.sin(aa),-.361-.036*Math.sin(aa)],.016,.009,7);
 }
 B.box('chassis','trim',C.vinyl,[-.351,.832,-.355],[.103,.073,.043],rad(-.3));
 B.box('chassis','trim',C.rubber,[-.345,.880,-.478],[.356,.11,.079],rad(.03));
 for(const [x,r] of [[-.418,.042],[-.302,.040]]){
  B.ell('chassis','satin',C.darkmetal,[x,.878,-.436],[r,.8*r,.007]);
  B.line('chassis','trim',C.red,[[x,.877,-.426],[x+.014,.895,-.426]],.003);
 }
}
const GLYPH={
 'S':['1111','1000','1000','1111','0001','0001','1111'],'4':['1001','1001','1001','1111','0001','0001','0001'],
 '0':['0110','1001','1001','1001','1001','1001','0110'],'2':['1110','0001','0001','0110','1000','1000','1111'],
 '1':['010','110','010','010','010','010','111'],'7':['1111','0001','0010','0010','0100','0100','0100'],
 'P':['1110','1001','1001','1110','1000','1000','1000'],'A':['0110','1001','1001','1111','1001','1001','1001'],
 'L':['100','100','100','100','100','100','111'],'I':['111','010','010','010','010','010','111'],
 'D':['1110','1001','1001','1001','1001','1001','1110'],'E':['1111','1000','1000','1110','1000','1000','1111'],
 '·':['0','0','0','1','0','0','0'],' ':['0','0','0','0','0','0','0']
};
function text3(B,part,mat,col,str,xc,yc,zc,width,h,sign){
 const chars=[...str].map(v=>GLYPH[v]||GLYPH[' ']),sum=chars.reduce((a,f)=>a+f[0].length+1,-1),cw=width/sum,ch=h/7;
 let xbase=-width/2;
 for(const f of chars){
  for(let row=0;row<7;row++)for(let j=0;j<f[0].length;j++){
   if(f[row][j]!=='1')continue;let e=j+1;while(e<f[0].length&&f[row][e]==='1')e++;
   const x0=xc+(xbase+j*cw)*sign,x1=xc+(xbase+e*cw)*sign,y0=yc+h*.5-row*ch,y1=y0-ch;
   B.face(part,mat,col,[[x0,y0,zc],[x1,y0,zc],[x1,y1,zc],[x0,y1,zc]]);j=e-1;
  }
  xbase+=cw*(f[0].length+1)
 }
}
function makeEnds(B){
 for(const f of [-1,1]){
  const front=f<0,bum=front?'frontBumper':'rearBumper';
  const zz=(x,dist)=>f*(dist-.096*(Math.abs(x)/.855)**4);
  const w=.855,center=front?2.245:2.232;
  // Wraparound energy-absorbing cover: the side wings and lower lip are part of the same cage.
  const profile=[[-.042,.239],[-.008,.266],[.000,.331],[.000,.432],[-.003,.513],[-.026,.540],[-.103,.553]];
  B.grid(bum,'paint',C.body,profile.map(([dz,y])=>[-1,-.962,-.883,-.70,-.47,0,.47,.70,.883,.962,1].map(t=>[t*w,y,zz(t*w,center+dz)])),front);
  B.grid(bum,'trim',C.rubber,[[.472,center+.008],[.507,center+.010],[.517,center+.003]].map(([y,z])=>[-1,-.962,-.883,-.70,-.47,0,.47,.70,.883,.962,1].map(t=>[t*w,y,zz(t*w,z)])));
  for(const s of [-1,1]){
   // Side return shares each vertex of the rounded face profile; it overlaps
   // the wheel-side hem so the undamaged bumper has no sky-coloured slits.
   const end=f*1.900;
   B.grid(bum,'paint',C.body,profile.map(([dz,y])=>[[s*w,y,zz(w,center+dz)],
     [s*(w+.002),y,f*2.071],[s*(sideX(end,y)+.005),y,end]]),s*f>0);
   B.grid(bum,'trim',C.inner,[[[s*(sideX(end,.239)+.005),.239,end],[s*(sideX(end,.545)+.005),.545,end]],
                    [[s*(sideX(end,.239)-.042),.239,end],[s*(sideX(end,.545)-.038),.545,end]]]);
   B.line(bum,'trim',C.rubber,[[s*(w+.003),.501,zz(w,center+.009)],[s*(w+.006),.498,f*2.068],[s*(sideX(end,.495)+.012),.495,end]],.017);
  }
  if(front){
   B.box(bum,'trim',C.black,[0,.341,-2.242],[.928,.078,.017]);
   for(const x of [-.42,-.28,-.14,0,.14,.28,.42])B.box(bum,'trim',C.plastic,[x,.342,-2.256],[.016,.07,.009]);
   B.line(bum,'paint',C.edge,[[-.734,.264,-2.17],[-.49,.252,-2.21],[0,.25,-2.217],[.49,.252,-2.21],[.734,.264,-2.17]],.013);
  }
  const py=front?.433:.705,pz=f*(front?2.256:2.156),pp=front?bum:'trunk',dir=front?-1:1;
  // Plate region and embossed original registration; no textures or external fonts.
  B.box(pp,'trim',C.black,[0,py,pz],[.452,.107,.013]);
  B.box(pp,'trim',C.ivory,[0,py,pz+f*.009],[.428,.093,.012]);
  B.box(pp,'trim',0x315e8c,[-.194*dir,py,pz+f*.016],[.034,.092,.008]);
  text3(B,pp,'trim',C.black,'S4·202',.013*dir,py,pz+f*.021,.322,.059,dir);
  for(const s of [-1,1]){
   const part=(front?'lampF':'lampR')+(s<0?'L':'R');
   const lampz=x=>f*((front?2.151:2.155)-(front?.021:.055)*(Math.abs(x)/.820)**4),min=front?.331:.360,max=.808;
   const cols=[min,min+.016,(min+max)/2,max-.027,max],yb=front?.554:.606,yt=front?.716:.807;
   B.grid(part,'trim',C.seam,[yb-.017,yt+.012].map(y=>cols.map(x=>[s*x,y,lampz(x)-f*.016])),front);
   // Wrapped outer corner makes lamp visible in side view.
   B.grid(part,front?'light':'brake',front?C.amber:C.red,[[[s*.794,yb,lampz(.794)],[s*.794,yt,lampz(.794)]],[[s*.836,yb+.007,f*1.993],[s*.836,yt-.008,f*1.993]]]);
   if(front){
    B.grid(part,'satin',C.steel,[yb+.001,yt-.003].map(y=>[min+.013,.53,.694].map(x=>[s*x,y,lampz(x)])));
    for(const [cx,hh,ww] of [[.435,.057,.086],[.600,.056,.080]]){
     B.ell(part,'satin',C.chrome,[s*cx,(yb+yt)/2,lampz(cx)+f*.002],[ww,hh,.027],IDQ,14,7);
     B.ell(part,'light',0xe8e8d2,[s*cx,(yb+yt)/2,lampz(cx)+f*.019],[ww*.63,hh*.64,.016],IDQ,12,6);
    }
    B.grid(part,'light',C.amber,[yb+.001,yt-.004].map(y=>[.703,.749,.798].map(x=>[s*x,y,lampz(x)+f*.004])));
    B.grid(part,'lenses',0xc6dde2,[yb,yt].map(y=>cols.map(x=>[s*x,y,lampz(x)+f*.040])));
    for(let i=0;i<14;i++){const x=.348+i*.032;B.rod(part,'satin',i>10?0xe9b573:0xb8c9c6,[s*x,yb+.010,lampz(x)+f*.030],[s*x,yt-.013,lampz(x)+f*.030],.0022,.0022,4)}
    B.box(bum,'trim',C.seam,[s*.642,.351,zz(.642,2.246)],[.153,.063,.032]);
    B.box(bum,'light',0xe3d8b8,[s*.642,.353,zz(.642,2.257)],[.128,.043,.024]);
   }else{
    B.grid(part,'brake',C.red,[yb,yt].map(y=>cols.map(x=>[s*x,y,lampz(x)+f*.015])));
    for(const [lo,hi,mat,cl] of [[.377,.467,'light',0xe5ddd4],[.485,.683,'brake',C.redOn],[.696,.804,'light',C.amber]]){
     B.grid(part,mat,cl,[yt-.081,yt-.017].map(y=>[lo,(lo+hi)*.5,hi].map(x=>[s*x,y,lampz(x)+f*.019])));
    }
    for(let j=0;j<4;j++)B.line(part,'trim',0x943642,cols.map(x=>[s*x,yb+.018+j*.025,lampz(x)+f*.021]),.003,4);
   }
  }
 }
 // Rear valance, centre plinth and crease: all go with the boot lid.
 B.grid('trunk','paint',C.body,[[.565,2.110],[.620,2.132],[.796,2.140],[.872,2.112],[.914,2.100]].map(([y,z])=>[-.815,-.70,-.35,0,.35,.70,.815].map(x=>[x,y,z-.084*(Math.abs(x)/.82)**4])));
 B.box('trunk','trim',C.black,[0,.783,2.151],[.254,.022,.021]);
 text3(B,'trunk','satin',C.chrome,'PALISADE',-.490,.847,2.129,.204,.023,1);
 text3(B,'trunk','satin',C.chrome,'S4',.616,.842,2.109,.079,.031,1);
 // The upper grille is mounted to the nose carrier, independent of the bonnet.
 B.slab('frontBumper','trim',C.seam,[[-.327,.556],[.327,.556],[.351,.722],[-.351,.722]],-2.139,-2.087);
 for(let i=0;i<5;i++){
  const y=.575+i*.029,x=.315+i*.005;
  B.box('frontBumper','satin',i===4?C.chrome:C.darkmetal,[0,y,-2.145],[2*x,.010,.020]);
 }
 for(const x of [-.221,-.10,.10,.221])B.box('frontBumper','trim',C.black,[x,.639,-2.139],[.011,.150,.021]);
 // Palisade shield: enamel shape with graphic two-peak motif.
 B.slab('frontBumper','satin',C.chrome,[[-.038,.676],[.038,.676],[.031,.635],[0,.616],[-.031,.635]],-2.159,-2.143);
 B.slab('frontBumper','trim',C.deep,[[-.030,.669],[.030,.669],[.024,.638],[0,.623],[-.024,.638]],-2.163,-2.159);
 B.line('frontBumper','satin',C.ivory,[[-.020,.641,-2.166],[-.009,.661,-2.166],[.001,.644,-2.166],[.010,.656,-2.166],[.019,.640,-2.166]],.0023,4);
}
function makeEngine(B){
 const e='engine';
 // A transverse four-cylinder and gearbox have real cage/mounts, separate from the apron.
 B.box(e,'satin',0x66757d,[-.011,.527,-1.293],[.575,.298,.390],rad(.035));
 B.box(e,'satin',C.darkmetal,[-.025,.383,-1.271],[.442,.077,.316]);
 B.box(e,'satin',0x89969a,[-.019,.667,-1.308],[.552,.086,.380]);
 B.box(e,'trim',C.plastic,[-.017,.726,-1.302],[.506,.064,.253]);
 B.box(e,'satin',0x6a8087,[-.018,.768,-1.302],[.484,.025,.202]);
 for(let j=0;j<4;j++){
  const x=-.206+.125*j;
  B.rod(e,'satin',C.chrome,[x,.74,-1.398],[x,.74,-1.457],.032,.026);
  B.line(e,'trim',C.rubber,[[x,.769,-1.324],[x,.789,-1.274],[x-.026,.763,-1.211],[-.227,.731,-1.19]],.009,6);
  B.line(e,'satin',C.darkmetal,[[x,.646,-1.476],[x,.620,-1.536],[x*.75,.490,-1.503],[.05,.44,-1.453]],.027,7);
 }
 for(const zz of [-1.365,-1.338,-1.312])B.rod(e,'satin',C.chrome,[-.22,.782,zz],[.21,.782,zz],.005,.005,5);
 B.rod(e,'trim',C.black,[.131,.778,-1.244],[.131,.792,-1.244],.030,.030,10);
 B.rod(e,'trim',0xe8a33b,[.131,.793,-1.244],[.131,.799,-1.244],.019,.019,9);
 B.box(e,'satin',C.darkmetal,[.326,.483,-1.284],[.212,.177,.202],rad(.08));
 B.box(e,'trim',C.black,[.329,.628,-1.493],[.172,.113,.211]);
 for(let j=0;j<7;j++)B.box(e,'trim',C.plastic,[.330,.688,-1.577+j*.027],[.145,.009,.009]);
 B.line(e,'trim',C.rubber,[[.321,.656,-1.487],[.316,.709,-1.357],[.242,.705,-1.206],[.11,.689,-1.159]],.033);
 B.box('chassis','trim',C.rubber,[-.48,.587,-1.553],[.203,.110,.215]);
 for(const x of [-.54,-.411])B.rod('chassis','satin',C.chrome,[x,.637,-1.618],[x,.659,-1.618],.016,.016,8);
 B.box('chassis','trim',0xd3cbb9,[.481,.571,-1.057],[.115,.137,.147]);
 B.rod('chassis','trim',C.darkmetal,[.481,.627,-1.055],[.481,.648,-1.055],.035);
 B.box('chassis','trim',C.rubber,[0,.551,-1.864],[1.132,.236,.065]);
 for(let k=0;k<11;k++)B.box('chassis','satin',0x63767b,[0,.451+k*.019,-1.903],[1.046,.009,.012]);
}
// Rest-space triangular coordinates of a vertex (two in-plane coordinates + signed altitude).
// Reconstruct from the ACTUAL three current mass positions and their current normal.
// Up to two nearby well-conditioned triangles blend. Any rigid motion is reproduced exactly.
function bindSkin(B,sim,group,mats){
 const cache=new Map(),restFrames=new Map(),points=[],draws=[],N=sim.nodes;
 const partIds=Object.fromEntries(Object.entries(sim.parts||{}).map(([k,v])=>[k,v.nodes||[]]));
 if(!partIds.chassis)for(let i=0;i<N.length;i++)(partIds[N[i].part||'chassis']??=[]).push(i);
 const tri=(ia,ib,ic)=>{
  const key=(ia*N.length+ib)*N.length+ic;if(restFrames.has(key))return restFrames.get(key);
  const a=N[ia],b=N[ib],c=N[ic];
  const bx=b.rx-a.rx,by=b.ry-a.ry,bz=b.rz-a.rz,cx=c.rx-a.rx,cy=c.ry-a.ry,cz=c.rz-a.rz,
   r00=bx*bx+by*by+bz*bz,r01=bx*cx+by*cy+bz*cz,r11=cx*cx+cy*cy+cz*cz,det=r00*r11-r01*r01;
  if(det<1e-10){restFrames.set(key,null);return null}
  const inv=1/Math.sqrt(det),nx=(by*cz-bz*cy)*inv,ny=(bz*cx-bx*cz)*inv,nz=(bx*cy-by*cx)*inv;
  const span=Math.max(r00,r11,r00+r11-2*r01),areaQuality=Math.sqrt(det)/Math.max(span,.000001);
  const frame={a,b,c,ax:a.rx,ay:a.ry,az:a.rz,bx,by,bz,cx,cy,cz,nx,ny,nz,
   rx:a.rx,ry:a.ry,rz:a.rz,rbx:bx,rby:by,rbz:bz,rcx:cx,rcy:cy,rcz:cz,rnx:nx,rny:ny,rnz:nz,
   r00,r01,r11,invDet:1/det,span,quality:areaQuality};
  restFrames.set(key,frame);return frame
 };
 const selected=new Set();
 const bind=(pn,x,y,z)=>{
  const key=pn+':'+Math.round(x*1e5)+','+Math.round(y*1e5)+','+Math.round(z*1e5);let id=cache.get(key);if(id!==undefined)return id;
  const list=partIds[pn];if(!list?.length)throw Error('Missing physical body for '+pn);
  const ids=list.map(i=>{const n=N[i];return [i,(x-n.rx)**2+(y-n.ry)**2+(z-n.rz)**2]})
   .sort((a,b)=>a[1]-b[1]).slice(0,7).map(v=>v[0]).sort((a,b)=>a-b);
  let best=null,second=null;
  for(let i=0;i<ids.length-2;i++)for(let j=i+1;j<ids.length-1;j++)for(let k=j+1;k<ids.length;k++){
   const f=tri(ids[i],ids[j],ids[k]);if(!f||f.quality<.012)continue;
   const xx=x-f.rx,yy=y-f.ry,zz=z-f.rz,
   uvd=xx*f.rbx+yy*f.rby+zz*f.rbz,vvd=xx*f.rcx+yy*f.rcy+zz*f.rcz;
   const u=(f.r11*uvd-f.r01*vvd)*f.invDet,v=(f.r00*vvd-f.r01*uvd)*f.invDet,
    h=xx*f.rnx+yy*f.rny+zz*f.rnz,neg=Math.max(0,-u)+Math.max(0,-v)+Math.max(0,u+v-1);
   const cx=f.rx+(f.rbx+f.rcx)/3-x,cy=f.ry+(f.rby+f.rcy)/3-y,cz=f.rz+(f.rbz+f.rcz)/3-z;
   const score=.0001+h*h+neg*neg*f.span*1.25+.045*(cx*cx+cy*cy+cz*cz)+f.span*(.004+.00075/f.quality);
   if(!second||score<second.score){
    const tryF={f,u,v,h,score};if(!best||score<best.score){second=best;best=tryF}else second=tryF
   }
  }
  if(!best)throw Error('Skin needs three non-collinear nodes: '+pn);
  selected.add(best.f);if(second)selected.add(second.f);id=points.length;
  const ratio=second?Math.pow(best.score/second.score,2):0;
  points.push({p:best,q:second,blend:ratio/(1+ratio),x,y,z});cache.set(key,id);return id
 };
 for(const [name,b] of Object.entries(B.b)){
  const g=new T.BufferGeometry(),pos=new T.Float32BufferAttribute(b.p,3).setUsage(T.DynamicDrawUsage);
  g.setAttribute('position',pos);g.setAttribute('color',new T.Float32BufferAttribute(b.c,3));g.setIndex(b.ix);
  g.computeVertexNormals();g.attributes.normal.setUsage(T.DynamicDrawUsage);
  const mesh=new T.Mesh(g,mats[name]);mesh.name='live node skin / '+name;
  mesh.castShadow=name!=='glass'&&name!=='lenses';mesh.receiveShadow=mesh.castShadow;mesh.frustumCulled=false;
  if(name==='glass'||name==='lenses')mesh.renderOrder=2;
  group.add(mesh);
  const map=new Uint32Array(b.parts.length);
  for(let i=0;i<b.parts.length;i++)map[i]=bind(b.parts[i],b.p[i*3],b.p[i*3+1],b.p[i*3+2]);
  draws.push({g,pos,map,mesh})
 }
 const frames=[...selected]; // Only active frames are touched on subsequent render ticks.
 function update(){
  for(const f of frames){
   const {a,b,c}=f;f.ax=a.x;f.ay=a.y;f.az=a.z;
   const bx=f.bx=b.x-a.x,by=f.by=b.y-a.y,bz=f.bz=b.z-a.z,cx=f.cx=c.x-a.x,cy=f.cy=c.y-a.y,cz=f.cz=c.z-a.z;
   const nx=by*cz-bz*cy,ny=bz*cx-bx*cz,nz=bx*cy-by*cx,len=Math.sqrt(nx*nx+ny*ny+nz*nz);
   if(len>.000001){f.nx=nx/len;f.ny=ny/len;f.nz=nz/len}
  }
  for(const p of points){
   const a=p.p,f=a.f;
   let x=f.ax+f.bx*a.u+f.cx*a.v+f.nx*a.h,y=f.ay+f.by*a.u+f.cy*a.v+f.ny*a.h,z=f.az+f.bz*a.u+f.cz*a.v+f.nz*a.h;
   if(p.q){const b=p.q,j=b.f;
    x+=(j.ax+j.bx*b.u+j.cx*b.v+j.nx*b.h-x)*p.blend;
    y+=(j.ay+j.by*b.u+j.cy*b.v+j.ny*b.h-y)*p.blend;
    z+=(j.az+j.bz*b.u+j.cz*b.v+j.nz*b.h-z)*p.blend
   }
   p.x=x;p.y=y;p.z=z
  }
  for(const {g,pos,map} of draws){const a=pos.array;for(let i=0,j=0;i<map.length;i++){
    const p=points[map[i]];a[j++]=p.x;a[j++]=p.y;a[j++]=p.z
   }pos.needsUpdate=true;g.computeVertexNormals()}
 }
 return {update,vertices:points.length,frames:frames.length}
}
function staticMesh(b,mats,parent,label){
 for(const [key,a] of Object.entries(b.b)){
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(a.p,3));
  g.setAttribute('color',new T.Float32BufferAttribute(a.c,3));g.setIndex(a.ix);g.computeVertexNormals();
  const mesh=new T.Mesh(g,mats[key]);mesh.name=label;mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh)
 }
}
function createWheel(parent,w,nodes,mats){
 const side=w.side,hub=nodes[w.hub],wheel=new T.Group(),spin=new T.Group();
 wheel.name='upright '+w.key;spin.name='spinning alloy '+w.key;wheel.add(spin);parent.add(wheel);
 const b=new Builder(),dummy='wheel',Q=rad(0,PI/2);const rr=(a,r,x)=>[x,r*Math.cos(a),r*Math.sin(a)];
 b.poly(dummy,'satin',C.darkmetal,new T.CylinderGeometry(.194,.194,.155,32,1,true),[0,0,0],rad(0,0,PI/2));
 for(const sx of [-1,1]){
  b.poly(dummy,'satin',C.chrome,new T.TorusGeometry(.194,.012,6,36),[sx*.081,0,0],Q);
  b.poly(dummy,'satin',C.darkmetal,new T.TorusGeometry(.181,.008,6,36),[sx*.076,0,0],Q);
 }
 // The alloy is an original pierced five-turbine design, not a textured disc.
 for(let k=0;k<5;k++){
  const a=TAU*k/5;
  const outline=[[a-.43,.057],[a-.13,.149],[a-.22,.188],[a+.08,.189],[a+.18,.157],[a+.33,.064]];
  const front=outline.map(([t,r])=>rr(t,r,side*(.097-.017*(r/.19))));
  const back=outline.map(([t,r])=>rr(t,r,side*.042));
  b.face(dummy,'satin',C.chrome,front);b.face(dummy,'satin',C.darkmetal,back.slice().reverse());
  for(let j=0;j<front.length;j++){let i=(j+1)%front.length;b.face(dummy,'satin',C.darkmetal,[front[j],back[j],back[i],front[i]])}
  const [x,y,z]=rr(a+.03,.043,side*.105);
  b.rod(dummy,'satin',C.steel,[side*.084,y,z],[x,y,z],.011,.010,6)
 }
 b.rod(dummy,'satin',C.chrome,[side*.056,0,0],[side*.095,0,0],.073,.063,15);
 b.rod(dummy,'satin',C.deep,[side*.096,0,0],[side*.100,0,0],.027,.026,10);
 // Rotor follows the hub and wheel rotation, while the caliper stays on the upright.
 b.rod(dummy,'satin',C.darkmetal,[side*.008,0,0],[side*.030,0,0],.143,.143,27);
 b.poly(dummy,'satin',C.steel,new T.TorusGeometry(.122,.003,4,30),[side*.032,0,0],Q);
 b.rod(dummy,'trim',C.rubber,[side*.080,.128,.120],[side*.088,.139,.129],.004,.003,5);
 staticMesh(b,mats,spin,'wheel alloy, lugs, disc and valve');
 const nonspin=new Builder();nonspin.box(dummy,'satin',C.darkmetal,[side*.038,.016,.129],[.053,.091,.045],rad(-.09));
 staticMesh(nonspin,mats,wheel,'brake caliper');
 const n=w.tread[0].length,rings=n*2;
 // Each cross section runs across both shoulders and has local longitudinal grooves.
 // Sidewall interpolation uses the actual rim and pressure-ring nodes, not a rigid tyre torus.
 const sm=[
  [-.01,0,0,0x293034],[-.11,.26,0,0x343b3c],[-.14,.47,0,0x2a3033],[-.11,.73,.002,0x343839],
  [-.032,.94,.004,0x292c2e],[.038,1,.014,0x303437],[.13,1,.018,0x36393a],[.175,1,.018,0x323535],
  [.192,1,.014,0x202527],[.216,1,.020,0x353838],[.445,1,.021,0x353839],[.470,1,.016,0x202527],
  [.500,1,.022,0x343737],[.74,1,.020,0x343737],[.77,1,.015,0x202527],[.80,1,.019,0x363939],
  [.965,1,.013,0x343838],[1.030,.94,.004,0x292d2f],[1.115,.73,.002,0x333839],
  [1.140,.47,0,0x282e31],[1.108,.26,0,0x353b3c],[1.01,0,0,0x293034]
 ];
 const count=sm.length,pts=new Float32Array(count*rings*3),cols=[],ix=[];
 for(let i=0;i<rings;i++)for(let j=0;j<count;j++){
  const cc=rgb(sm[j][3]);cols.push(cc.r,cc.g,cc.b);
  if(j===count-1)continue;const a=i*count+j,d=((i+1)%rings)*count+j;ix.push(a,d,d+1,a,d+1,a+1)
 }
 const geom=new T.BufferGeometry(),pos=new T.BufferAttribute(pts,3).setUsage(T.DynamicDrawUsage);
 geom.setAttribute('position',pos);geom.setAttribute('color',new T.Float32BufferAttribute(cols,3));geom.setIndex(ix);
 const tire=new T.Mesh(geom,mats.trim);tire.frustumCulled=false;tire.castShadow=tire.receiveShadow=true;tire.name='live pneumatic casing '+w.key;parent.add(tire);
 const mat4=new T.Matrix4(),right=V(),up=V(),back=V(),fakeA=V(),fakeB=V();
 // Dynamic strut, coil and three locating arms remain visible after shell deformation.
 const struts=[],strutG=new T.Group();strutG.name='suspension '+w.key;parent.add(strutG);
 const addLink=(nodeID,col,r,coil)=>{
  if(!nodes[nodeID])return;
  const g=new T.Group(),q=new Builder();
  q.rod(dummy,'satin',col,[0,0,0],[0,coil?.53:1,0],r,r,7);
  if(coil){
   q.rod(dummy,'satin',C.chrome,[0,.40,0],[0,1,0],r*.58,r*.58,8);
   const p=[];for(let i=0;i<=36;i++){const a=i/36*TAU*4.5;p.push([.060*Math.cos(a),.30+i/36*.58,.060*Math.sin(a)])}
   q.line(dummy,'satin',0x444c4d,p,.008,4);
  }
  staticMesh(q,mats,g,'suspension linkage');strutG.add(g);struts.push([g,nodes[nodeID]])
 };
 addLink(w.anchor,0x857261,.023,true);for(const id of [w.lower,w.fore,w.aft])addLink(id,0x4d5657,.016,false);
 const cs=Float32Array.from({length:rings},(_,i)=>Math.cos(TAU*i/rings)),
  sn=Float32Array.from({length:rings},(_,i)=>Math.sin(TAU*i/rings));
 function update(){
  const rt=w.right,uu=w.up,ff=w.forward;
  right.set(rt.x,rt.y,rt.z);up.set(uu.x,uu.y,uu.z);back.set(-ff.x,-ff.y,-ff.z);
  wheel.position.set(hub.x,hub.y,hub.z);wheel.quaternion.setFromRotationMatrix(mat4.makeBasis(right,up,back));spin.rotation.x=-w.angle;
  strutG.visible=!w.detached;
  if(strutG.visible)for(const [g,n] of struts){
   const dir=fakeA.set(n.x-hub.x,n.y-hub.y,n.z-hub.z),len=dir.length();
   g.position.copy(wheel.position);g.scale.set(1,Math.max(.001,len),1);if(len>.00001)g.quaternion.setFromUnitVectors(U,dir.multiplyScalar(1/len))
  }
  const ca=Math.cos(w.angle),sa=Math.sin(w.angle);
  let p=0;for(let i=0;i<rings;i++){
   const k=i>>1,j=(k+1)%n,mid=i%2!==0,al=nodes[w.tread[0][k]],ar=nodes[w.tread[1][k]],
    bl=nodes[w.tread[0][j]],br=nodes[w.tread[1][j]];
   let lx=al.x,ly=al.y,lz=al.z,rx=ar.x,ry=ar.y,rz=ar.z;
   if(mid){lx=(lx+bl.x)*.5;ly=(ly+bl.y)*.5;lz=(lz+bl.z)*.5;rx=(rx+br.x)*.5;ry=(ry+br.y)*.5;rz=(rz+br.z)*.5}
   let dx=(lx+rx)*.5-hub.x,dy=(ly+ry)*.5-hub.y,dz=(lz+rz)*.5-hub.z;
   const lateral=dx*rt.x+dy*rt.y+dz*rt.z;dx-=lateral*rt.x;dy-=lateral*rt.y;dz-=lateral*rt.z;
   const inv=1/Math.max(.002,Math.hypot(dx,dy,dz));dx*=inv;dy*=inv;dz*=inv;
   const a=cs[i]*ca-sn[i]*sa,b=sn[i]*ca+cs[i]*sa;
   const rimX=hub.x+(uu.x*a+ff.x*b)*.195,rimY=hub.y+(uu.y*a+ff.y*b)*.195,rimZ=hub.z+(uu.z*a+ff.z*b)*.195;
   for(const [t,frac,height] of sm){
    const hw=(t-.5)*.167,x0=rimX+rt.x*hw,y0=rimY+rt.y*hw,z0=rimZ+rt.z*hw;
    const h=height+(mid?.0048:0),tx=lx+(rx-lx)*t+dx*h,ty=ly+(ry-ly)*t+dy*h,tz=lz+(rz-lz)*t+dz*h;
    pts[p++]=x0+(tx-x0)*frac;pts[p++]=y0+(ty-y0)*frac;pts[p++]=z0+(tz-z0)*frac
   }
  }
  pos.needsUpdate=true;geom.computeVertexNormals()
 }
 return {update}
}
function makeWire(scene,sim,wheels){
 const items=sim.beams.map(b=>({a:sim.nodes[b.a],b:sim.nodes[b.b],beam:b,family:b.kind==='mount'?'mount':b.part==='chassis'?'frame':'sheet'}));
 for(const w of wheels){
  for(const l of w.links)items.push({a:l.a,b:l.b,family:'rubber'});
  for(const i of [w.anchor,w.lower,w.fore,w.aft])if(sim.nodes[i])items.push({a:sim.nodes[w.hub],b:sim.nodes[i],family:'strut',wheel:w});
  for(let j=0;j<w.tread[0].length;j+=2)for(let s=0;s<2;s++)items.push({a:sim.nodes[w.hub],b:sim.nodes[w.tread[s][j]],family:'bead'})
 }
 const g=new T.BufferGeometry(),pv=new Float32Array(items.length*6),cv=new Float32Array(pv.length),
  gp=new T.BufferAttribute(pv,3).setUsage(T.DynamicDrawUsage),gc=new T.BufferAttribute(cv,3).setUsage(T.DynamicDrawUsage);
 g.setAttribute('position',gp);g.setAttribute('color',gc);
 const m=new T.LineBasicMaterial({vertexColors:true,transparent:true,opacity:.91});
 const ln=new T.LineSegments(g,m);ln.frustumCulled=false;ln.name='actual structural and running-gear links';scene.add(ln);
 const pointG=new T.BufferGeometry(),ptA=new T.BufferAttribute(new Float32Array(sim.nodes.length*3),3).setUsage(T.DynamicDrawUsage);
 pointG.setAttribute('position',ptA);
 const pm=new T.PointsMaterial({color:0xe9f7f0,size:.045,sizeAttenuation:true});
 const dots=new T.Points(pointG,pm);dots.frustumCulled=false;dots.name='actual mass positions';scene.add(dots);
 const t={frame:rgb(0x49a8ef),mount:rgb(0xffcf6e),sheet:rgb(0x6bd9c3),rubber:rgb(0x5ca28b),strut:rgb(0xffa944),bead:rgb(0x9fe5c6),damage:rgb(0xff684e)};
 function update(){
  let p=0;for(const e of items){const broken=e.beam?.broken||e.wheel?.detached,c=e.beam&&(e.beam.yielded||Math.abs(e.beam.plastic||0)>.005)?t.damage:t[e.family],a=e.a,b=broken?a:e.b;
   pv[p]=a.x;cv[p++]=c.r;pv[p]=a.y;cv[p++]=c.g;pv[p]=a.z;cv[p++]=c.b;
   pv[p]=b.x;cv[p++]=c.r;pv[p]=b.y;cv[p++]=c.g;pv[p]=b.z;cv[p++]=c.b
  }
  for(let i=0;i<sim.nodes.length;i++){const n=sim.nodes[i];ptA.setXYZ(i,n.x,n.y,n.z)}
  ptA.needsUpdate=true;gp.needsUpdate=true;gc.needsUpdate=true
 }
 return {ln,dots,update}
}
export function createSedan(scene,vehicle){
 const sim=vehicle.sim??vehicle,physical=vehicle.gear?.wheels??sim.runningGear?.wheels??[],
  mats=mkMat(),solid=new T.Group(),B=new Builder();
 solid.name='PALISADE S4 / independent node-skinned assembly';scene.add(solid);
 makeShell(B);makeCabin(B);makeEnds(B);makeEngine(B);
 const skin=bindSkin(B,sim,solid,mats),wheels=Array.from(physical,w=>createWheel(solid,w,sim.nodes,mats));
 const wire=makeWire(scene,sim,physical);
 let shown=false,disposed=false;
 function setWire(value){shown=!!value;solid.visible=!shown;wire.ln.visible=wire.dots.visible=shown;if(shown)wire.update()}
 function update(dt=0){
  if(disposed)return;
  mats.brake.emissiveIntensity=.16+Math.min(1,Math.max(vehicle.controls?.brake||0,vehicle.controls?.handbrake||0))*.92;
  if(shown){wire.update();return}
  skin.update();for(const w of wheels)w.update()
 }
 function dispose(){
  if(disposed)return;disposed=true;const gs=new Set(),ms=new Set();
  for(const obj of [solid,wire.ln,wire.dots]){obj.traverse(o=>{if(o.geometry)gs.add(o.geometry);if(o.material)ms.add(o.material)});scene.remove(obj)}
  for(const g of gs)g.dispose();for(const m of ms)m.dispose()
 }
 setWire(false);update();
 return {update,setWire,dispose,group:solid,skinVertices:skin.vertices,skinFrames:skin.frames}
}
