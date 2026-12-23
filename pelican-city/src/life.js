// Port du Vent: tiny city traffic and sidewalk theatre.
// Original procedural art. One merged, vertex-painted geometry per moving part.
import * as THREE from 'three';

const TAU=Math.PI*2;
const palette={
  tire:0x26373e,sole:0x293f47,chrome:0xd9d8bd,deepChrome:0x879a9a,
  window:0x385b6c,skyglass:0x83aeb1,ivory:0xffe6bc,black:0x273c48,
  lamp:0xffe7a5,red:0xcb5046
};
const sharedMaterial = () => new THREE.MeshStandardMaterial({vertexColors:true, roughness:0.79, metalness:0.04, flatShading:true});
const box=new THREE.BoxGeometry(1,1,1);
const ball=new THREE.SphereGeometry(1,10,6);
const coarseBall=new THREE.SphereGeometry(1,8,4);
const cyl10=new THREE.CylinderGeometry(1,1,1,10,1,false);
const cyl16=new THREE.CylinderGeometry(1,1,1,16,1,false);
const cone=new THREE.ConeGeometry(1,1,9);
const v3=(x,y,z)=>new THREE.Vector3(x,y,z);
const euler=new THREE.Euler(), quat=new THREE.Quaternion(), matrix=new THREE.Matrix4(), normalMat=new THREE.Matrix3(), tv=new THREE.Vector3(),tn=new THREE.Vector3(), col=new THREE.Color();
const gy=v3(0,1,0);

