import {createMountFrame} from './mount-frame.js';
/*
 * PALISADE S4  |  original four-door saloon, model and skinning system.
 * All dimensions in metres. -Z is forward, -X is the driver's left.
 * Mesh vertices are embedded in the current physical nodes of their OWN part.
 * No predetermined "damaged" model and no damage-threshold model swaps.
 */
import * as T from 'three';
import {createCockpit} from './cockpit.js';
import {createGlassView} from './glass-view.js';
import {addLampMaterials,opticalKey,createLampView} from './lamp-view.js';
const PI=Math.PI,TAU=2*PI,V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),U=V(0,1,0),
 IDQ=new T.Quaternion(),UNIT=V(1,1,1),rad=(x=0,y=0,z=0)=>new T.Quaternion().setFromEuler(new T.Euler(x,y,z));
const C={body:0x356d98,edge:0x427da4,shade:0x244d74,deep:0x1d3a50,inner:0x273945,
 rubber:0x202426,seam:0x18202a,black:0x141b20,plastic:0x303a40,vinyl:0x47535b,seat:0x626e74,
 cloth:0x78838a,steel:0xa3afb1,chrome:0xc9d2cf,darkmetal:0x5d6a71,red:0xbf2739,
 redOn:0xfb3d48,amber:0xe7953e,ivory:0xeee9d7,glass:0xb8d3d9,white:0xd9e4e0};
const COLOR=new Map();function rgb(col){if(!COLOR.has(col))COLOR.set(col,new T.Color(col));return COLOR.get(col)}
const coatPalette=[C.body,C.edge,C.shade,C.deep],coatRole=new Map(coatPalette.map((c,i)=>[c,i]));
const bindKey=(part,x,y,z)=>part+':'+Math.round(x*1e5)+','+Math.round(y*1e5)+','+Math.round(z*1e5);
function coatColors(hex){
 const base=new T.Color(hex);
 if(base.getHex()===C.body)return coatPalette.map(c=>rgb(c)); // exact original Lagoon finish
 const Y=c=>.2126*c.r+.7152*c.g+.0722*c.b,bodyY=Y(rgb(C.body));
 return coatPalette.map(c=>{const y=Y(rgb(c)),swatch=base.clone();
  return y<=bodyY?swatch.multiplyScalar(y/bodyY):swatch.lerp(rgb(0xffffff),(y-bodyY)/(1-bodyY));});
}
const clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x));
function interp(tab,z){if(z<=tab[0][0])return tab[0][1];for(let i=1;i<tab.length;i++)if(z<=tab[i][0]){
 const f=(z-tab[i-1][0])/(tab[i][0]-tab[i-1][0]);return tab[i-1][1]*(1-f)+tab[i][1]*f;}return tab.at(-1)[1]}
function mix3(a,b,t){return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t]}

