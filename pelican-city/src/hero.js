/*
 * Port Vetra: rigged, original procedural pelican and step-through courier bicycle.
 * Axes: +Y up, -Z forward. Both root nodes remain under the caller's control.
 * Meshes are batched by moving part (not by feather/spoke/colour).
 */
import * as THREE from 'three';

const TAU=Math.PI*2, PI=Math.PI, clamp=THREE.MathUtils.clamp;
const T = {
  feather:0xfff3d9, cream:0xf9dfb9, white:0xfffae9, shadow:0xd9c5ad,
  down:0xe9d5be, wing:0xe8c5a5, buff:0xc6a991, slate:0x516174,
  prim:0x343d50, dark:0x202c3b, teal:0x08777d, light:0x44c2b9,
  sky:0x86dbcd, orange:0xff9358, scarlet:0xdf533c, ruby:0xb83f41,
  sand:0xffcc79, honey:0xd99b58, leather:0x995441, brass:0xf8c662,
  metal:0xafc9c4, tire:0x233640, steel:0x587579, night:0x233e4e
};
const MAT = new THREE.MeshStandardMaterial({vertexColors:true, roughness:0.72, metalness:0.045});
const vx=new THREE.Vector3(),vy=new THREE.Vector3(),vz=new THREE.Vector3();
const mkV=(x,y,z)=>new THREE.Vector3(x,y,z);
const IDQ=new THREE.Quaternion(), ONE=mkV(1,1,1), UP=mkV(0,1,0);
const euler = (x=0,y=0,z=0)=>new THREE.Quaternion().setFromEuler(new THREE.Euler(x,y,z));
const qBetween = (a,b)=>new THREE.Quaternion().setFromUnitVectors(UP,b.clone().sub(a).normalize());
const palette = new Map();
function clr(c){if(!palette.has(c))palette.set(c,new THREE.Color(c));return palette.get(c)}
class Batch {
  constructor(){this.pos=[];this.nor=[];this.col=[];this.idx=[]}
  add(g,color,at=[0,0,0],rotation=IDQ,scale=ONE){
    const trans=new THREE.Matrix4().compose(mkV(...at),rotation,scale),base=this.pos.length/3, rgb=clr(color);
    g.applyMatrix4(trans);
    const p=g.attributes.position,n=g.attributes.normal;
    for(let i=0;i<p.count;i++){
      this.pos.push(p.getX(i),p.getY(i),p.getZ(i));this.nor.push(n.getX(i),n.getY(i),n.getZ(i));this.col.push(rgb.r,rgb.g,rgb.b)
    }
    const idx=g.index;
    if(idx){for(let i=0;i<idx.count;i++)this.idx.push(base+idx.getX(i))}
    else{for(let i=0;i<p.count;i++)this.idx.push(base+i)}
    g.dispose();return this
  }
  ell(c,p,scale,rot=IDQ,seg=14,ring=9){
    return this.add(new THREE.SphereGeometry(1,seg,ring),c,p,rot,mkV(...scale))
  }
  box(c,p,s,q=IDQ){return this.add(new THREE.BoxGeometry(...s),c,p,q)}
  rod(c,a,b,r1=.02,r2=r1,seg=8){
    const A=mkV(...a),B=mkV(...b),len=A.distanceTo(B);
    if(len<.00001)return this;
    return this.add(new THREE.CylinderGeometry(r2,r1,len,seg,1,false),c,A.clone().lerp(B,.5).toArray(),qBetween(A,B))
  }
  line(c,points,r=.014,seg=7){
    for(let k=0;k<points.length-1;k++)this.rod(c,points[k],points[k+1],r,r,seg)
    for(let k=1;k<points.length-1;k++)this.ell(c,points[k],[r,r,r],IDQ,seg,4)
    return this
  }
  // [axis, center on ortho axis, radiusX, radiusUP/radiusZ, optional negative-radiusY, optional offsetX]
  loft(c,axis,sections,steps=16){
    const sec=[...sections].sort((a,b)=>a[0]-b[0]), p=[],ix=[];
    for(const [h,off,w,up,down=up,ox=0] of sec){
      for(let j=0;j<steps;j++){
        const a=TAU*j/steps, cs=Math.cos(a),sn=Math.sin(a);
        if(axis==='z')p.push(ox+w*cs,off+(sn>0?up:down)*sn,h);
        else p.push(ox+w*cs,h,off-(sn>0?up:down)*sn);
      }
    }
    for(let k=0;k<sec.length-1;k++)for(let j=0;j<steps;j++){
      const a=k*steps+j,b=k*steps+((j+1)%steps),d=a+steps,c=b+steps;ix.push(a,b,c,a,c,d)
    }
    const l=(sec.length-1)*steps;
    for(let j=1;j<steps-1;j++){ix.push(0,j+1,j);ix.push(l,l+j,l+j+1)}
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setIndex(ix);g.computeVertexNormals();
    return this.add(g,c)
  }
  torus(c,p,r,thick,orientation=euler(0,PI/2,0),sides=32,section=7){
    return this.add(new THREE.TorusGeometry(r,thick,section,sides),c,p,orientation)
  }
  finish(name,parent){
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(this.pos,3));
    g.setAttribute('normal',new THREE.Float32BufferAttribute(this.nor,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(this.col,3));g.setIndex(this.idx);
    g.computeBoundingSphere();const m=new THREE.Mesh(g,MAT);m.name=name;m.castShadow=true;m.receiveShadow=true;
    if(parent)parent.add(m);return m
  }
}
function group(name,parent){let g=new THREE.Group();g.name=name;if(parent)parent.add(g);return g}
function foot(sign){
  const b=new Batch(), outline=[
    [-.055,.084],[-.079,.024],[-.115,-.071],[-.161,-.181],[-.148,-.206],[-.065,-.164],
    [-.021,-.228],[.005,-.260],[.030,-.244],[.047,-.173],[.110,-.198],[.142,-.185],
    [.111,-.108],[.077,-.026],[.061,.066],[.036,.099]
  ];
  const sh=new THREE.Shape();outline.forEach(([x,z],i)=>sh[i?'lineTo':'moveTo'](x*sign,-z));sh.closePath();
  const g=new THREE.ExtrudeGeometry(sh,{depth:.027,bevelEnabled:true,bevelSegments:1,bevelThickness:.012,bevelSize:.014,steps:1});
  b.add(g,T.orange,[0,.02,0],euler(-PI/2));
  b.ell(T.honey,[0,.065,.016],[.057,.042,.076]);
  for(const [x,z] of [[-.149,-.184],[.002,-.239],[.130,-.184]]){
    b.rod(T.sand,[0,.06,.02],[x*sign,.048,z],.021,.009)
  }
  return b.finish('webbed foot')
}
function wing(side,isRiding){
  const b=new Batch();
  // Each feather is a lenticular airfoil tapering in plan to a pen-nib point.
  const feather=(c,ax,ay,az,bx,by,bz,rx,ry)=>{
    const sections=[];
    [[0,.22],[.17,.77],[.41,1],[.70,.83],[.91,.37],[1,.035]].forEach(([t,s])=>{
      sections.push([az+(bz-az)*t,ay+(by-ay)*t+.023*Math.sin(t*PI),rx*s,ry*s,ry*s,(ax+(bx-ax)*t)*side])
    });b.loft(c,'z',sections,10)
  };
  if(!isRiding){
    b.loft(T.cream,'z',[
      [-.28,.97,.066,.094,.084,.307*side],[-.16,1.005,.148,.209,.154,.334*side],
      [.07,.984,.15,.233,.185,.355*side],[.29,.927,.139,.210,.15,.347*side],
      [.50,.866,.095,.152,.113,.309*side],[.73,.841,.022,.035,.045,.244*side]
    ]);
    for(let j=0;j<5;j++){
      feather([T.slate,T.prim,T.slate,T.dark,T.prim][j],
              .442-j*.011,.98+j*.012,.025+j*.012,
              .399-j*.046,.708+j*.03,.51+j*.066,.048,.077-j*.006);
    }
    for(let j=0;j<6;j++){
      const off=j*.047;feather([T.white,T.down,T.cream][j%3],.412-j*.006,.959+j*.025,-.115+off,
      .466-j*.031,.78+j*.027,.225+off,.044,.054);
    }
    feather(T.white,.335,1.09,-.195,.399,1.029,.30,.083,.086)
  }else{
    // Bent wing follows the flanks, then curls forward to rest directly on the grips.
    b.loft(T.cream,'z',[
      [-.69,.548,.049,.040,.035,.373*side],[-.54,.609,.078,.073,.064,.414*side],
      [-.25,.707,.106,.114,.092,.445*side],[-.020,.802,.107,.173,.111,.441*side],
      [.14,.917,.104,.137,.112,.388*side],[.21,.97,.054,.083,.077,.32*side]
    ]);
    for(let j=0;j<4;j++)feather([T.slate,T.prim,T.slate,T.dark][j],
       .447-j*.013,.748+j*.017,-.12+j*.027,.369+j*.015,.538+j*.012,-.74+j*.044,.032,.035);
    for(let j=0;j<5;j++)feather([T.white,T.down,T.cream][j%3],.418+j*.005,.929-j*.018,.14-j*.049,
       .472-j*.005,.725-j*.021,-.16-j*.047,.039,.065);
  }
  return b.finish(isRiding?'wing on handlebar':'folded primary feathers')
}
function wheel(){
  const b=new Batch();b.torus(T.tire,[0,0,0],.405,.058,undefined,36,8);
  for(const s of [-1,1]){
    b.torus(T.sand,[s*.035,0,0],.395,.018,undefined,36,6);
    b.torus(T.metal,[s*.019,0,0],.362,.018,undefined,36,6);
    for(let j=0;j<14;j++){
      const a=TAU*(j+(s<0?.45:0))/14,off=a+(j%2 ? .5:-.5);
      b.rod(j%2?T.metal:T.steel,[s*.057,.058*Math.sin(off),.058*Math.cos(off)],
             [s*.014,.359*Math.sin(a),.359*Math.cos(a)],.0065,.0055,5)
    }
  }
  b.rod(T.metal,[-.082,0,0],[.082,0,0],.069,.069,14);
  b.rod(T.steel,[-.117,0,0],[.117,0,0],.029,.029,10);
  b.box(T.brass,[.014,.226,.083],[.023,.085,.035],euler(PI/8));
  return b.finish('rotating wheel')
}
function fender(b,zc,base,targetC) {
  // Quadrilateral curved mudguard shell above the tire.
  const r=.482,verts=[],top=[],N=16;
  for(let i=0;i<=N;i++){
    const a= -.16 + (PI+.32)*i/N;
    for(const x of [-.070,0,.070]){
      const rr=r+(x===0?.025:0);verts.push(x,base+rr*Math.sin(a),zc+rr*Math.cos(a))
    }
    // Wind the arched tin guard outwards so the sun catches its painted top.
    if(i<N)for(let k=0;k<2;k++){
      const v=i*3+k;top.push(v,v+1,v+4,v,v+4,v+3)
    }
  }
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));
  g.setIndex(top);g.computeVertexNormals();b.add(g,targetC);
}
function makeBike(parent){
  const b=new Batch(),forkB=new Batch(),rack=new Batch();
  const wheelY=.464,frontZ=-.824,rearZ=.824;
  const frontGroup=group('steering fork',parent);frontGroup.position.set(0,0,frontZ);
  const F=(x,y,z)=>[x,y,z-frontZ];
  const ax=[0,.462,.035],seatBase=[0,1.024,.259],head=[0,1.009,-.615],headLo=[0,.82,-.67];
  // Chromoly step-through with a double, curved down-tube and contrasting lugs.
  b.line(T.teal,[ax,[0,.51,-.196],[0,.636,-.41],headLo],.061,10);
  b.line(T.light,[[0,.725,.161],[0,.72,-.06],[0,.811,-.27],head],.036,10);
  b.rod(T.teal,ax,seatBase,.055,.048,12);b.rod(T.sky,headLo,head,.066,.063,12);
  for(const s of [-1,1]){
    b.rod(T.teal,[s*.045,.464,.035],[s*.105,wheelY,rearZ],.040,.026);
    b.rod(T.light,[s*.037,.91,.233],[s*.107,wheelY,rearZ],.031,.020);
    b.rod(T.brass,[s*.117,wheelY,rearZ],[s*.140,wheelY,rearZ],.036,.036);
    forkB.line(T.teal,[F(s*.116,wheelY,frontZ),F(s*.096,.541,-.76),F(s*.061,.85,-.674)],.033);
    forkB.rod(T.sky,F(s*.060,.82,-.676),F(s*.04,.91,-.647),.048,.043);
  }
  b.rod(T.metal,[0,.993,.250],[0,1.121,.295],.036,.032);
  b.ell(T.leather,[0,1.121,.259],[.142,.050,.217],euler(.06));
  b.ell(T.night,[0,1.147,.261],[.147,.045,.226],euler(.05));
  forkB.line(T.metal,[F(0,1.012,-.616),F(0,1.193,-.586),F(0,1.201,-.670)],.032,9);
  for(const s of [-1,1]){
    forkB.line(T.metal,[F(0,1.202,-.669),F(s*.223,1.185,-.675),F(s*.33,1.22,-.604),F(s*.427,1.22,-.558)],.024);
    forkB.rod(T.leather,F(s*.314,1.218,-.609),F(s*.456,1.222,-.549),.036,.038,9);
    forkB.line(T.steel,[F(s*.246,1.188,-.675),F(s*.13,.991,-.84),F(s*.036,.802,-.693)],.009,5);
  }
  forkB.ell(T.brass,F(.235,1.237,-.669),[.058,.050,.058]);
  forkB.rod(T.night,F(0,.946,-.668),F(0,.991,-.847),.027,.023);
  forkB.ell(T.teal,F(0,1.008,-.846),[.087,.078,.114]);
  forkB.ell(0xffe6a1,F(0,1.008,-.928),[.069,.062,.032]);
  // Rear parcel carrier, dynamo lamp, and waterproof postal panniers.
  for(const s of [-1,1]){
    b.line(T.steel,[[s*.108,.467,.824],[s*.140,1.027,1.055],[s*.140,1.037,.53],[s*.064,.918,.256]],.018);
    b.rod(T.steel,[s*.116,.478,.828],[s*.14,1.03,.582],.013,.014);
  }
  for(const z of [.58,.73,.88,1.03])b.rod(T.metal,[-.14,1.03,z],[.14,1.03,z],.014,.014);
  for(const s of [-1,1]){
    const p=group('postal pannier',parent);p.position.set(s*.198,.781,.793);p.rotation.z=s*.07;
    const bag=new Batch();
    bag.loft(T.teal,'y',[[-.208,0,.060,.164],[-.177,.008,.095,.204],[.142,0,.102,.223],[.202,0,.087,.193]],12);
    bag.loft(T.light,'y',[[.066,0,.106,.228],[.14,0,.118,.232],[.224,.013,.081,.201]],12);
    for(const zz of [-.110,.105]){
      bag.box(T.honey,[s*.103,.010,zz],[.024,.297,.039],euler(.02));
      bag.box(T.brass,[s*.12,.063,zz],[.024,.043,.054]);
    }
    // Cream enamel envelope badge with folded lines on the pannier's outward face.
    bag.box(T.white,[s*.117,.131,0],[.018,.100,.169]);
    bag.line(T.scarlet,[[s*.131,.17,-.073],[s*.131,.12,0],[s*.131,.17,.073]],.006,5);
    bag.finish('flap, straps & enamel letter badge',p);
  }
  b.box(T.ruby,[0,.942,1.14],[.083,.073,.056]);
  b.box(T.orange,[0,.945,1.171],[.060,.047,.015]);
  fender(b,rearZ,wheelY,T.teal);fender(forkB,0,wheelY,T.teal);
  for(const s of [-1,1]){
    for(const dz of [-.32,.32]){
      b.rod(T.metal,[s*.105,wheelY,rearZ],[s*.065,.80,rearZ+dz],.009,.008,5);
      forkB.rod(T.metal,[s*.105,wheelY,0],[s*.065,.80,dz],.009,.008,5);
    }
  }
  b.rod(T.steel,[-.122,.464,.035],[.122,.464,.035],.065,.065,14);
  b.torus(T.brass,[.139,.464,.035],.132,.019,undefined,24,7);
  b.rod(T.steel,[.135,.464,.035],[.148,.464,.035],.097,.097,18);
  b.torus(T.steel,[.139,wheelY,rearZ],.066,.012,undefined,20,6);
  b.line(T.steel,[[.139,.595,.035],[.139,.531,.824],[.139,.397,.824],[.139,.334,.035]],.012);
  b.rod(T.sand,[0,.853,-.453],[0,.92,-.532],.041,.039);
  b.finish('frame, chain, carrier, fittings',parent);forkB.finish('fork, mudguard, lamp, bell, handlebar',frontGroup);
  const w1=wheel(),w2=wheel();
  w1.position.set(0,wheelY,0);frontGroup.add(w1);
  w2.position.set(0,wheelY,rearZ);parent.add(w2);
  const crank=group('crankshaft',parent);crank.position.set(0,.464,.035);
  const cr=new Batch();
  for(const s of [-1,1]){
    cr.rod(T.metal,[s*.148,0,0],[s*.18,0,s*.188],.025,.022);
    cr.rod(T.steel,[s*.177,0,s*.188],[s*.28,0,s*.188],.019,.019);
  }
  cr.finish('paired crank arms',crank);
  const pedals=[-1,1].map(s=>{
    const a=new Batch();a.box(T.night,[0,0,0],[.141,.038,.105]);for(const z of [-.041,.041])a.box(T.brass,[0,0,z],[.109,.021,.015]);
    const mesh=a.finish('level pedal',parent);return mesh
  });
  return {frontGroup,w1,w2,crank,pedals}
}
function birdHead(){
  const b=new Batch();
  b.loft(T.white,'z',[
    [-.752,1.695,.055,.082,.056],[-.694,1.714,.150,.147,.106],[-.593,1.749,.217,.177,.155],
    [-.459,1.749,.239,.193,.188],[-.344,1.720,.212,.176,.162],[-.255,1.687,.132,.127,.123],[-.207,1.681,.019,.036,.035]
  ],20);
  // Fluttery nape feathers keep the silhouette recognisably avian, even from rear.
  for(const s of [-1,0,1]){
    b.loft(s===0?T.cream:T.down,'z',[
      [-.362,1.735,.081,.090,.061,s*.079],[-.242,1.715,.073,.073,.054,s*.092],
      [-.119,1.670,.041,.046,.039,s*.105],[-.043,1.614+Math.abs(s)*.022,.008,.009,.009,s*.124]
    ],10)
  }
  // Bill = hard upper mandible + flexible, fluted, hanging gular pouch.
  b.loft(T.orange,'z',[
    [-1.542,1.537,.012,.017,.024],[-1.458,1.533,.044,.024,.044],[-1.300,1.552,.071,.032,.093],
    [-1.076,1.570,.096,.043,.157],[-.891,1.581,.119,.050,.197],[-.749,1.587,.139,.058,.176],
    [-.648,1.601,.132,.073,.122],[-.617,1.621,.080,.045,.086]
  ],18);
  b.loft(T.sand,'z',[
    [-1.560,1.536,.008,.014,.019],[-1.532,1.556,.029,.026,.026],[-1.468,1.560,.049,.037,.020],
    [-1.224,1.590,.079,.045,.022],[-1.028,1.611,.100,.048,.022],[-.849,1.635,.121,.054,.026],
    [-.710,1.658,.147,.061,.041],[-.627,1.672,.113,.053,.041]
  ],18);
  // A darker oral seam, saffron flutes, nail, and ivory ridge rather than a plain cone.
  for(const s of [-1,1]){
    b.line(T.leather,[[s*.127,1.646,-.690],[s*.121,1.626,-.855],[s*.098,1.604,-1.025],
                      [s*.076,1.583,-1.23],[s*.048,1.555,-1.453],[s*.022,1.545,-1.522]],.0095,5);
    b.line(T.scarlet,[[s*.124,1.587,-.717],[s*.110,1.511,-.863],[s*.083,1.480,-1.042],
                      [s*.054,1.497,-1.288],[s*.027,1.511,-1.437]],.0075,5);
    b.ell(T.leather,[s*.093,1.685,-.772],[.015,.009,.037],euler(0,s*.14,.0),10,6);
    b.ell(T.sand,[s*.184,1.758,-.622],[.045,.090,.116],euler(0,s*.24,s*.10));
    b.ell(T.dark,[s*.210,1.773,-.635],[.032,.073,.076],euler(0,s*.23,0));
    b.ell(T.white,[s*.227,1.777,-.646],[.024,.059,.059],euler(0,s*.23,0));
    b.ell(0x398f96,[s*.246,1.776,-.656],[.016,.046,.042],euler(0,s*.23,0));
    b.ell(T.night,[s*.256,1.776,-.665],[.011,.036,.032],euler(0,s*.23,0));
    b.ell(T.white,[s*.264,1.792,-.677],[.007,.014,.013],IDQ,9,6);
    b.line(T.buff,[[s*.165,1.827,-.676],[s*.198,1.847,-.628],[s*.205,1.844,-.598]],.013,7)
  }
  b.line(T.cream,[[0,1.713,-.708],[0,1.684,-.87],[0,1.648,-1.07],[0,1.610,-1.33],[0,1.583,-1.46]],.006,5);
  b.ell(T.scarlet,[0,1.530,-1.544],[.024,.032,.025],euler(.12),10,6);
  // Salt-white peaked harbour cap with brass studs, stitched stripe and anchor pin.
  b.loft(T.night,'y',[
    [1.874,-.463,.194,.179],[1.885,-.468,.230,.205],[1.940,-.464,.238,.211],
    [1.955,-.454,.200,.176]
  ],20);
  b.ell(T.night,[0,1.895,-.632],[.229,.028,.202],euler(.09),20,6);
  b.loft(T.white,'y',[
    [1.926,-.451,.228,.201],[1.953,-.445,.267,.233],[1.991,-.422,.278,.235],
    [2.043,-.402,.245,.201],[2.075,-.383,.169,.142],[2.085,-.378,.030,.023]
  ],20);
  b.loft(T.teal,'y',[[1.931,-.453,.234,.205],[1.943,-.451,.253,.219]],20);
  b.line(T.brass,[[-.200,1.923,-.568],[-.119,1.927,-.643],[0,1.930,-.680],
    [.119,1.927,-.643],[.200,1.923,-.568]],.014);
  for(const s of [-1,1])b.ell(T.brass,[s*.208,1.924,-.566],[.020,.020,.020],IDQ,8,6);
  b.ell(T.teal,[0,1.978,-.663],[.066,.055,.020],IDQ,14,7);
  b.torus(T.brass,[0,2.001,-.686],.011,.005,euler(0,0,0),12,5);
  b.line(T.brass,[[0,1.992,-.686],[0,1.951,-.690],[-.035,1.969,-.687]],.006,5);
  b.line(T.brass,[[0,1.951,-.690],[.035,1.969,-.687]],.006,5);
  b.rod(T.brass,[-.018,1.982,-.687],[.018,1.982,-.687],.005,.005,5);
  const m=b.finish('captain: head, eye rings, bill & cap');m.geometry.translate(0,-1.49,.353);
  return m
}
function torso(){
  const b=new Batch();
  b.loft(T.feather,'z',[
    [-.536,.886,.037,.109,.098],[-.450,.889,.216,.213,.212],[-.335,.877,.309,.303,.302],
    [-.127,.865,.371,.342,.335],[.082,.864,.394,.326,.319],[.294,.871,.375,.264,.275],
    [.472,.872,.275,.173,.172],[.609,.884,.164,.101,.092],[.703,.907,.042,.030,.028]
  ],20);
  // Neck's changing centreline joins breast to skull in an S-profile.
  b.loft(T.white,'y',[
    [.838,-.253,.239,.189],[.990,-.308,.248,.199],[1.121,-.339,.218,.173],
    [1.264,-.333,.166,.133],[1.387,-.303,.139,.120],[1.479,-.322,.135,.125],
    [1.574,-.365,.164,.154],[1.669,-.419,.160,.130]
  ],18);
  for(let j=-3;j<=3;j++){
    const a=Math.abs(j);
    b.loft(j%2===0?T.cream:T.down,'z',[
      [.388,.888,.081,.063,.050,.044*j],[.550,.883+.008*a,.084,.061,.043,.060*j],
      [.743-.019*a,.892+.013*a,.053,.041,.029,.076*j],[.920-.058*a,.943+.007*a,.008,.010,.008,.084*j]
    ],10);
    if(a>=2)b.loft(T.slate,'z',[[.651,.856,.051,.035,.02,j*.065],[.747,.866,.057,.032,.020,j*.067],[.847-.012*a,.889,.009,.013,.008,j*.078]],8)
  }
  // Handkerchief, sailor knot and two fishtail ends visible from follow cam.
  b.loft(T.ruby,'y',[[1.097,-.335,.225,.176],[1.137,-.339,.225,.177],[1.185,-.34,.213,.165]],18);
  b.loft(T.scarlet,'y',[[1.118,-.340,.229,.182],[1.157,-.339,.226,.173],[1.173,-.338,.216,.169]],18);
  b.ell(T.orange,[.091,1.139,-.159],[.071,.054,.060],euler(.32));
  for(const s of [-1,1]){
    b.loft(s>0?T.scarlet:T.ruby,'z',[
      [-.16,1.133,.051,.031,.023,.099+.016*s],[-.051,1.209,.057,.026,.024,.128+.027*s],
      [.105,1.207,.065,.023,.018,.128+.045*s],[.226,1.155,.054,.019,.014,.155+.058*s],
      [.341+.022*s,1.109+.020*s,.008,.009,.007,.155+.065*s]
    ],9)
  }
  return b.finish('feathered body, S-neck, fan tail & neckerchief')
}
function legPart(c0,c1){
  const b=new Batch();b.rod(c0,[0,0,0],[0,.86,0],.041,.033,9);b.rod(c1,[0,.86,0],[0,1,0],.036,.032,9);
  b.ell(c1,[0,.97,0],[.041,.034,.039],IDQ,9,6);
  return b.finish('leg articulation')
}
function fitRod(mesh,a,b){
  vx.copy(b).sub(a);const length=Math.max(.001,vx.length());mesh.position.copy(a);
  mesh.scale.set(1,length,1);mesh.quaternion.setFromUnitVectors(UP,vx.multiplyScalar(1/length));
}
export function createHero(){
  const bird=group('courier pelican'),bike=group('port bicycle'),rig=group('body rig',bird);
  const bicycle=makeBike(bike),core=torso();rig.add(core);
  const head=birdHead();head.position.set(0,1.49,-.353);rig.add(head);
  const folded=[],reaching=[];
  for(const side of [-1,1]){const a=wing(side,false),b=wing(side,true);rig.add(a,b);folded.push(a);reaching.push(b)}
  const legs=[-1,1].map(s=>{
    const f=foot(s),upper=legPart(T.honey,T.sand),lower=legPart(T.orange,T.honey);bird.add(f,upper,lower);
    return {f,upper,lower,s,hip:new THREE.Vector3(),heel:new THREE.Vector3(),toe:new THREE.Vector3()}
  });
  let wheelSpin=0,crankPosition=.4,gait=.15,signals=0,previousBell=false,facing=true;
  const update=({dt=1/60,time=0,riding=true,speed=0,steer=0,bell=0}={})=>{
    dt=clamp(Number.isFinite(dt)?dt:0,0,.1);time=Number.isFinite(time)?time:0;
    speed=Number.isFinite(speed)?speed:0;steer=clamp(Number.isFinite(steer)?steer:0,-1,1);
    const abs=Math.abs(speed),motion=clamp(abs/(riding?3:1.55),0,1);
    if(riding){wheelSpin=(wheelSpin-speed*dt/.464)%TAU;crankPosition=(crankPosition-speed*dt*1.50)%TAU}
    else gait=(gait+speed*dt*3.65)%TAU;
    const ring=!!bell;if(ring&&!previousBell)signals=.7;previousBell=ring;
    signals=Math.max(0,signals-dt);
    const honk=Math.sin((.7-signals)*13)*signals*1.2;
    const walkBob=Math.abs(Math.sin(gait))*motion, breath=Math.sin(time*1.83);
    bicycle.w1.rotation.x=bicycle.w2.rotation.x=wheelSpin;
    bicycle.crank.rotation.x=crankPosition;
    // The fork steers with both front wheel and handlebars; the parked bike stays put.
    if(riding||facing)bicycle.frontGroup.rotation.y=THREE.MathUtils.damp(bicycle.frontGroup.rotation.y,-steer*.32,12,dt||.016);
    facing=riding;
    const cy=Math.sin(crankPosition),cz=Math.cos(crankPosition);
    rig.position.set(riding?-.009*steer:Math.sin(gait)*.034*motion,
      riding?.673+.015*motion*Math.sin(crankPosition*2):.035*walkBob,
      riding?.138:0);
    rig.rotation.set(riding?-.018+.019*motion*Math.cos(crankPosition*2):-.024*walkBob,
      0,riding?-.042*steer:Math.sin(gait)*.047*motion);
    head.rotation.set(.025*breath + (riding?.022*Math.sin(crankPosition*2):-.074*walkBob) + honk*.45,
      riding?steer*.105+.036*Math.sin(time*.67):.064*Math.sin(time*.77)+.035*Math.sin(gait)*motion,
      .025*Math.sin(time*1.14));
    for(let i=0;i<legs.length;i++){
      const leg=legs[i],s=leg.s,ang=gait+(s<0?PI:0),stride=Math.sin(ang);
      folded[i].visible=!riding;reaching[i].visible=riding;
      folded[i].rotation.z=s*(-.012-.025*motion*Math.sin(ang)+.07*honk);
      const py=.464-s*.188*cy,pz=.035+s*.188*cz;
      bicycle.pedals[i].position.set(s*.254,py,pz);
      let xx,yy,zz,tilt;
      if(riding){xx=s*.251;yy=py+.018;zz=pz+.091;tilt=.075*s*cz*motion}
      else{
        const lift=Math.max(0,Math.cos(ang))*motion;
        xx=s*(.200+.036*lift);yy=.003+lift*.147;zz=-.008-stride*.266*motion;
        tilt=lift*.24-stride*.068*motion;
      }
      leg.f.position.set(xx,yy,zz);leg.f.rotation.set(tilt,s*(riding?.005:.12),riding?0:s*.055*Math.max(0,Math.cos(ang))*motion);
      const hip=leg.hip.set(s*.213+rig.position.x,.604+rig.position.y,rig.position.z+.022);
      const toe=leg.toe.set(xx,yy+.075,zz+.022);
      // Backward-facing hock is solved in the sagittal plane; both toes track their pedal exactly.
      const dy=toe.y-hip.y,dz=toe.z-hip.z,span=Math.max(.0001,Math.hypot(dy,dz));
      const extra=riding?.103:.09,bend=Math.sqrt(Math.max(.003,(span*.5+extra)**2-(span*.5)**2));
      leg.heel.set((hip.x+toe.x)/2+s*.026,(hip.y+toe.y)/2+dz/span*bend,(hip.z+toe.z)/2-dy/span*bend);
      fitRod(leg.upper,hip,leg.heel);fitRod(leg.lower,leg.heel,toe);
    }
  };
  update();return {bird,bike,update}
}