// Sections are [z, halfWidth, bottomY, topY, cornerBevel] in increasing z.
function shell(secs){
  const pos=[];
  const rings=secs.map(([z,w,b,t,e])=>{
    e=Math.max(.001,Math.min(e,(t-b)*.46,w*.35));
    return [[-w+e,b,z],[w-e,b,z],[w,b+e,z],[w,t-e,z],[w-e,t,z],[-w+e,t,z],[-w,t-e,z],[-w,b+e,z]];
  });
  const tri=(a,b,c)=>pos.push(...a,...b,...c);
  for(let i=0;i<rings.length-1;i++)for(let j=0;j<8;j++){
    const a=rings[i][j],b=rings[i][(j+1)%8],c=rings[i+1][(j+1)%8],d=rings[i+1][j];
    tri(a,b,c);tri(a,c,d);
  }
  for(let j=1;j<7;j++){
    tri(rings[0][0],rings[0][j+1],rings[0][j]);
    const l=rings[rings.length-1];tri(l[0],l[j],l[j+1]);
  }
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geo.computeVertexNormals();return geo;
}
function painter(){
  const p=[],n=[],c=[];
  function append(g,color,m){
    const pa=g.attributes.position,na=g.attributes.normal,ix=g.index;
    normalMat.getNormalMatrix(m);col.setHex(color);
    for(let i=0;i<(ix?ix.count:pa.count);i++){
      const j=ix?ix.getX(i):i;
      tv.fromBufferAttribute(pa,j).applyMatrix4(m);tn.fromBufferAttribute(na,j).applyMatrix3(normalMat).normalize();
      p.push(tv.x,tv.y,tv.z);n.push(tn.x,tn.y,tn.z);c.push(col.r,col.g,col.b);
    }
  }
  function part(g,color,x,y,z,sx,sy,sz,rx=0,ry=0,rz=0){
    quat.setFromEuler(euler.set(rx,ry,rz));matrix.compose(v3(x,y,z),quat,v3(sx,sy,sz));append(g,color,matrix);
  }
  function rect(color,x,y,z,w,h,d,rx=0,ry=0,rz=0){part(box,color,x,y,z,w,h,d,rx,ry,rz)}
  function oval(color,x,y,z,w,h,d,rx=0,ry=0,rz=0){part(ball,color,x,y,z,w,h,d,rx,ry,rz)}
  function lo(color,x,y,z,w,h,d,rx=0,ry=0,rz=0){part(coarseBall,color,x,y,z,w,h,d,rx,ry,rz)}
  function tube(color,x,y,z,r,h,rx=0,ry=0,rz=0,round=cyl10){part(round,color,x,y,z,r,h,r,rx,ry,rz)}
  function beam(color,x1,y1,z1,x2,y2,z2,w){
    const d=v3(x2-x1,y2-y1,z2-z1),l=d.length();if(!l)return;
    quat.setFromUnitVectors(gy,d.normalize());matrix.compose(v3((x1+x2)/2,(y1+y2)/2,(z1+z2)/2),quat,v3(w,l,w));append(cyl10,color,matrix);
  }
  function haul(color,secs){const geo=shell(secs);append(geo,color,new THREE.Matrix4());geo.dispose()}
  function finish(){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(n,3));g.setAttribute('color',new THREE.Float32BufferAttribute(c,3));g.computeBoundingSphere();return g}
  return {rect,oval,lo,tube,beam,part,haul,finish};
}
function paintCar(kind){
  const b=painter(),{tire,chrome,deepChrome,window:glass,ivory,black,lamp,red}=palette;
  const styles=[
    {body:0xc96049,roof:0xf8d9ad,trim:0xf0b989},
    {body:0xe9aa3f,roof:0xffefd0,trim:0x485c5d},
    {body:0x4a9d9a,roof:0xffe5b7,trim:0xf5c17f},
    {body:0x8b9fc2,roof:0xf2d6ae,trim:0xc45948}
  ];
  const {body,roof,trim}=styles[kind],van=kind===2,wagon=kind===3;
  const front=van?-2.28:-2.09,rear=van?2.36:wagon?2.27:2.06,fw=van?-1.42:-1.28,rw=van?1.49:1.30;
  b.haul(body,[[front,.64,.45,.90,.12],[front+.24,.89,.39,1.03,.15],[-1.28,.97,.42,1.10,.13],[.90,.96,.43,1.10,.12],[rear-.18,.90,.42,1.05,.15],[rear,.76,.49,.95,.12]]);
  b.rect(black,0,.43,0,1.63,.19,rear-front-.25);
  // Wheels are tucked under protruding fenders. Hubcaps / tyre rings are concentric.
  for(const z of [fw,rw])for(const side of [-1,1]){
    b.tube(tire,side*.88,.415,z,.40,.25,0,0,Math.PI/2,cyl16);
    b.tube(0xebe0c2,side*1.013,.415,z,.284,.024,0,0,Math.PI/2,cyl16);
    b.tube(deepChrome,side*1.027,.415,z,.222,.035,0,0,Math.PI/2,cyl16);
    b.tube(chrome,side*1.048,.415,z,.124,.045,0,0,Math.PI/2);
    b.lo(body,side*.853,.78,z,.177,.153,.52);
  }
  for(const side of [-1,1]){
    b.rect(trim,side*.966,.855,-.015,.035,.060,2.9);
    b.rect(deepChrome,side*.965,.51,.02,.03,.044,1.4);
    b.rect(chrome,side*.973,1.00,-.05,.030,.044,.18);
    b.beam(black,side*.85,1.12,-.77,side*1.04,1.20,-.81,.033);
    b.lo(body,side*1.08,1.22,-.82,.124,.092,.10);
  }
  // Body-colored corners, glazed windscreens and opaque painted metal all get real moving shadows.
  const windshield=van?-2.00:-1.02,roofnose=van?-1.59:-.51,roofrear=van?1.84:wagon?1.50:.76,back=van?2.22:wagon?1.86:1.38;
  const roofline=van?1.98:1.65;
  b.haul(glass,[[windshield,.81,.982,1.07,.04],[roofnose,.758,1.01,roofline,.09],[roofrear,.754,1.01,roofline,.09],[back,.80,1.01,1.15,.06]]);
  b.haul(roof,[[roofnose-.11,.69,roofline-.06,roofline+.015,.026],[roofnose+.11,.77,roofline-.025,roofline+.105,.056],[roofrear-.10,.77,roofline-.025,roofline+.105,.055],[roofrear+.09,.69,roofline-.064,roofline+.015,.031]]);
  for(const s of [-1,1]){
    b.beam(roof,s*.789,1.068,windshield,s*.730,roofline-.02,roofnose,.061);
    b.beam(roof,s*.787,1.07,back,s*.729,roofline-.015,roofrear,.065);
    b.rect(roof,s*.757,(roofline+1.06)/2,-.04,.061,roofline-1.07,.112);
    b.rect(chrome,s*.803,1.082,(windshield+back)/2,.035,.045,back-windshield-.09);
    // Wide delivery panel and original rising-sun/wave mark on the van.
    if(van){
      b.rect(roof,s*.765,1.48,.76,.068,.84,2.13);
      b.rect(trim,s*.805,1.175,.76,.02,.08,2.0);
      b.tube(body,s*.807,1.54,.70,.244,.022,0,0,Math.PI/2,cyl16);
      b.tube(0xf6b555,s*.825,1.58,.70,.139,.014,0,0,Math.PI/2,cyl16);
      b.rect(roof,s*.840,1.52,.70,.015,.045,.30);
      b.rect(roof,s*.840,1.45,.74,.015,.040,.20);
    }
    else if(wagon){b.rect(roof,s*.762,1.37,.81,.075,.53,.105)}
    // Characteristic swept side molding.
    b.beam(chrome,s*.946,.90,-1.62,s*.934,.925,1.68,.016);
  }
  for(const z of [front-.025,rear+.025]){
    b.rect(deepChrome,0,.564,z,1.80,.145,.16);
    b.rect(chrome,0,.604,z,1.87,.058,.19);
    b.rect(ivory,0,.645,z+(z<0?-.098:.098),.44,.15,.022);
    b.rect(black,.03,.65,z+(z<0?-.114:.114),.245,.025,.02);
  }
  for(const s of [-1,1]){
    b.tube(chrome,s*.592,.825,front-.020,.138,.059,Math.PI/2,0,0,cyl16);
    b.tube(lamp,s*.592,.825,front-.060,.106,.027,Math.PI/2,0,0,cyl16);
    b.rect(chrome,s*.634,.825,rear+.020,.254,.196,.055);
    b.rect(red,s*.634,.825,rear+.056,.211,.143,.024);
  }
  b.rect(black,0,.833,front-.044,.683,.161,.044);
  for(let l=0;l<3;l++)b.rect(chrome,0,.78+l*.052,front-.070,.593,.018,.022);
  if(kind===1){
    b.rect(black,0,roofline+.15,.14,.56,.14,.24);b.rect(0xfed675,0,roofline+.245,.14,.53,.12,.205);
    for(const s of [-1,1])for(let i=0;i<12;i++)
      b.rect(i%2?ivory:black,s*.969,.892,-.80+i*.15,.021,.10,.135);
  }
  if(wagon){
    for(const z of [-.25,.84]) b.rect(deepChrome,0,roofline+.15,z,1.65,.069,.069);
    b.oval(0xca6953,.19,roofline+.224,.14,.245,.058,1.59);
    b.oval(0xf5ba75,-.29,roofline+.237,.02,.228,.057,1.37);
    for(const z of [-.13,.77]) b.rect(0x84644a,-.06,roofline+.3,z,.99,.028,.052);
  }
  return b.finish();
}