// Local test-pad sky probe. One analytic reflection, no remote textures, cube-map
// capture or post-process. Body roll and surface creases both change the horizon line.
function skyCoat(material,amount){
 material.onBeforeCompile=shader=>{
  shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
   vec3 surfN=normalize(inverseTransformDirection(normal,viewMatrix));
   vec3 surfV=normalize(inverseTransformDirection(normalize(vViewPosition),viewMatrix));
   vec3 rr=reflect(-surfV,surfN);
   float graze=pow(1.0-clamp(abs(dot(surfV,surfN)),0.0,1.0),2.6);
   float band=exp(-19.0*abs(rr.y-.075));
   vec3 ambientBand=mix(vec3(.047,.056,.060),vec3(.31,.43,.55),smoothstep(-.13,.37,rr.y));
   ambientBand+=band*vec3(.63,.62,.56)+smoothstep(.72,.99,rr.y)*vec3(.13,.15,.18);
   outgoingLight+=${amount.toFixed(3)}*(.18+.82*graze)*ambientBand;
   #include <opaque_fragment>`);
 };
 material.customProgramCacheKey=()=> 'palisade skycoat 2/'+amount;
 return material;
}
// Original printed registration. Letters and background are the SAME surface:
// no standing individual glyphs that clip through a bent mounting plate.
function registration(){
 const W=224,H=48,p=new Uint8Array(W*H*4),put=(x,y,r,g,b)=>{if(x<0||x>=W||y<0||y>=H)return;const i=(y*W+x)*4;p[i]=r;p[i+1]=g;p[i+2]=b;p[i+3]=255};
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){if(x<17)put(x,y,49,94,140);else if(y<2||y>=H-2||x>=W-2)put(x,y,98,107,105);else put(x,y,224,225,209);}
 let x0=32;for(const letter of 'S4·202'){const rows=GLYPH[letter];for(let y=0;y<7;y++)for(let x=0;x<rows[y].length;x++)if(rows[y][x]==='1')
   for(let j=0;j<4;j++)for(let k=0;k<6;k++)put(x0+x*6+k,36-y*4-j,27,34,37);
   x0+=(rows[0].length+1)*6;}
 for(let i=0;i<5;i++){for(let j=0;j<2;j++){put(3+i,28+i+j,226,229,212);put(8+i,31-i+j,226,229,212)}}
 for(const x of [22,W-8])for(let y=H/2-2;y<=H/2+2;y++)for(let j=-2;j<=2;j++)if(j*j+(y-H/2)**2<6)put(x+j,y,97,103,103);
 const t=new T.DataTexture(p,W,H,T.RGBAFormat);t.colorSpace=T.SRGBColorSpace;t.minFilter=T.LinearMipmapLinearFilter;t.magFilter=T.LinearFilter;t.generateMipmaps=true;t.needsUpdate=true;return t
}
function mkMat(){
 const surface=(props)=>new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,...props});
 return {
  paint:skyCoat(surface({roughness:.30,metalness:.33}),.41),trim:surface({roughness:.77,metalness:.025}),
  satin:skyCoat(surface({roughness:.33,metalness:.39}),.18),glass:skyCoat(surface({roughness:.16,metalness:.15,transparent:true,opacity:.53,depthWrite:false}),.85),
  lenses:surface({roughness:.22,metalness:.16,transparent:true,opacity:.24,depthWrite:false}),
  plate:surface({roughness:.43,metalness:.20,map:registration()}),brake:surface({roughness:.34,metalness:.09,emissive:0x8c0910,emissiveIntensity:.13}),
  reverse:surface({roughness:.28,metalness:.1,emissive:0xfff0ce,emissiveIntensity:.065}),
  light:surface({roughness:.30,metalness:.13,emissive:0xffe6b5,emissiveIntensity:.075})
 }
}
// Geometry construction is all local to createSedan; no external model or textures.
class Builder{
 constructor(){this.b={};this.state=[];this.panes={};this.supports=new Map()}
 buf(mat){return this.b[mat]??={p:[],c:[],parts:[],ix:[],paintRoles:mat==='paint'?[]:null}}
 vertex(b,part,col,v){const k=b.parts.length,cc=rgb(col);b.p.push(v[0],v[1],v[2]);b.c.push(cc.r,cc.g,cc.b);b.parts.push(part);if(b.paintRoles)b.paintRoles.push(coatRole.get(col));return k}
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
 return w+.020*Math.sin(PI*u)-.028*(1-u)**3-.017*u**7+.006*Math.exp(-((u-.796)**2)/.0019)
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
   const part=suffix+L,zs=shortCuts(lo,hi,14,[...wheelCuts,...BELT.map(p=>p[0])]);
   B.grid(part,'paint',P,zs.map(z=>{
    const yl=low(z),yh=belt(z);return [0,.055,.12,.19,.28,.40,.52,.62,.73,.781,.797,.832,.915,.966,1].map(f=>{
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
  for(const [z0,z1] of [[-.858,.150],[.168,1.121]]){
   const outline=[[s*.781,.881,z0],[s*.781,.755,z0+.005],[s*.777,.367,z0+.027],
     [s*.765,.303,z0+.095],[s*.757,.299,z1-.090],[s*.768,.336,z1-.043],
     [s*.785,.619,z1-.015],[s*.787,.894,z1-.010]];
   B.line('chassis','trim',C.rubber,outline,.014,6);
   B.line('chassis','paint',C.shade,outline.map(([x,y,z])=>[x-s*.021,y-.010,z]),.018,6);
   B.box('chassis','satin',C.darkmetal,[s*.767,.691,z1-.016],[.047,.041,.018]);
   const d=(z0<0?'doorF':'doorR')+L,armZ=z0+.11;
   for(const y of [.46,.741]){B.box(d,'satin',C.darkmetal,[s*.787,y,armZ],[.057,.042,.058]);}
  }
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
 // Existing pipe geometry follows its own deformable mass assembly.
 B.line('exhaust','satin',C.darkmetal,[[.20,.26,-1.31],[.19,.203,-.74],[.15,.184,.56],[.28,.197,1.27],[.43,.22,1.79]],.035);
 B.ell('exhaust','satin',C.darkmetal,[.42,.235,1.81],[.108,.073,.189]);
 B.rod('exhaust','satin',C.chrome,[.434,.213,1.93],[.44,.196,2.204],.042,.042);
 B.rod('exhaust','trim',C.black,[.44,.196,2.196],[.44,.195,2.208],.030,.030);
 function deck(part,zmin,zmax,steps,back){
  const zs=shortCuts(zmin,zmax,steps*2),tx=[-1,-.975,-.935,-.875,-.80,-.735,-.676,-.615,-.54,-.43,-.32,-.21,-.105,0,.105,.21,.32,.43,.54,.615,.676,.735,.80,.875,.935,.975,1];
  const rows=zs.map(z=>tx.map(t=>{
   const w=back?.698:.714-.037*Math.max(0,(-z-1.72)/.39),a=Math.abs(t);
   const k=(z-zmin)/(zmax-zmin),ridge=.67+.13*k;
   const hump=(back?.033:.043)*(1-t*t)+(back?.004:.017)*Math.exp(-((a-ridge)**2)/.0025)*Math.sin(PI*.18+k*PI*.65);
   return[t*w,belt(z)+.032+hump,z]
  }));
  B.grid(part,'paint',P,rows);
  const underside=rows.map(row=>row.map(([x,y,z])=>[x,y-.027,z]));B.grid(part,'paint',C.deep,underside,true);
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
 const roofYs=[[-.324,1.377],[-.286,1.395],[-.211,1.418],[-.095,1.435],[.07,1.446],[.28,1.450],[.46,1.447],[.57,1.439],[.663,1.423],[.75,1.399],[.814,1.374]];
 const rx=z=>interp(roofXs,z),ry=z=>interp(roofYs,z);
 const zs=shortCuts(-.324,.814,8,[...roofYs.map(a=>a[0])]);
 B.grid('chassis','paint',C.body,zs.map(z=>[-1,-.958,-.878,-.70,-.52,-.30,0,.30,.52,.70,.878,.958,1].map(t=>[t*rx(z),ry(z)-.049*t*t-.008*Math.abs(t)**8,z])));
 for(const s of [-1,1]){
  B.line('chassis','paint',C.edge,zs.map(z=>[s*rx(z),ry(z)-.056,z]),.014);
  const F=s<0?'doorFL':'doorFR',R=s<0?'doorRL':'doorRR',Q=s<0?'fenderRL':'fenderRR';
  // A- and C-pillars bridge the lower belt to the arched roof edge, without filling the windows.
  // The presswork and the moulded cabin-facing trim are two sides of one A-post.
  // Every trim point uses the corresponding outer panel's *same* node weights
  // and surviving cluster, so a folded post cannot leave its liner across the door.
  const stations=[
   [[s*.800,.884,-.860],[s*.814,.906,-.778]],
   [[s*.713,1.127,-.617],[s*.728,1.132,-.538]],
   [[s*.597,1.355,-.320],[s*.636,1.369,-.232]]];
  const post=[],liner=[],widths=[0,.17,.50,.83,1];
  for(let i=0;i<5;i++){
   const j=i<2?0:1,t=i/2-j,ends=[0,1].map(k=>mix3(stations[j][k],stations[j+1][k],t));
   const face=widths.map(v=>mix3(ends[0],ends[1],v));post.push(face);
   liner.push(face.map((p,k)=>{const depth=[.002,.021,.027,.019,.002][k],edge=widths[k]-.5;
    const q=[p[0]-s*depth,p[1]-.004,p[2]-.004*edge];
    B.supports.set(bindKey('chassis',...q),p);return q;}));
  }
  B.grid('chassis','paint',C.body,post);
  B.grid('chassis','trim',0x737a74,liner,true);
  for(const k of [0,widths.length-1])B.grid('chassis','trim',C.seam,post.map((r,j)=>[r[k],liner[j][k]]));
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
   B.panes[part.slice(-2)]={part,rest:(u,v)=>mix3(mix3(a,b,u),mix3(d,c,u),v)};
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
  B.panes[front?'front':'rear']={part:n,rest:(u,v)=>{const a=v,t=u*2-1,w=front?.760-a*.164:.719-a*.127,y=front?.90+a*.422:.955+a*.366,z=front?-.812+a*.488:1.324-a*.510;
   return [w*t,y+(.031+.020*a)*(1-t*t),z+(front?-.020:.018)*(1-a)*(1-t*t)]}};
  B.line('chassis','trim',C.seam,rows[0],.014);B.line('chassis','trim',C.seam,rows.at(-1),.014);
  for(const end of [0,4])B.line('chassis','trim',C.seam,rows.map(r=>r[end]),.012);
  if(front){
   // Wipers stay on the scuttle, not the detachable glass.
   for(const a of [-.40,.31]){
    B.line('chassis','trim',C.rubber,[[a,.90,-.825],[a-.063,.931,-.796],[a-.207,.944,-.775]],.008,5);
    B.line('chassis','trim',C.plastic,[[a-.330,.929,-.786],[a-.170,.947,-.772],[a+.037,.956,-.760]],.011,5)
   }
  }
 }
 win(true);win(false);
 // Scuttle, screen seal and wipers all move with the cowl, not the rigid
 // instruments/column. A dented firewall cannot leave a full-width floating shelf.
 const cuts=[-1,-.94,-.77,-.45,0,.45,.77,.94,1];
 B.grid('chassis','trim',0x293539,cuts.map(x=>[[x*.782,.859,-.707],[x*.785,.880+.010*(1-x*x),-.751],
  [x*.790,.901+.023*(1-x*x),-.799-.018*(1-x*x)],[x*.791,.908+.022*(1-x*x),-.833-.019*(1-x*x)],
  [x*.790,.901+.020*(1-x*x),-.864-.018*(1-x*x)],[x*.773,.879,-.903]]));

 // parcel deck and padded interior, visible through real glazing and after a door detaches.
 B.box('chassis','trim',C.plastic,[0,.884,1.128],[1.41,.067,.40]);
 B.box('chassis','trim',C.seam,[0,.937,1.248],[.267,.038,.058]);
 B.box('chassis','brake',0x9b2327,[0,.939,1.281],[.233,.024,.009]);
 // The padded dash, instrument module, column and steering wheel are made by createCockpit.
 // The two front seat assemblies are rigid props on their local rail bolts, not skins bound
 // to roof/doors by proximity. Their meshes are attached after createCockpit below.
 B.box('chassis','trim',C.seat,[0,.488,.828],[1.291,.145,.451],rad(.035));
 B.box('chassis','trim',C.seat,[0,.696,1.019],[1.289,.411,.159],rad(.115));
 for(const x of [-.37,.37])B.box('chassis','trim',C.vinyl,[x,.902,1.049],[.252,.132,.153],rad(.07));
 B.box('chassis','trim',C.plastic,[0,.471,-.186],[.20,.142,.522],rad(-.10));
 B.rod('chassis','trim',C.rubber,[0,.527,-.181],[0,.665,-.184],.025,.014);
 B.ell('chassis','trim',C.black,[0,.671,-.183],[.03,.024,.031]);

}
function makeFrontSeat(B,x){
  B.ell('chassis','trim',C.vinyl,[x,.456,-.075],[.277,.106,.291],rad(.04),12,7);
  B.box('chassis','trim',C.cloth,[x,.536,-.068],[.359,.049,.424],rad(.055));
  B.grid('chassis','trim',C.seat,[[.510,.187,.178],[.560,.239,.159],[.715,.236,.172],[.892,.203,.196],[.963,.148,.217]].map(([h,w,z])=>[
   [x-w*.93,h,z+.063],[x-w,h,z-.021],[x-w*.79,h,z-.072],[x-w*.47,h,z-.089],[x+w*.45,h,z-.089],[x+w*.80,h,z-.072],[x+w,h,z-.021],[x+w*.91,h,z+.064],[x-w*.93,h,z+.063]]));
  for(const dir of [-1,1])B.ell('chassis','trim',C.vinyl,[x+dir*.196,.683,.098],[.054,.185,.053],rad(.15,0,-dir*.06),10,6);
  for(let j=0;j<5;j++)B.line('chassis','trim',C.cloth,[[x-.138,.606+j*.056,.071+j*.009],[x,.60+j*.057,.062+j*.009],[x+.138,.606+j*.056,.071+j*.009]],.0033,4);
  for(const d of [-.074,.074])B.rod('chassis','satin',C.steel,[x+d,.919,.192],[x+d,1.057,.211],.009,.009,5);
  B.ell('chassis','trim',C.seat,[x,1.047,.214],[.149,.085,.079],rad(.08),14,7);
  for(const px of [-.118,-.06,0,.06,.118])B.line('chassis','trim',C.seat,[[x+px,.545,-.245],[x+px,.568,.072]],.003);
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
  const profile=[[-.051,.235],[-.025,.248],[-.010,.267],[-.001,.300],[.001,.327],[-.001,.353],[-.004,.378],[-.001,.402],[.001,.435],[.001,.466],[.000,.489],[-.003,.513],[-.014,.531],[-.033,.541],[-.065,.551],[-.105,.554]];
  const xs=shortCuts(-1,1,30,[-.981,-.954,-.92,-.868,-.785,.785,.868,.92,.954,.981]);
  const face=profile.map(([dz,y])=>xs.map(t=>[w*t,y,zz(t*w,center+dz)]));
  B.grid(bum,'paint',C.body,face,front);
  // A real injection-moulded fascia has a 3–5 cm folded edge and ribs on its inner face.
  const inside=face.map((row,i)=>row.map(([x,y,z])=>[x*.994,y+.003,z-f*(.025+.015*(i/profile.length))]));
  B.grid(bum,'trim',C.inner,inside,!front);
  for(const j of [0,profile.length-1])B.grid(bum,'paint',C.shade,face[j].map((p,i)=>[p,inside[j][i]]));
  for(const j of [0,xs.length-1])B.grid(bum,'trim',C.inner,face.map((r,i)=>[r[j],inside[i][j]]));
  for(const x of [-.70,-.52,-.30,-.10,.10,.30,.52,.70]){
   B.grid(bum,'trim',C.inner,[[[x,.267,zz(x,center-.034)],[x,.265,zz(x,center-.077)]],
     [[x,.373,zz(x,center-.028)],[x,.373,zz(x,center-.107)]],[[x,.508,zz(x,center-.040)],[x,.507,zz(x,center-.082)]]]);
  }
  B.grid(bum,'trim',C.rubber,[[.473,center+.007],[.480,center+.011],[.501,center+.013],[.511,center+.006]].map(([y,z])=>xs.map(t=>[t*w,y,zz(t*w,z)])));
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
   B.box(bum,'trim',C.black,[0,.341,-2.248],[.951,.085,.020]);
   for(const x of [-.42,-.28,-.14,0,.14,.28,.42])B.box(bum,'trim',C.plastic,[x,.342,-2.256],[.016,.07,.009]);
   B.line(bum,'paint',C.edge,[[-.734,.264,-2.17],[-.49,.252,-2.21],[0,.25,-2.217],[.49,.252,-2.21],[.734,.264,-2.17]],.013);
  }
  const py=front?.433:.705,pz=f*(front?2.256:2.156),pp=front?bum:'trunk',dir=front?-1:1;
  // Plate region and embossed original registration; no textures or external fonts.
  B.poly(pp,'trim',C.black,new T.BoxGeometry(.452,.107,.013,16,5,1),[0,py,pz]);
  B.grid(pp,'plate',0xffffff,Array.from({length:7},(_,i)=>Array.from({length:23},(_,j)=>[(front?-1:1)*(.5-j/22)*.429,py-.046+i*.092/6,pz+f*.025])),front);
  for(const s of [-1,1]){
   const key=(front?'F':'R')+(s<0?'L':'R'),part='lamp'+key,opt=c=>opticalKey(key,c);
   const lampz=x=>f*((front?2.151:2.155)-(front?.021:.055)*(Math.abs(x)/.820)**4),min=front?.331:.360,max=.808;
   const cols=[min,min+.016,(min+max)/2,max-.027,max],yb=front?.554:.606,yt=front?.716:.807;
   B.grid(part,'trim',C.seam,[yb-.017,yt+.012].map(y=>cols.map(x=>[s*x,y,lampz(x)-f*.016])),front);
   B.grid(part,'trim',C.rubber,[[yb-.011,.002],[yb,.017],[yb+.008,.019]].map(([y,d])=>cols.map(x=>[s*x,y,lampz(x)+f*d])));
   B.grid(part,'trim',C.rubber,[[yt-.005,.018],[yt+.004,.019],[yt+.010,.002]].map(([y,d])=>cols.map(x=>[s*x,y,lampz(x)+f*d])));
   for(const x of [min,max])B.grid(part,'trim',C.plastic,[[[s*x,yb,lampz(x)+f*.008],[s*x,yt,lampz(x)+f*.008]],[[s*x,yb+.016,lampz(x)-f*.063],[s*x,yt-.014,lampz(x)-f*.063]]]);
   B.grid(part,'trim',C.darkmetal,[yb+.018,yt-.010].map(y=>cols.map(x=>[s*x,y,lampz(x)-f*.065])));
   // Wrapped outer corner makes lamp visible in side view.
   B.grid(part,opt('indicator'),C.amber,[[[s*.794,yb,lampz(.794)],[s*.794,yt,lampz(.794)]],[[s*.836,yb+.007,f*1.993],[s*.836,yt-.008,f*1.993]]]);
   if(front){
    B.grid(part,'satin',C.steel,[yb+.001,yt-.003].map(y=>[min+.013,.53,.694].map(x=>[s*x,y,lampz(x)])));
    for(const [cx,hh,ww] of [[.435,.057,.086],[.600,.056,.080]]){
     B.ell(part,'satin',C.chrome,[s*cx,(yb+yt)/2,lampz(cx)+f*.002],[ww,hh,.027],IDQ,14,7);
     B.ell(part,opt(cx>.50?'beam':'high'),0xe8e8d2,[s*cx,(yb+yt)/2,lampz(cx)+f*.019],[ww*.58,hh*.60,.012],IDQ,12,6);
     B.ell(part,'satin',C.darkmetal,[s*cx,(yb+yt)/2,lampz(cx)+f*.031],[ww*.21,hh*.23,.004],IDQ,10,5);
     B.ell(part,opt(cx>.50?'beam':'high'),0xffe6bb,[s*cx,(yb+yt)/2,lampz(cx)+f*.035],[ww*.145,hh*.149,.003],IDQ,8,4);
    }
    B.ell(part,opt('marker'),0xe6ddc9,[s*.665,.592,lampz(.665)+f*.031],[.025,.014,.006],IDQ,10,5);
    B.grid(part,opt('indicator'),C.amber,[yb+.001,yt-.004].map(y=>[.703,.749,.798].map(x=>[s*x,y,lampz(x)+f*.004])));
    B.grid(part,'lenses',0xc6dde2,[yb,yt].map(y=>cols.map(x=>[s*x,y,lampz(x)+f*.040])));
    for(let i=0;i<14;i++){const x=.348+i*.032;B.rod(part,'satin',i>10?0xe9b573:0xb8c9c6,[s*x,yb+.010,lampz(x)+f*.030],[s*x,yt-.013,lampz(x)+f*.030],.0022,.0022,4)}
    B.box(bum,'trim',C.seam,[s*.642,.351,zz(.642,2.246)],[.153,.063,.032]);
    B.box(bum,opt('aux'),0xe3d8b8,[s*.642,.353,zz(.642,2.257)],[.128,.043,.024]);
   }else{
    B.grid(part,opt('marker'),0x8c1f24,[yb,yt].map(y=>cols.map(x=>[s*x,y,lampz(x)+f*.015])));
    for(const [lo,hi,mat,cl] of [[.377,.467,opt('reverse'),0xd2d8ca],[.485,.683,opt('stop'),0xac252d],[.696,.804,opt('indicator'),0xc1763e]]){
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
 // The upper grille shares the bumper carrier. When the assembly pulls free,
 // the two return tabs and sill remain visible connecting its slats to the lip.
 for(const x of [-.280,.280]){
  B.poly('frontBumper','trim',C.plastic,new T.BoxGeometry(.035,.136,.043,1,7,1),[x,.546,-2.115],rad(-.16));
  B.box('frontBumper','satin',C.darkmetal,[x,.517,-2.111],[.043,.013,.052]);
 }
 const gas=Array.from({length:13},(_,i)=>-1+i/6);
 B.grid('frontBumper','trim',C.seam,[[.556,.328],[.602,.335],[.669,.342],[.722,.351]].map(([y,w])=>gas.map(t=>[w*t,y,-2.138+.017*t*t])));
 for(let i=0;i<5;i++){
  const y=.575+i*.029,x=.315+i*.005;
  B.grid('frontBumper','satin',i===4?C.chrome:C.darkmetal,[[y-.004,-2.148],[y+.003,-2.152],[y+.008,-2.138]].map(([Y,Z])=>gas.map(t=>[t*x,Y,Z+.016*t*t])));
 }
 for(const x of [-.221,-.10,.10,.221])B.box('frontBumper','trim',C.black,[x,.639,-2.134],[.011,.150,.021]);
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
// Pressings and fittings become particularly visible with a corner damaged or
// a door/lid removed. They follow their actual carrier, never the missing panel.
function coachwork(B){
 const f='chassis',body=C.body;
 for(const side of [-1,1]){
  const L=side<0?'L':'R';
  // Close the upper apron behind each front fender, with a proper strut cup.
  const stations=[[-1.95,.590,.638],[-1.74,.640,.670],[-1.50,.672,.702],[-1.33,.674,.708],[-1.03,.651,.723],[-.83,.672,.762]];
  B.grid(f,'paint',C.shade,stations.map(([z,inner,h])=>[[side*.756,h+.007,z],
   [side*(inner+.02),h+.024,z],[side*(inner-.08),h-.004,z],[side*(inner-.105),h-.102,z],[side*(inner-.123),h-.168,z]]));
  B.ell(f,'paint',body,[side*.578,.700,-1.31],[.128,.074,.126],IDQ,14,7);
  B.rod(f,'trim',C.rubber,[side*.578,.748,-1.31],[side*.578,.769,-1.31],.072,.066,12);
  for(let j=0;j<3;j++){const a=j*TAU/3+.26;
   B.rod(f,'satin',C.chrome,[side*.578+.081*Math.cos(a),.742,-1.31+.081*Math.sin(a)],
    [side*.578+.081*Math.cos(a),.759,-1.31+.081*Math.sin(a)],.010,.010,6)}
  // Headliner, grab handle and seatbelt visible through side glass or an empty door aperture.
  B.line(f,'trim',C.vinyl,[[side*.613,1.312,.425],[side*.594,1.296,.446],[side*.594,1.302,.573],[side*.612,1.321,.595]],.009,6);
  B.line(f,'trim',C.rubber,[[side*.722,1.159,.169],[side*.682,.887,.189],[side*.587,.496,.20]],.015,5);
  B.box(f,'trim',C.darkmetal,[side*.635,.783,.183],[.036,.036,.027]);
  B.box(f,'trim',C.rubber,[side*.54,.374,.965],[.043,.098,.067],rad(.18,0,side*.13));
  // Original sills/lower pressings. The painted outer door wraps around its inner steel.
  for(const [part,z0,z1] of [['doorF'+L,-.833,.108],['doorR'+L,.218,.922]]){
   const outline=shortCuts(z0,z1,8).map(z=>[side*(sideX(z,.285)+.004),.285+.010*(z+1)/2,z]);
   B.line(part,'paint',C.shade,outline,.006,5);
   const inner=side*.779;
   B.grid(part,'trim',C.vinyl,[[[inner,.457,z0+.045],[inner,.593,z0+.068]],[[inner-side*.017,.444,z0+.18],[inner-side*.014,.572,z0+.20]],
    [[inner-side*.017,.444,z1-.092],[inner-side*.016,.567,z1-.088]],[[inner,.468,z1-.056],[inner,.586,z1-.055]]]);
  }
  // Body-specific press-in plastic clip lands and accordion mounts behind bumper fascias.
  for(const sign of [-1,1]){
   const b=sign<0?'frontBumper':'rearBumper';
   B.box(f,'satin',C.darkmetal,[side*.547,.395,sign*1.969],[.124,.105,.247]);
   B.box(f,'trim',C.rubber,[side*.547,.396,sign*2.087],[.149,.128,.071]);
   for(const z of [1.907,1.962,2.018])B.box(f,'satin',C.deep,[side*.549,.397,sign*z],[.142,.125,.013]);
   B.box(b,'trim',C.inner,[side*.710,.465,sign*2.100],[.128,.091,.080]);
   // Foam block behind the skin: it leaves together with the bumper, not glued to the car.
   B.box(b,'trim',0x44494a,[side*.206,.460,sign*2.148],[.383,.084,.093]);
  }
 }
 // Rear inner boot (sheet, carpet well, spare-wheel retaining dish).
 B.grid(f,'trim',C.plastic,[[[-.611,.577,1.38],[-.611,.552,1.86],[-.611,.617,2.012]],
   [[-.415,.581,1.38],[-.405,.583,1.85],[-.411,.625,2.012]],
   [[0,.578,1.38],[0,.564,1.85],[0,.620,2.012]],
   [[.415,.581,1.38],[.405,.583,1.85],[.411,.625,2.012]],
   [[.611,.577,1.38],[.611,.552,1.86],[.611,.617,2.012]]]);
 B.poly(f,'trim',C.rubber,new T.TorusGeometry(.181,.013,6,25),[0,.585,1.714],rad(PI/2));
 // Fan shroud, motor, clamped coolant hoses, slam panel and bonnet latch.
 B.box(f,'trim',C.rubber,[0,.526,-1.857],[.740,.285,.038]);
 for(const x of [-.205,.205]){
  B.poly(f,'trim',C.plastic,new T.TorusGeometry(.114,.016,5,21),[x,.536,-1.828]);
  B.rod(f,'trim',C.vinyl,[x,.536,-1.847],[x,.536,-1.807],.031,.030,10);
  for(let j=0;j<7;j++){
   const a=j*TAU/7;
   const arc=(r,add,z)=>[x+Math.cos(a+add)*r,.536+Math.sin(a+add)*r,z];
   B.face(f,'trim',C.plastic,[arc(.032,0,-1.807),arc(.101,.25,-1.815),arc(.111,.56,-1.826),arc(.052,.51,-1.815)]);
  }
 }
 B.box(f,'paint',C.shade,[0,.675,-1.887],[1.235,.055,.084],rad(-.04));
 for(const x of [-.558,-.447,-.206,.206,.447,.558])B.rod(f,'satin',C.darkmetal,[x,.697,-1.886],[x,.710,-1.886],.011,.010,6);
 B.box(f,'satin',C.darkmetal,[0,.712,-1.888],[.099,.034,.057]);
 B.rod(f,'trim',0xd39b59,[-.031,.730,-1.884],[-.028,.752,-1.926],.007,.007,6);
 B.line('engine','trim',C.rubber,[[-.229,.688,-1.397],[-.311,.687,-1.550],[-.348,.637,-1.679],[-.347,.611,-1.770]],.019,7);
 B.line('engine','trim',0xa68158,[[.131,.633,-1.487],[.158,.693,-1.525],[.165,.722,-1.527]],.006,5);
 B.poly('engine','trim',0xe09939,new T.TorusGeometry(.018,.006,5,12),[.166,.730,-1.527]);
 // Distinct Baltic-blue coat, narrow satin tail garnish and working reverse optics.
 for(const side of [-1,1]){
  B.box('trunk','plateBulb',0xb7b7a3,[side*.142,.779,2.164],[.035,.006,.008]);
  B.box('trunk','satin',C.darkmetal,[side*.161,.793,2.155],[.049,.011,.010]);
 }
}
// Area-weighted live normals, using the existing typed arrays (no Vector3
// helpers/getters per triangle). This includes new folds and excludes torn faces.
function normalsFast(g) {
 const p=g.attributes.position.array,idx=g.index.array;
 let attr=g.attributes.normal;
 if(!attr){attr=new T.BufferAttribute(new Float32Array(p.length),3).setUsage(T.DynamicDrawUsage);g.setAttribute('normal',attr)}
 const n=attr.array;n.fill(0);
 for(let i=0;i<idx.length;i+=3){
  const a=idx[i]*3,b=idx[i+1]*3,c=idx[i+2]*3,dx=p[b]-p[a],dy=p[b+1]-p[a+1],dz=p[b+2]-p[a+2],
  ex=p[c]-p[a],ey=p[c+1]-p[a+1],ez=p[c+2]-p[a+2],x=dy*ez-dz*ey,y=dz*ex-dx*ez,z=dx*ey-dy*ex;
  n[a]+=x;n[a+1]+=y;n[a+2]+=z;n[b]+=x;n[b+1]+=y;n[b+2]+=z;n[c]+=x;n[c+1]+=y;n[c+2]+=z;
 }
 for(let i=0;i<n.length;i+=3){const x=n[i],y=n[i+1],z=n[i+2],l=x*x+y*y+z*z;
   if(l>1e-21){const v=1/Math.sqrt(l);n[i]=x*v;n[i+1]=y*v;n[i+2]=z*v}else{n[i+1]=1}
 }
 attr.needsUpdate=true;
}
// Co-rotational, compact-support embedded skin. All influences are real mass
// nodes of THIS assembly, normalized and nonnegative. Far-out triangles no
// longer extrapolate a millimetre of latch motion into centimetres at a corner.
function bindSkin(B,sim,group,mats,contactFaces){
 const N=sim.nodes,parts=new Map(),restP=new Map(),points=[],draws=[],folds=[];
 const rootOf=new Int32Array(N.length),parent=new Int32Array(N.length);
 const nodeIx=new Map(N.map((n,i)=>[n,i]));
 const mapNode=i=>typeof i==='number'?i:nodeIx.get(i);
 const smoothWing=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
 const need=key=>{
  if(parts.has(key))return parts.get(key);
  const ids=(sim.parts?.[key]?.nodes||N.flatMap((n,i)=>n.part===key?[i]:[])).map(mapNode);
  if(ids.length<1)throw Error('Missing physical body for '+key);
  const part={key,ids,edges:[],folds:[],clusters:[],prevBreakKey:-1,hasBreak:false,topChanged:false,restoreFaces:false,foldVersion:0,wrinkleScale:key.endsWith('Bumper')?.38:1};
  // The plastic side return wraps behind the inner flange. The thin folded
  // wing must travel with the *near inner surface of this moving cover*, not
  // with the single triangle spanning its opposite end and free facing skin.
  // Cache two measured material frames from the cover mesh supplied by the
  // solver; no chassis/wing geometry or nominal global pose is sampled.
  if(key.endsWith('Bumper')&&ids.length===20){
   const depthSign=key==='frontBumper'?-1:1;
   part.returnFrames=[-1,1].map(side=>{const edge=side<0?0:16,inside=side<0?4:12,
     local=[edge+1,edge+3,inside+1,inside+3].map(k=>ids[k]),
     wing=N[ids[edge+1]],neighbour=N[ids[inside+1]],face=N[ids[edge]];
    return{ids:local,fit:createMountFrame(N,local),q:new T.Quaternion(),R:new T.Matrix3(),
     lo:Math.abs(neighbour.rx),w:Math.abs(wing.rx-neighbour.rx),outer:depthSign*face.rz,
     h:Math.abs(wing.rz-face.rz),sign:depthSign};});
  }
  if(key==='hood'&&contactFaces){
   // Paint, rolled edge and underside of this stamped sheet live on its actual
   // upper collision skin. A recessed stiffener may be physically close at
   // rest but is not a suitable carrier when the flange folds through 90°.
   part.sheetFrames=contactFaces.filter(f=>f.g.name===key).map(f=>{
    const ids=[f.a.id,f.b.id,f.c.id];const tr=new T.Triangle(...ids.map(i=>V(N[i].rx,0,N[i].rz)));
    const A=N[ids[0]],B=N[ids[1]],C=N[ids[2]],edge=V(B.rx-A.rx,B.ry-A.ry,B.rz-A.rz).normalize(),other=V(C.rx-A.rx,C.ry-A.ry,C.rz-A.rz),normal=V().crossVectors(edge,other).normalize(),along=V().crossVectors(normal,edge),basis=new T.Matrix4();
    const restInv=new T.Matrix3().setFromMatrix4(basis.makeBasis(edge,along,normal)).transpose(),R=new T.Matrix3();
    return {ids,tr,R,restInv,edge,other,normal,along,basis,cluster:null,refresh(){
      edge.set(B.x-A.x,B.y-A.y,B.z-A.z);other.set(C.x-A.x,C.y-A.y,C.z-A.z);normal.crossVectors(edge,other);
      if(edge.lengthSq()<1e-10||normal.lengthSq()<1e-10)return;edge.normalize();normal.normalize();along.crossVectors(normal,edge);
      R.setFromMatrix4(basis.makeBasis(edge,along,normal)).multiply(restInv);
    }};
   });
  }
  parts.set(key,part);return part
 };
 for(const b of Object.values(B.b))for(const pn of new Set(b.parts))need(pn);
 for(const a of Object.values(B.panes))need(a.part);
 const foldable=name=>name==='hood'||name==='trunk'||name.endsWith('Bumper')||name.startsWith('door')||name.startsWith('fender');
 const outward=(key,x,y,z)=>{
  if(key==='hood')return [0,.996,-.085];if(key==='trunk')return [0,.998,.057];
  const side=Math.sign(x)||1;
  if(key.endsWith('Bumper')){const t=clamp((Math.abs(x)-.690)/.158,0,1)*clamp((2.29-Math.abs(z))/.22,.15,1);
   const v=V(side*t,.085,(key==='frontBumper'?-1:1)*(1-t)).normalize();return [v.x,v.y,v.z]}
  if(key.startsWith('fender')){const tt=clamp((y-(belt(z)-.093))/.14,0,1);
   const v=V(side*(1-.59*tt),.11+.69*tt,Math.sign(z)*.078).normalize();return [v.x,v.y,v.z]}
  return [side*.999,.045,0]
 };
 for(let i=0;i<sim.beams.length;i++){
  const b=sim.beams[i],part=parts.get(N[b.a].part);
  if(!part||N[b.a].part!==N[b.b].part||b.kind==='mount'||b.kind==='seat'||b.kind==='stop')continue;
  const a=N[b.a],c=N[b.b];part.edges.push([b,i]);
  if(!foldable(part.key)||b.kind!=='panel')continue;
  const L=b.original||Math.hypot(a.rx-c.rx,a.ry-c.ry,a.rz-c.rz);
  if(L<.12||L>1.92)continue;
  const dx=(c.rx-a.rx)/L,dy=(c.ry-a.ry)/L,dz=(c.rz-a.rz)/L,
   X=.5*(a.rx+c.rx),Y=.5*(a.ry+c.ry),Z=.5*(a.rz+c.rz),n=outward(part.key,X,Y,Z);
  if(Math.abs(dx*n[0]+dy*n[1]+dz*n[2])>.63)continue; // in-sheet gauge, not a through-thickness brace
  const source={owner:part,b,a,c,L,dx,dy,dz,X,Y,Z,H:0,key:part.key,
   cap:part.key.endsWith('Bumper')?.083:part.key.startsWith('door')?.071:.117};
  folds.push(source);part.folds.push(source);
 }
 // Where the structural solver supplies a signed fold do NOT infer its sign
 // from a crash direction. Resolve only the fraction of a support-row hinge
 // left over between our smooth embedding and its actual triangular fold.
 for(const q of sim.folds||[]){
  const part=parts.get(q.part);if(!part||!foldable(part.key))continue;
  const a=N[q.a],b=N[q.b],c=N[q.c],w=N[q.w],u=V(c.rx-a.rx,c.ry-a.ry,c.rz-a.rz),L=u.length();
  const v=V(w.rx-b.rx,w.ry-b.ry,w.rz-b.rz),wlen=v.length();if(L<.05||wlen<.015)continue;
  u.divideScalar(L);const sn=V().crossVectors(u,v).normalize(),n=outward(q.part,b.rx,b.ry,b.rz),orient=sn.dot(V(...n));
  if(Math.abs(orient)<.40)continue; // a through-thickness seam is not a visible ridge on this face
  const source={owner:part,q,a,bNode:b,c,L,dx:u.x,dy:u.y,dz:u.z,orient,normal:sn.toArray(),wlen,
    A:q.a,B:q.b,C:q.c,t:q.t,cap:q.part.endsWith('Bumper')?.06:.094,H:0};
  folds.push(source);part.folds.push(source);
 }
 const find=i=>{while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i]}return i};
 const tmp=V(),tmp1=V(),tmp2=V(),tmp3=V(),tmp4=V(),qm=new T.Matrix4(),qq=new T.Quaternion(),tmpQ=new T.Quaternion();
 // Residual off-surface distances in the main shell cannot use the longest triangle
 // spanning the nose and boot: a bent crash rail would then tilt intact trim in the
 // middle of the car. A shell island that contains the passenger cell takes its rigid
 // residual rotation from its own surviving middle floor/rocker/roof group. Deformation
 // at every individual vertex is still carried by that vertex's local material nodes.
 const cellIDs=new Set([...sim.sections.rings.slice(4,8).flat(),...sim.sections.roof.flat(),...sim.sections.tunnel.slice(1,5).flat()]);
 function newCluster(ids,previous){
  const c={ids,ri:new T.Matrix3(),R:previous?.R.clone()||new T.Matrix3(),worldQ:previous?.worldQ.clone()||new T.Quaternion(),a:ids[0],b:-1,d:-1};
  if(ids.length>=3&&/^(lamp|mirror)/.test(N[ids[0]].part))c.materialFrame=createMountFrame(N,ids);
  else if(N[ids[0]].part==='chassis'){const local=ids.filter(i=>cellIDs.has(i));if(local.length>=4)c.materialFrame=createMountFrame(N,local);}
  // Pick a well-conditioned rest triangle, not the closest nearly parallel bolts.
  let aa=ids[0],bb=aa,longest=0;
  for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++){
    const p=N[ids[i]],q=N[ids[j]],d=(p.rx-q.rx)**2+(p.ry-q.ry)**2+(p.rz-q.rz)**2;
    if(d>longest){longest=d;aa=ids[i];bb=ids[j]}
  }
  c.a=aa;c.b=longest>1e-10?bb:-1;
  if(c.b<0)return c;
  const a=N[aa],b=N[bb];tmp1.set(b.rx-a.rx,b.ry-a.ry,b.rz-a.rz).normalize();
  let best=0;
  for(const id of ids){const d=N[id];tmp2.set(d.rx-a.rx,d.ry-a.ry,d.rz-a.rz);tmp3.crossVectors(tmp1,tmp2);
   if(tmp3.lengthSq()>best){best=tmp3.lengthSq();c.d=id}}
  if(c.d<0||best<1e-10){c.d=-1;return c}
  const d=N[c.d];tmp2.set(d.rx-a.rx,d.ry-a.ry,d.rz-a.rz);
  tmp3.crossVectors(tmp1,tmp2).normalize();tmp2.crossVectors(tmp3,tmp1).normalize();
  c.ri.setFromMatrix4(qm.makeBasis(tmp1,tmp2,tmp3)).transpose();
  return c
 }
 const clustersAt=new Array(N.length);
 function topology(){
  let changed=false;
  for(const p of parts.values()){
   let count=0,sig=0;for(const [e,i] of p.edges)if(e.broken){count++;sig=(Math.imul(sig,33)^i)>>>0}
   const lookup=sig+count*4294967296;p.topChanged=lookup!==p.prevBreakKey;if(!p.topChanged)continue;
   p.foldVersion++;p.prevBreakKey=lookup;if(p.hasBreak&&!count)p.restoreFaces=true;p.hasBreak=count>0;changed=true;
   const old=p.clusters;p.clusters=[];
   for(const i of p.ids)parent[i]=i;
   if(p.edges.length)for(const [e] of p.edges){if(!e.broken){const a=find(e.a),b=find(e.b);if(a!==b)parent[b]=a}}
   else for(const i of p.ids)parent[i]=p.ids[0];
   const groups=new Map();
   for(const id of p.ids){const k=find(id);rootOf[id]=k;if(!groups.has(k))groups.set(k,[]);groups.get(k).push(id)}
   for(const ids of groups.values()){
    const prior=old.find(o=>o.ids.includes(ids[0])),c=newCluster(ids,prior);p.clusters.push(c);
    for(const id of ids)clustersAt[id]=c
   }
  }
  return changed
 }
 topology();
 function rotation(c){
  if(c.materialFrame){c.materialFrame.update(c.worldQ);c.R.setFromMatrix4(qm.makeRotationFromQuaternion(c.worldQ));return;}
  if(c.b<0)return;
  const a=N[c.a],b=N[c.b];tmp1.set(b.x-a.x,b.y-a.y,b.z-a.z);
  const l=tmp1.length();if(l<1e-7)return;tmp1.multiplyScalar(1/l);
  if(c.d<0){const prev=tmp2.set(b.rx-a.rx,b.ry-a.ry,b.rz-a.rz).normalize().applyQuaternion(c.worldQ);
   tmpQ.setFromUnitVectors(prev,tmp1);c.worldQ.premultiply(tmpQ).normalize();
   c.R.setFromMatrix4(qm.makeRotationFromQuaternion(c.worldQ));return;
  }
  const d=N[c.d];tmp2.set(d.x-a.x,d.y-a.y,d.z-a.z);tmp3.crossVectors(tmp1,tmp2);
  if(tmp3.lengthSq()<1e-12)return;
  tmp3.normalize();tmp2.crossVectors(tmp3,tmp1);
  c.R.setFromMatrix4(qm.makeBasis(tmp1,tmp2,tmp3)).multiply(c.ri);
  c.worldQ.setFromRotationMatrix(qm.setFromMatrix3(c.R));
 }
 // A shrinking sheet gauge leaves excess arc length between its ends. Resolve
 // that unresolved length as a shallow permanent tent-shaped local fold. Only
 // the *measured plastic shortening of that panel's beams* drives this field;
 // no velocity threshold, damage percentage, swap mesh or texture. If all rest
 // lengths recover/reset, the fold is zero. Its carrier moves with the panel.
 function linksFor(p,x,y,z,n,ids,weights){
  if(!p.folds.length||p.key.startsWith('door')&&y>belt(z)+.014)return [];
  const cs=[];
  for(const f of p.folds){
   const xx=x-f.a.rx,yy=y-f.a.ry,zz=z-f.a.rz,t=(xx*f.dx+yy*f.dy+zz*f.dz)/f.L;
   if(t<=0||t>=1)continue;
   const vx=xx-f.dx*t*f.L,vy=yy-f.dy*t*f.L,vz=zz-f.dz*t*f.L,depth=vx*n[0]+vy*n[1]+vz*n[2],
     perp2=Math.max(0,vx*vx+vy*vy+vz*vz-depth*depth);
   if(f.q){
    const outwardAgreement=f.normal[0]*n[0]+f.normal[1]*n[1]+f.normal[2]*n[2];if(Math.abs(outwardAgreement)<.32)continue;
    const width=clamp(.62*f.wlen,.086,.36);if(perp2>=width*width||Math.abs(depth)>.135)continue;
    const a=ids.indexOf(f.A),b=ids.indexOf(f.B),c=ids.indexOf(f.C),nearB=b<0?0:weights[b],
     nodeLock=Math.max(0,1-Math.max(nearB,a<0?0:weights[a],c<0?0:weights[c]))**.53;
    if(nodeLock<.015)continue;
    const v=t<f.t?t/f.t:(1-t)/(1-f.t),sharp=Math.max(0,v)**2.4,
     across=(1-perp2/(width*width))**2,depthWeight=1-Math.abs(depth)/.14,
     k=outwardAgreement*(sharp-nearB)*nodeLock*across*depthWeight;
    if(Math.abs(k)>.008)cs.push({f,k,rank:.45+across*Math.abs(k)});
    continue;
   }
   const breadth=clamp(.19+.23*f.L,.21,.45);if(perp2>=breadth*breadth||Math.abs(depth)>.29)continue;
   const tt=t-.50,tri=Math.max(0,1-Math.abs(tt)/.38),
     dent=Math.max(0,1-Math.abs(tt+.32)/.21)+Math.max(0,1-Math.abs(tt-.32)/.21),
     band=Math.max(0,1-perp2/(breadth*breadth))**2;
   const k=(tri-.32*dent)*band*Math.max(.1,1-Math.abs(depth)*2.8);
   if(Math.abs(k)>.015)cs.push({f,k,rank:band*(.22+.78*Math.abs(k))/(.22+f.L)})
  }
  cs.sort((a,b)=>b.rank-a.rank);return cs.slice(0,10)
 }
 function bind(pn,x,y,z){
  const ky=bindKey(pn,x,y,z);
  if(restP.has(ky))return restP.get(ky);
  const support=B.supports.get(ky),sx=support?support[0]:x,sy=support?support[1]:y,sz=support?support[2]:z;
  const part=parts.get(pn),idx=[],w=[];let sheet=null;
  if(part.sheetFrames?.length){
   // Barycentric material coordinates; unlike nearest-mass interpolation these
   // cannot invert with the underside channel. Slight rolled overhangs keep
   // their metric rest offsets in the LOCAL triangle frame.
   const xz=V(sx,0,sz),pt=V(),winner=V();let best=Infinity;
   for(const f of part.sheetFrames){f.tr.closestPointToPoint(xz,pt);const d=xz.distanceToSquared(pt);if(d+1e-15<best){best=d;sheet=f;winner.copy(pt);}}
   sheet.tr.getBarycoord(winner,pt);const q=[pt.x,pt.y,pt.z].map((v,i)=>[Math.max(0,v),sheet.ids[i]]).filter(a=>a[0]>1e-8).sort((a,b)=>b[0]-a[0]);
   const sum=q.reduce((n,a)=>n+a[0],0);for(const [v,i] of q){idx.push(i);w.push(v/sum);}
  }else{
   const neighbors=part.ids.map(i=>{const n=N[i];return [i,(sx-n.rx)**2+(sy-n.ry)**2+(sz-n.rz)**2]})
    .sort((a,b)=>a[1]-b[1]).slice(0,6);
   const soft=.00008,band=neighbors.at(-1)[1]*1.07+.0001;let total=0;
   for(const [i,d] of neighbors){const k=Math.max(.004,1-d/band)**2/((d+soft)**1.30);idx.push(i);w.push(k);total+=k}
   for(let i=0;i<w.length;i++)w[i]/=total;
  }
  let drx=0,dry=0,drz=0;for(let i=0;i<w.length;i++){const n=N[idx[i]];drx+=n.rx*w[i];dry+=n.ry*w[i];drz+=n.rz*w[i]}
  const normal=outward(pn,x,y,z),links=linksFor(part,x,y,z,normal,idx,w),id=points.length;
  const sideFrame=sheet||part.returnFrames?.[x<0?0:1];
  const sideWeight=sheet?1:sideFrame?smoothWing((Math.abs(x)-sideFrame.lo)/sideFrame.w)*smoothWing((sideFrame.outer-sideFrame.sign*z)/sideFrame.h):0;
  points.push({part,primary:idx[0],idx,w,ox:x,oy:y,oz:z,dx:x-drx,dy:y-dry,dz:z-drz,normal,links,x,y,z,sideFrame,sideWeight,foldVersion:-1,foldH:0,begin:0,end:0});
  restP.set(ky,id);return id
 }
 const names=[...parts.keys()];let coatAttribute,coatRoles,basecoatVertex,currentPaint=rgb(C.body).clone();
 for(const [name,b] of Object.entries(B.b)){
  const g=new T.BufferGeometry(),pos=new T.Float32BufferAttribute(b.p,3).setUsage(T.DynamicDrawUsage);
  g.setAttribute('position',pos);g.setAttribute('color',new T.Float32BufferAttribute(b.c,3));g.setIndex(b.ix);
  if(b.paintRoles){coatAttribute=g.attributes.color;coatRoles=Uint8Array.from(b.paintRoles);basecoatVertex=coatRoles.indexOf(0);}
  if(name==='plate'){const uv=[];for(let i=0;i<b.parts.length;i++){const front=b.parts[i]==='frontBumper';uv.push(.5+(front?-1:1)*b.p[i*3]/.429,.5+(b.p[i*3+1]-(front?.433:.705))/.092)}g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));}
  g.index.setUsage(T.DynamicDrawUsage);g.computeVertexNormals();g.attributes.normal.setUsage(T.DynamicDrawUsage);
  const mesh=new T.Mesh(g,mats[name]);mesh.name='live node skin / '+name;
  // The opaque lamp housing already casts its silhouette. Bulb filaments,
  // inserts and glass should not cost a separate sun-shadow draw per circuit.
  const emitter=name==='brake'||name==='reverse'||name==='plateBulb'||/^(marker|beam|high|indicator|aux|stop|reverse)_[FR][LR]$/.test(name);
  mesh.castShadow=!emitter&&name!=='glass'&&name!=='lenses';mesh.receiveShadow=name!=='glass'&&name!=='lenses';mesh.frustumCulled=false;
  if(name==='glass'||name==='lenses')mesh.renderOrder=2;
  group.add(mesh);
  const map=new Uint32Array(b.parts.length),partIndex=Uint8Array.from(b.parts,k=>names.indexOf(k)),faces=g.index.array.slice(),lim=new Float32Array(faces.length/3);
  g.userData.partNames=names;g.userData.partIndex=partIndex;
  for(let i=0;i<b.parts.length;i++)map[i]=bind(b.parts[i],b.p[i*3],b.p[i*3+1],b.p[i*3+2]);
  for(let j=0;j<faces.length;j+=3){let big=0;
   for(let k=0;k<3;k++){const a=3*faces[j+k],d=3*faces[j+(k+1)%3];big=Math.max(big,(b.p[a]-b.p[d])**2+(b.p[a+1]-b.p[d+1])**2+(b.p[a+2]-b.p[d+2])**2)}
   lim[j/3]=(.11+Math.sqrt(big)*2.55)**2;
  }
  // Faces from different material carriers are batched into one draw call. Record their
  // contiguous runs once: a cracked bumper must not rescan the cabin, rear lamps, etc.
  const ranges=[];let prior=null;
  for(let i=0;i<faces.length;i+=3){const part=points[map[faces[i]]].part;
   if(!prior||prior.part!==part){prior={part,start:i,end:i+3};ranges.push(prior);}else prior.end=i+3;}
  draws.push({g,pos,map,faces,lim,mesh,ranges})
 }
 // All anchors are registered at construction. Pack their immutable weights and gather
 // the live node coordinates once per render rather than dereferencing a distinct node
 // prototype up to six times per vertex. Float64 preserves the old weighted-sum order.
 const xyz=new Float64Array(3*N.length);let ids,weights,begin,offset,worldXYZ,anchors;
 function seal(){let count=0;for(const p of points)count+=p.idx.length;
  // Each panel normally has one rotating material island, shared by thousands of render
  // anchors. Lay *unchanged* weights out by panel; the common path then streams numbers,
  // not tens of thousands of unrelated JS objects, when a second damaged car wakes.
  ids=3*N.length<65536?new Uint16Array(count):new Uint32Array(count);weights=new Float64Array(count);
  const owners=new Map();for(const part of parts.values())owners.set(part,[]);
  for(const p of points)owners.get(p.part).push(p);
  begin=new Uint32Array(points.length+1);offset=new Float64Array(3*points.length);
  worldXYZ=new Float64Array(3*points.length);
  const order=[];let k=0,slot=0;for(const [part,list] of owners){
   const body=[],sides=[];part.cacheVersion=-1;part.cacheYielded=false;
   for(const p of list)(p.sideWeight>0?sides:body).push(p);
   part.bodyStart=slot;
   for(const p of [...body,...sides]){
    order[slot]=p;begin[slot]=k;p.slot=slot++;p.begin=k;
    for(let i=0;i<p.idx.length;i++,k++){ids[k]=3*p.idx[i];weights[k]=p.w[i];}p.end=k;p.idx=p.w=null;
   }
   part.bodyEnd=part.bodyStart+body.length;part.sidesEnd=slot;
  }
  begin[slot]=k;
  // Reuse existing maps: they now address the packed output array directly.
  for(const d of draws)for(let i=0;i<d.map.length;i++)d.map[i]=3*points[d.map[i]].slot;
  for(let i=0;i<order.length;i++)points[i]=order[i];
  anchors=[...new Set([...cabinAnchors,...Object.values(paneGrid).flat()])];
  // Generators, string keys, paint lists and primitive OBJ-style arrays are build-only.
  // Never retain an extra uncompressed copy in every parked car.
  restP.clear();B.supports.clear();B.b={};B.panes={};
 }
 function update(only=null){
  topology();let checkFaces=false;
  for(const part of parts.values()){for(const c of part.clusters)rotation(c);if(part.hasBreak||part.restoreFaces)checkFaces=true;}
  for(let i=0,j=0;i<N.length;i++){const n=N[i];xyz[j++]=n.x;xyz[j++]=n.y;xyz[j++]=n.z;}
  for(const part of parts.values())if(part.returnFrames)for(const r of part.returnFrames){
   const c=clustersAt[r.ids[0]];r.cluster=r.ids.every(id=>clustersAt[id]===c)?c:null;
   if(r.cluster){r.fit.update(r.q);r.R.setFromMatrix4(qm.makeRotationFromQuaternion(r.q));}
  }
  const hood=parts.get('hood');if(hood?.sheetFrames)for(const f of hood.sheetFrames){const a=f.ids,c=clustersAt[a[0]];f.cluster=clustersAt[a[1]]===c&&clustersAt[a[2]]===c?c:null;if(f.cluster)f.refresh();}
  let yielded=false;for(const f of folds){
   const old=f.H;
   if(f.q)f.H=Math.max(-f.cap,Math.min(f.cap,f.q.plastic))*.85;
   else{const plastic=Math.max(0,(f.b.original-f.b.rest)-.002*f.L);
    f.H=plastic>0?Math.min(f.cap,2.1*plastic,.24*Math.sqrt(Math.max(0,2*f.L*plastic-plastic*plastic))):0;}
   // Irreversible wrinkling changes only under a new yield or reconnected topology.
   // Deformed positions/rotations still follow the actual physical cage every frame.
   if(Math.abs(f.H)>.0001)yielded=true;if(f.H!==old)f.owner.foldVersion++;
  }
  // Split islands and independent bumper returns retain the complete original per-anchor
  // transform. A debug-only cockpit update also takes this sparse path.
  function detailed(p){
   const part=p.part,c=clustersAt[p.primary],re=c.R.elements,isSplit=part.clusters.length>1;
   let x=0,y=0,z=0,dx=p.dx,dy=p.dy,dz=p.dz;
   if(isSplit){let ww=0,rrx=0,rry=0,rrz=0;
    for(let k=p.begin;k<p.end;k++){const j=ids[k],i=j/3;if(clustersAt[i]!==c)continue;
     const s=weights[k],n=N[i];x+=xyz[j]*s;y+=xyz[j+1]*s;z+=xyz[j+2]*s;
     ww+=s;rrx+=n.rx*s;rry+=n.ry*s;rrz+=n.rz*s;}
    ww=1/ww;x*=ww;y*=ww;z*=ww;dx=p.ox-rrx*ww;dy=p.oy-rry*ww;dz=p.oz-rrz*ww;
   }else{for(let k=p.begin;k<p.end;k++){const j=ids[k],s=weights[k];x+=xyz[j]*s;y+=xyz[j+1]*s;z+=xyz[j+2]*s;}}
   if(p.foldVersion!==part.foldVersion){
    let pos=0,neg=0;for(const l of p.links){
     if(l.f.H===0)continue;
     if(isSplit){const s=l.f.q||l.f.b;if(clustersAt[s.a]!==c||clustersAt[s.b]!==c||l.f.q&&clustersAt[s.c]!==c)continue;}
     const val=l.f.H*l.k;pos=Math.max(pos,val);neg=Math.min(neg,val);
    }
    p.foldH=(pos+neg)*part.wrinkleScale;p.foldVersion=part.foldVersion;
   }
   const h=yielded?p.foldH:0;
   dx+=h*p.normal[0];dy+=h*p.normal[1];dz+=h*p.normal[2];
   p.x=x+re[0]*dx+re[3]*dy+re[6]*dz;
   p.y=y+re[1]*dx+re[4]*dy+re[7]*dz;
   p.z=z+re[2]*dx+re[5]*dy+re[8]*dz;
   if(p.sideWeight>0&&p.sideFrame.cluster===c){const f=p.sideWeight,L=p.sideFrame.R.elements;
    if(f===1){
     p.x=x+L[0]*dx+L[3]*dy+L[6]*dz;p.y=y+L[1]*dx+L[4]*dy+L[7]*dz;p.z=z+L[2]*dx+L[5]*dy+L[8]*dz;
    }else{
     // Blend orientation on the unit-quaternion sphere, NEVER the two
     // displaced vertices. Thus a real residual wrinkle or off-plane
     // distance keeps its magnitude, including on an independently flying lip.
     const a=c.worldQ,b=p.sideFrame.q,h=a.dot(b)<0?-f:f,g=1-f;
     tmpQ.set(g*a.x+h*b.x,g*a.y+h*b.y,g*a.z+h*b.z,g*a.w+h*b.w).normalize();
     tmp.set(dx,dy,dz).applyQuaternion(tmpQ);p.x=x+tmp.x;p.y=y+tmp.y;p.z=z+tmp.z;
    }
   }
   const d=3*p.slot;worldXYZ[d]=p.x;worldXYZ[d+1]=p.y;worldXYZ[d+2]=p.z;
  }
  if(only){for(const p of only)detailed(p);return;}
  for(const part of parts.values()){
   if(part.clusters.length!==1){part.cacheVersion=-1;for(let i=part.bodyStart;i<part.bodyEnd;i++)detailed(points[i]);}
   else{
    // Irreversible folds change on yields/topology edits, NOT for a rigid translation
    // of an already dented car. Position interpolation is still recomputed every frame.
    if(part.cacheVersion!==part.foldVersion||part.cacheYielded!==yielded){
     part.cacheVersion=part.foldVersion;part.cacheYielded=yielded;
     for(let i=part.bodyStart;i<part.bodyEnd;i++){const p=points[i];
      if(p.foldVersion!==part.foldVersion){
       let lo=0,hi=0;for(const l of p.links){const val=l.f.H*l.k;hi=Math.max(hi,val);lo=Math.min(lo,val);}
       p.foldH=(hi+lo)*part.wrinkleScale;p.foldVersion=part.foldVersion;
      }
      const h=yielded?p.foldH:0,j=3*p.slot;
      offset[j]=p.dx+h*p.normal[0];offset[j+1]=p.dy+h*p.normal[1];offset[j+2]=p.dz+h*p.normal[2];
     }
    }
    const r=part.clusters[0].R.elements,m00=r[0],m01=r[3],m02=r[6],m10=r[1],m11=r[4],m12=r[7],m20=r[2],m21=r[5],m22=r[8];
    for(let u=part.bodyStart,j=u*3;u<part.bodyEnd;u++,j+=3){
     let x=0,y=0,z=0;
     for(let q=begin[u],end=begin[u+1];q<end;q++){const i=ids[q],s=weights[q];x+=xyz[i]*s;y+=xyz[i+1]*s;z+=xyz[i+2]*s;}
     const dx=offset[j],dy=offset[j+1],dz=offset[j+2];
     worldXYZ[j]=x+m00*dx+m01*dy+m02*dz;worldXYZ[j+1]=y+m10*dx+m11*dy+m12*dz;worldXYZ[j+2]=z+m20*dx+m21*dy+m22*dz;
    }
   }
   for(let i=part.bodyEnd;i<part.sidesEnd;i++)detailed(points[i]);
  }
  // These are the only externally observable point wrappers (glass, lamps, cockpit).
  for(const p of anchors){const j=3*p.slot;p.x=worldXYZ[j];p.y=worldXYZ[j+1];p.z=worldXYZ[j+2];}
  for(const {g,pos,map,faces,lim,ranges} of draws){
   const ar=pos.array;for(let i=0,j=0;i<map.length;i++){
    const q=map[i];ar[j++]=worldXYZ[q];ar[j++]=worldXYZ[q+1];ar[j++]=worldXYZ[q+2]
   }
   if(checkFaces){
    const dst=g.index.array;let dirty=false;
    for(const run of ranges){
     if(!run.part.hasBreak){
      if(run.part.restoreFaces){for(let i=run.start;i<run.end;i+=3)if(dst[i+1]!==faces[i+1]||dst[i+2]!==faces[i+2]){dst[i+1]=faces[i+1];dst[i+2]=faces[i+2];dirty=true;}}
      continue;
     }
     for(let i=run.start;i<run.end;i+=3){
     const a=points[map[faces[i]]/3],b=points[map[faces[i+1]]/3],c=points[map[faces[i+2]]/3];
     let ok=true;if(a.part.hasBreak){
      ok=rootOf[a.primary]===rootOf[b.primary]&&rootOf[a.primary]===rootOf[c.primary];
      if(ok){const l=lim[i/3],u=3*a.slot,v=3*b.slot,w=3*c.slot,P=worldXYZ;
       ok=(P[u]-P[v])**2+(P[u+1]-P[v+1])**2+(P[u+2]-P[v+2])**2<=l
       &&(P[u]-P[w])**2+(P[u+1]-P[w+1])**2+(P[u+2]-P[w+2])**2<=l
       &&(P[v]-P[w])**2+(P[v+1]-P[w+1])**2+(P[v+2]-P[w+2])**2<=l;}
     }
     if(dst[i+1]!== (ok?faces[i+1]:faces[i]) || dst[i+2]!== (ok?faces[i+2]:faces[i])){
       dst[i+1]=ok?faces[i+1]:faces[i];dst[i+2]=ok?faces[i+2]:faces[i];dirty=true
     }
    }}
    if(dirty)g.index.needsUpdate=true
   }
   pos.needsUpdate=true;normalsFast(g)
  }
  if(checkFaces)for(const part of parts.values())part.restoreFaces=false;
 }
 // Invisible registration points use the *same* deformable cage and interpolation as the skins.
 // Gaskets remain on the host shell; there is exactly one glazing surface, the fracture renderer.
 const anchor=(pn,x,y,z)=>points[bind(pn,x,y,z)],paneGrid={},K=7;
 for(const [key,def] of Object.entries(B.panes)){
  const grid=[];for(let y=0;y<K;y++)for(let x=0;x<K;x++)grid.push(anchor(def.part,...def.rest(x/(K-1),y/(K-1))));paneGrid[key]=grid;
 }
 function samplePane(key,u,v,out){const grid=paneGrid[key];if(!grid)return out.set(0,0,0);
  const U=clamp(u,0,1)*(K-1),V=clamp(v,0,1)*(K-1),i=Math.min(K-2,Math.floor(U)),j=Math.min(K-2,Math.floor(V)),x=U-i,y=V-j,
   a=grid[j*K+i],b=grid[j*K+i+1],c=grid[(j+1)*K+i],d=grid[(j+1)*K+i+1],p=(1-x)*(1-y),q=x*(1-y),r=(1-x)*y,t=x*y;
  return out.set(a.x*p+b.x*q+c.x*r+d.x*t,a.y*p+b.y*q+c.y*r+d.y*t,a.z*p+b.z*q+c.z*r+d.z*t);
 }
 function setPaint(hex){
  const next=new T.Color(hex);if(next.equals(currentPaint))return;
  currentPaint.copy(next);const swatches=coatColors(next);
  for(let i=0;i<coatRoles.length;i++){const c=swatches[coatRoles[i]];coatAttribute.setXYZ(i,c.r,c.g,c.b);}
  coatAttribute.needsUpdate=true;
 }
 const cabinAnchors=[];return {update,seal,setPaint,get paintHex(){return '#'+new T.Color().fromBufferAttribute(coatAttribute,basecoatVertex).getHexString()},anchor:(...args)=>{const a=anchor(...args);cabinAnchors.push(a);return a},updateCabinFrame:()=>update(cabinAnchors),samplePane,vertices:points.length,frames:parts.size}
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
  // Split outer prong and dark milled pocket give the spokes visible thickness.
  b.face(dummy,'satin',0x708287,[rr(a+.025,.081,side*.100),rr(a-.045,.146,side*.089),rr(a+.026,.164,side*.085),rr(a+.067,.125,side*.096)]);
  b.face(dummy,'satin',C.chrome,[rr(a+.098,.128,side*.090),rr(a+.128,.181,side*.084),rr(a+.244,.186,side*.077),rr(a+.206,.162,side*.086)]);
  b.rod(dummy,'satin',C.darkmetal,rr(a+.03,.043,side*.093),rr(a+.03,.043,side*.102),.0145,.014,8);
  const [x,y,z]=rr(a+.03,.043,side*.105);
  b.rod(dummy,'satin',C.steel,[side*.084,y,z],[x,y,z],.011,.010,6)
 }
 b.rod(dummy,'satin',C.chrome,[side*.056,0,0],[side*.095,0,0],.073,.063,15);
 b.rod(dummy,'satin',C.deep,[side*.096,0,0],[side*.102,0,0],.030,.028,13);
 b.line(dummy,'satin',C.ivory,[[side*.104,-.010,-.016],[side*.104,.014,-.006],[side*.104,-.002,.003],[side*.104,.010,.009],[side*.104,-.010,.018]],.0022,4);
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
  pos.needsUpdate=true;normalsFast(geom)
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
  mats=addLampMaterials(mkMat()),solid=new T.Group(),B=new Builder();
 solid.name='PALISADE S4 / independent node-skinned assembly';scene.add(solid);
 makeShell(B);makeCabin(B);makeEnds(B);makeEngine(B);coachwork(B);
 const skin=bindSkin(B,sim,solid,mats,vehicle.contacts?.faces),wheels=Array.from(physical,w=>createWheel(solid,w,sim.nodes,mats));
 const cockpit=createCockpit(solid,vehicle,skin.anchor),glassView=createGlassView(solid,vehicle,skin.samplePane),lightsView=createLampView(solid,vehicle,skin.anchor,mats);
 for(let i=0;i<2;i++){const seat=new Builder();makeFrontSeat(seat,i?.35:-.35);staticMesh(seat,mats,cockpit.seatMounts[i],i?'passenger seat on floor rails':'driver seat on floor rails');}
 skin.seal();
 // The normal sandbox uses the physical inspector, not this legacy overlay. Allocate
 // the optional line/point buffers only when a consumer explicitly shows them.
 let wire=null,shown=false,legacyWire=true,disposed=false;
 function setWire(value,showLegacy=true){shown=!!value;legacyWire=!!showLegacy;solid.visible=!shown;glassView.setVisible(!shown);lightsView.setVisible(!shown);if(shown&&legacyWire&&!wire)wire=makeWire(scene,sim,physical);if(wire){wire.ln.visible=wire.dots.visible=shown&&legacyWire;if(shown&&legacyWire)wire.update()}}
 function update(dt=0){
  if(disposed)return;
  if(shown){if(legacyWire)wire.update();skin.updateCabinFrame();cockpit.update(dt);return}
  skin.update();for(const w of wheels)w.update();cockpit.update(dt);glassView.update(dt);lightsView.update(dt)
 }
 function dispose(){
  if(disposed)return;disposed=true;lightsView.dispose();glassView.dispose();cockpit.dispose();const gs=new Set(),ms=new Set();
  for(const obj of wire?[solid,wire.ln,wire.dots]:[solid]){obj.traverse(o=>{if(o.geometry)gs.add(o.geometry);if(o.material)ms.add(o.material)});scene.remove(obj)}
  for(const g of gs)g.dispose();for(const m of Object.values(mats))ms.add(m);
  const ts=new Set();for(const m of ms){if(m.map)ts.add(m.map);m.dispose();}for(const t of ts)t.dispose();
 }
 setWire(false);update();
 return {update,setWire,setPaint:skin.setPaint,get paintHex(){return skin.paintHex},dispose,group:solid,cockpitFrame:cockpit.frame,cockpitState:cockpit.state,get steeringWheelRadians(){return cockpit.steeringWheelRadians},glassView,lightsView,skinVertices:skin.vertices,skinFrames:skin.frames}
}