const outfits=[
  {top:0x448892,shade:0x376b79,pants:0x344c65,skin:0xd99366,hair:0x4b3330,shoe:0x63544a,hat:0xe4c888}, // skipper
  {top:0xd86d55,shade:0xb95d4c,pants:0x525b78,skin:0xe4ac87,hair:0x693c32,shoe:0x71463d,hat:0xcba363}, // visitor
  {top:0xf2c055,shade:0xdb9353,pants:0x467c79,skin:0x985e4c,hair:0x382f2f,shoe:0x3f5159,hat:0xf5c669}, // artist
  {top:0xf2dfba,shade:0xd2bd9a,pants:0x426a83,skin:0xe9bd99,hair:0x9d6948,shoe:0x594749,hat:0x446a85}, // sailor
  {top:0x769a8f,shade:0x547b70,pants:0x8f6954,skin:0xbc8065,hair:0x473e3b,shoe:0x584b42,hat:0xb55a4f} // baker
];
function paintCitizen(k){
  const o=outfits[k], t=painter(),leg=painter(),arm=painter(),fore=painter();
  // Torso, neck and head with a readable silhouette at 20m.
  t.lo(o.top,0,1.02,.015,.230,.370,.164);
  t.lo(o.top,0,1.26,.016,.258,.174,.165);
  t.lo(o.pants,0,.815,.018,.205,.135,.158);
  t.tube(o.skin,0,1.41,.006,.094,.145);
  t.oval(o.skin,0,1.578,-.017,.166,.202,.152);
  t.lo(o.skin,-.168,1.55,-.014,.045,.063,.041);
  t.lo(o.skin,.168,1.55,-.014,.045,.063,.041);
  t.lo(o.skin,0,1.554,-.172,.041,.045,.040);
  for(const s of [-1,1]){
    t.lo(0x333943,s*.068,1.598,-.157,.0145,.016,.007);
    t.rect(o.hair,s*.07,1.63,-.147,.048,.012,.014,0,0,s*.08);
  }
  t.lo(o.hair,0,1.68,.006,.167,.112,.148);
  t.lo(o.hair,0,1.60,.075,.157,.129,.100);
  if(k===0){
    t.lo(o.hat,0,1.772,0,.21,.062,.183);
    t.tube(o.hat,0,1.797,.003,.149,.081);
    t.lo(0x484753,0,1.755,-.109,.185,.029,.139);
    t.rect(0xf2dabe,0,1.18,-.147,.335,.06,.021);
    t.rect(0xf2dabe,0,1.09,-.151,.327,.055,.021);
    t.rect(0xf2dabe,0,1.00,-.153,.319,.053,.019);
  }else if(k===1){
    t.part(cyl16,o.hat,0,1.748,0,.249,.035,.225);t.lo(o.hat,0,1.801,0,.155,.091,.149);
    t.part(cyl16,0x98533d,0,1.78,0,.152,.036,.151);
    t.lo(o.hair,-.133,1.5,.072,.062,.188,.095);
    t.lo(o.hair,.133,1.5,.072,.062,.188,.095);
    t.beam(0x5d493c,-.134,1.34,-.13,.184,.91,-.129,.026);
    t.rect(0xa3673c,.201,.885,-.014,.147,.219,.206,0,0,.12);
    t.rect(0xd49b53,.202,.953,-.028,.154,.052,.203,0,0,.12);
  }else if(k===2){
    t.lo(o.hair,-.09,1.741,.092,.117,.123,.119);
    t.lo(o.hair,.068,1.752,.095,.123,.127,.122);
    t.part(cyl16,0xd66e5e,0,1.716,-.005,.168,.044,.144);
    t.rect(0x487e86,0,1.097,-.151,.261,.364,.044);
    t.rect(0x406d78,0,1.054,-.187,.127,.097,.022);
    for(const s of [-1,1])t.beam(0x54848a,s*.105,1.40,-.12,s*.115,1.21,-.162,.026);
  }else if(k===3){
    t.lo(o.hat,0,1.765,.035,.189,.096,.156);
    t.lo(0xefe9d8,0,1.72,-.034,.169,.045,.144);
    t.lo(o.hat,0,1.729,-.103,.145,.028,.108);
    t.rect(0x35546a,0,1.27,-.157,.351,.041,.027);
    t.rect(0x35546a,0,1.165,-.161,.340,.044,.024);
    t.rect(0x35546a,0,1.071,-.164,.331,.042,.024);
    t.part(cone,0xd56948,.004,1.318,-.169,.065,.124,.041,0,0,Math.PI);
  }else{
    t.lo(o.hat,-.021,1.739,.004,.191,.069,.168);
    t.lo(o.hair,0,1.462,-.026,.146,.094,.126);
    t.lo(o.skin,0,1.501,-.102,.089,.057,.080);
    t.rect(0xf3daa8,0,1.078,-.152,.283,.439,.036);
    t.rect(0xceb185,0,.981,-.18,.181,.099,.02);
  }
  // Joint-local geometry: hips at y=.80, shoulders at y=1.30.
  leg.lo(o.pants,0,-.183,0,.103,.234,.108);
  leg.lo(o.pants,0,-.475,.018,.086,.206,.086);
  leg.rect(o.pants,0,-.65,.008,.137,.084,.144);
  leg.lo(o.shoe,0,-.729,-.061,.103,.082,.164);
  leg.rect(palette.sole,0,-.772,-.052,.171,.035,.248);
  if(k===1||k===3) leg.rect(0xdbcab0,0,-.746,-.100,.158,.024,.173);
  arm.lo(o.top,0,-.078,0,.086,.117,.094);
  arm.lo(k===0||k===1||k===3?o.skin:o.top,0,-.191,0,.061,.099,.069);
  if(k===0||k===3)arm.rect(o.shade,0,-.143,0,.129,.028,.121);
  fore.lo(o.skin,0,-.104,-.010,.055,.132,.061);
  fore.lo(o.skin,0,-.235,-.024,.061,.071,.056);
  return [t.finish(),leg.finish(),arm.finish(),fore.finish()];
}

const lerp=(a,b,t)=>a+(b-a)*t;
const shortest=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
// Lane-centre polylines, with rounded corners entirely inside each crossroads.
function makeRoute(x0,x1,z0,z1,clockwise){
  let cs=[[x0,z0],[x1,z0],[x1,z1],[x0,z1]];
  if(!clockwise)cs=cs.reverse();
  const pts=[],lane=2.58,bend=clockwise?2.65:5.25;
  for(let n=0;n<cs.length;n++){
    const p=cs[(n+3)%4],q=cs[n],r=cs[(n+1)%4];
    const ax=Math.sign(q[0]-p[0]),az=Math.sign(q[1]-p[1]),bx=Math.sign(r[0]-q[0]),bz=Math.sign(r[1]-q[1]);
    const cx=q[0]-lane*(az+bz),cz=q[1]+lane*(ax+bx);
    const sx=cx-ax*bend,sz=cz-az*bend,ex=cx+bx*bend,ez=cz+bz*bend;
    for(let j=0;j<=10;j++){
      const t=j/10,u=1-t;pts.push([u*u*sx+2*u*t*cx+t*t*ex,u*u*sz+2*u*t*cz+t*t*ez]);
    }
  }
  const seg=[];let total=0;
  pts.forEach((v,i)=>{const w=pts[(i+1)%pts.length],dx=w[0]-v[0],dz=w[1]-v[1],len=Math.hypot(dx,dz);if(len<.001)return;
    seg.push({x:v[0],z:v[1],dx:dx/len,dz:dz/len,at:total,end:total+len,len});total+=len;
  });
  function locate(s,out){s=((s%total)+total)%total;let lo=0,hi=seg.length-1;
    while(lo<hi){const m=(lo+hi)>>1;if(s>=seg[m].end)lo=m+1;else hi=m}
    const a=seg[lo],t=s-a.at;out.x=a.x+a.dx*t;out.z=a.z+a.dz*t;out.dx=a.dx;out.dz=a.dz;out.yaw=Math.atan2(-a.dx,-a.dz);return out;
  }
  function nearest(x,z){let best=Infinity,dist=0;for(const a of seg){
    const t=Math.max(0,Math.min(a.len,(x-a.x)*a.dx+(z-a.z)*a.dz));
    const dx=x-(a.x+t*a.dx),dz=z-(a.z+t*a.dz),d=dx*dx+dz*dz;
    if(d<best){best=d;dist=a.at+t}
  }return dist}
  return {total,locate,nearest};
}
function gen(seed=18271){return()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}}
function batches(scene,name,g,material,count){
  const m=new THREE.InstancedMesh(g,material,count);m.name=name;m.castShadow=true;m.receiveShadow=true;m.frustumCulled=false;
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);scene.add(m);return m;
}
export function createLife(scene,city){
  const mat=sharedMaterial(),rng=gen(), compact=typeof window!=='undefined'&&Math.min(window.innerWidth,window.innerHeight)<680;
  const routes=[makeRoute(-52,0,-52,52,true),makeRoute(0,52,-52,52,true),makeRoute(-52,52,-52,0,false),
     makeRoute(-52,52,0,52,false),makeRoute(-52,0,-52,0,true),makeRoute(0,52,0,52,false)];
  // First oncoming coupe and the sun-coloured taxi are visible from the start on the central boulevard.
  const plan=[[0,-2.58,2,0],[1,2.58,-13,1],[2,28,2.58,2],[3,37,49,3],[0,-50,-15,2],[1,48,20,0],
   [2,-32,-53,3],[3,-49,21,1],[4,-33,-48,0],[5,18,53,2],[1,11,48,3],[4,-18,-2,1],[0,-24,50,3],[2,53,-24,0]];
  if(compact)plan.length=11;
  const roads=[],traffic=[],counts=[0,0,0,0];
  const cars=plan.map(([r,x,z,k],idx)=>{
    const route=routes[r],item={id:idx,route,s:route.nearest(x,z),k,slot:counts[k]++,desired:3.3+rng()*1.7,spd:0,turn:0,pose:{},ahead:{},nextSpd:0};
    item.spd=item.desired*.90;route.locate(item.s,item.pose);traffic.push({x:item.pose.x,z:item.pose.z,yaw:item.pose.yaw,width:2.05,length:k===2?4.7:4.25,radius:1.13,speed:item.spd});
    return item;
  });
  for(let k=0;k<4;k++)roads.push(batches(scene,'Côte · vehicle '+(k+1),paintCar(k),mat,counts[k]));
  const people=[],pCounts=[0,0,0,0,0];
  const add=(axis,road,side,lo,hi,f,k,dir)=>{
    const pos=lerp(lo,hi,f),scale=.87+rng()*.19;
    const a={axis,line:road+side*7.8,side,lo,hi,pos,dir,yaw:axis==='z'?(dir>0?Math.PI:0):(dir>0?-Math.PI/2:Math.PI/2),
      k,slot:pCounts[k]++,v:.80+rng()*.46,phase:rng()*TAU,scale,wait:0,wave:0,cool:0,offset:0,variation:rng()};
    people.push(a);
  };
  add('z',0,-1,8.5,42,.27,0,-1);add('z',0,1,8.5,42,.46,1,1);add('z',0,-1,8.5,42,.86,2,1);
  add('z',0,1,-42,-8.5,.96,3,-1);add('x',0,1,8.5,42,.29,4,-1);add('x',0,-1,-42,-8.5,.61,1,1);
  const routesPed=[];
  for(const axis of ['x','z'])for(const line of [-52,0,52])for(const side of [-1,1])for(const half of [0,1])routesPed.push([axis,line,side,half?-42:8.5,half?-8.5:42]);
  // Deterministic shuffle keeps the residential blocks as occupied as the town square.
  for(let i=routesPed.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[routesPed[i],routesPed[j]]=[routesPed[j],routesPed[i]]}
  const n=compact?18:24;for(let i=0;i<n;i++)add(...routesPed[i],.14+rng()*.72,i%5,rng()>.5?1:-1);
  const rigs=pCounts.map((count,k)=>paintCitizen(k).map((g,j)=>batches(scene,'Côte · pedestrian '+(k+1)+' part '+j,g,mat,count*(j===0?1:2))));
  const root=new THREE.Object3D(),part=new THREE.Object3D(),armPose=new THREE.Matrix4(),worldPose=new THREE.Matrix4(),probe={};
  let ringEdge=0;
  const update=(dt,time,player={})=>{
    dt=Math.max(0,Math.min(.10,dt||0));time=time||0;
    const px=player.x??Infinity,pz=player.z??Infinity;
    // Compute desired speeds from a single frame of positions: no fighting over render order.
    for(const a of cars){
      const o=a.pose,dx=px-o.x,dz=pz-o.z,l=dx*o.dx+dz*o.dz,w=Math.abs(dx*o.dz-dz*o.dx);
      let wanted=a.desired;
      if(w<2.1&&l>=-1.5&&l<10.0)wanted=Math.min(wanted,Math.max(0,(l-3.85)*1.20));
      for(const b of cars){if(b===a)continue;const q=b.pose,rx=q.x-o.x,rz=q.z-o.z;if(Math.abs(rx)>11||Math.abs(rz)>11)continue;
        const ahead=rx*o.dx+rz*o.dz,across=Math.abs(rx*o.dz-rz*o.dx);
        if(across<1.65&&ahead>0&&ahead<10&&q.dx*o.dx+q.dz*o.dz>.4)wanted=Math.min(wanted,Math.max(0,(ahead-5.0)*.95));
        // At crossing roads yield to an occupied crossing and choose a deterministic right of way.
        const alignment=Math.abs(q.dx*o.dx+q.dz*o.dz);
        if(alignment<.48&&ahead>0&&ahead<8){
          const d1=ahead,d2=-(rx*q.dx+rz*q.dz);
          if(d2>-2.25&&d2<4.2&&((d2<1.8)||b.id<a.id))wanted=Math.min(wanted,Math.max(0,(d1-3.6)*1.30));
        }
      }
      a.nextSpd=a.spd+THREE.MathUtils.clamp(wanted-a.spd,-dt*9.5,dt*1.8);
    }
    for(const a of cars){
      a.spd=a.nextSpd;a.s=(a.s+a.spd*dt)%a.route.total;
      const o=a.route.locate(a.s,a.pose);a.route.locate(a.s+.48,probe);
      const yaw=o.yaw+shortest(o.yaw,probe.yaw)*.50;
      root.position.set(o.x,.010,o.z);root.rotation.set(0,yaw,0);root.scale.setScalar(1);root.updateMatrix();roads[a.k].setMatrixAt(a.slot,root.matrix);
      const q=traffic[a.id];q.x=o.x;q.z=o.z;q.yaw=yaw;q.speed=a.spd;
    }
    roads.forEach(m=>{m.instanceMatrix.needsUpdate=true});
    const ring=Number(player.ring)||0,newRing=ring>.12&&ringEdge<=.12;ringEdge=ring;
    for(const a of people){
      const baseX=a.axis==='z'?a.line:a.pos,baseZ=a.axis==='z'?a.pos:a.line;
      const dx=px-baseX,dz=pz-baseZ,dist2=dx*dx+dz*dz;
      a.cool=Math.max(0,a.cool-dt);a.wave=Math.max(0,a.wave-dt);
      if((newRing||ring>.72)&&a.cool===0&&dist2<225){a.wave=1.26+a.variation*.4;a.cool=3.0;}
      const moving=!a.wait&&a.wave<=0&&dist2>1.7;
      if(moving){a.pos+=a.v*a.dir*dt;a.phase+=a.v*dt*6.35;
        if(a.pos>=a.hi||a.pos<=a.lo){a.pos=Math.min(a.hi,Math.max(a.pos,a.lo));a.dir=-a.dir;a.wait=.32+a.variation*.72;}
      }else if(a.wait)a.wait=Math.max(0,a.wait-dt);
      const forward=a.axis==='z'?(a.dir>0?Math.PI:0):(a.dir>0?-Math.PI/2:Math.PI/2);
      const look=(a.wave>0&&dist2>.04)?Math.atan2(-dx,-dz):forward;
      a.yaw+=shortest(a.yaw,look)*Math.min(1,dt*4.8);
      const sidestep=dist2<9?((a.axis==='z'?dx:dz)>0?-.32:.32):0;
      a.offset=lerp(a.offset,sidestep,Math.min(1,dt*2.6));
      const x=a.axis==='z'?a.line+a.offset:a.pos,z=a.axis==='z'?a.pos:a.line+a.offset;
      const step=moving?Math.sin(a.phase):0, sway=moving?Math.cos(2*a.phase)*.020:Math.sin(time*1.3+a.variation*8)*.005;
      root.position.set(x,.081+sway*a.scale,z);root.rotation.set(0,a.yaw,0);root.scale.setScalar(a.scale);root.updateMatrix();
      const mesh=rigs[a.k];mesh[0].setMatrixAt(a.slot,root.matrix);
      for(let h=0;h<2;h++){
        const s=h?1:-1,num=a.slot*2+h,raise=a.wave>0&&h===1?Math.min(1,a.wave*5,(1.70-a.wave)*5):0;
        part.position.set(s*.109,.795,0);part.rotation.set(s*step*.48,0,s*.028);part.updateMatrix();worldPose.multiplyMatrices(root.matrix,part.matrix);mesh[1].setMatrixAt(num,worldPose);
        part.position.set(s*.219,1.30,.012);part.rotation.set(-s*step*.39,0,s*(.13+raise*(2.02+.14*Math.sin(time*9))));part.updateMatrix();armPose.multiplyMatrices(root.matrix,part.matrix);mesh[2].setMatrixAt(num,armPose);
        part.position.set(0,-.242,0);part.rotation.set(-.19-.11*Math.max(0,s*step)-raise*.33,0,s*(raise*(.85+.22*Math.sin(time*13))));part.updateMatrix();
        worldPose.multiplyMatrices(armPose,part.matrix);mesh[3].setMatrixAt(num,worldPose);
      }
    }
    for(const r of rigs)for(const m of r)m.instanceMatrix.needsUpdate=true;
  };
  update(0,0,{});
  return {update,traffic,carCount:cars.length,pedestrianCount:people.length};
}
