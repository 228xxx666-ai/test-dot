/* PALISADE / Drivers' compartment. Original artwork, metric dimensions.
   The dash, its fittings, the seats and the driver each have their own physical attachments.
   All visual poses sample the same interpolated node instant. */
import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {DRIVER_EYE,createSeatMount,createCowlMount,cowlBlend} from './driver-cell.js';
export const COCKPIT_VIEW=Object.freeze({eye:DRIVER_EYE,target:Object.freeze([-.351,.844,-1.30]),up:Object.freeze([0,1,0]),fov:65,near:.025});
export const STEERING_RATIO=15.2;
const P=Math.PI,tau=2*P,v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),qq=(x=0,y=0,z=0)=>new T.Quaternion().setFromEuler(new T.Euler(x,y,z)),ident=qq(),one=v(1,1,1),rad=d=>d*P/180;
const trim={dash:0x354149,dark:0x20292e,edge:0x47535a,leather:0x283237,accent:0xb6b8aa,satin:0x7f8d90,cloth:0x75796e,black:0x10181b,vent:0x303b3e,felt:0x495252,light:0xd9d8bd,amber:0xdb9352};
// Original screen-printed cluster. Canvas exists only at initialisation. It is
// deliberately not a HUD: these scales are textures on the dashboard in the car.
function drawMaps(){
 function canvas(w,h,draw){let c=null;if(typeof document!=='undefined'&&typeof document.createElement==='function')c=document.createElement('canvas');else if(typeof OffscreenCanvas!=='undefined')c=new OffscreenCanvas(w,h);
  let t;if(c){c.width=w;c.height=h;const k=c.getContext('2d');if(k){draw(k,w,h);t=new T.CanvasTexture(c);}}
  if(!t){t=new T.DataTexture(new Uint8Array([39,50,53,255]),1,1,T.RGBAFormat);t.needsUpdate=true;}
  t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;t.minFilter=T.LinearMipmapLinearFilter;t.magFilter=T.LinearFilter;t.generateMipmaps=true;return t;
 }
 const dials=canvas(1024,352,(c,W,H)=>{
  const grad=c.createLinearGradient(0,0,0,H);grad.addColorStop(0,'#142023');grad.addColorStop(.65,'#1c292a');grad.addColorStop(1,'#101b1c');c.fillStyle=grad;c.fillRect(0,0,W,H);
  c.lineCap='round';const text=(txt,x,y,size,color='#e0e0cb',weight='500')=>{c.font=weight+' '+size+'px Arial, sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillStyle=color;c.fillText(txt,x,y);};
  const arc=(x,y,r,a,b,width,color)=>{c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.arc(x,y,r,rad(a-90),rad(b-90));c.stroke();};
  function tick(x,y,r,a,len,col,sz){const dx=Math.sin(rad(a)),dy=-Math.cos(rad(a));c.beginPath();c.strokeStyle=col;c.lineWidth=sz;c.moveTo(x+dx*(r-len),y+dy*(r-len));c.lineTo(x+dx*r,y+dy*r);c.stroke();}
  function dial(x,y,r,max,figures,title){const size=figures>8?25:28;let g=c.createRadialGradient(x-r*.20,y-r*.31,r*.12,x,y,r);g.addColorStop(0,'#304044');g.addColorStop(.85,'#202d30');g.addColorStop(1,'#172225');c.beginPath();c.arc(x,y,r+6,0,tau);c.fillStyle=g;c.fill();arc(x,y,r+5,-169,169,2,'#536062');
   arc(x,y,r,-132,132,2,'#869590');if(title==='RPM × 1000')arc(x,y,r-4,86,132,8,'#b55b40');
   const n=figures*5;for(let i=0;i<=n;i++){const a=-132+264*i/n,maj=i%5===0,mid=!maj&&i%5===2,co=title==='RPM × 1000'&&a>=85?'#f4a16f':maj?'#edecd6':'#b4c1b6';tick(x,y,r-2,a,maj?15:mid?9:6,co,maj?4:2);if(maj){const rr=r-38;text(String(Math.round(max*i/n)),x+Math.sin(rad(a))*rr,y-Math.cos(rad(a))*rr,size,co);}}
   text(title,x,y+r*.48,14,'#b6c4b8','600');c.beginPath();c.arc(x,y,15,0,tau);c.fillStyle='#19282b';c.fill();
  }
  dial(318,157,126,8,8,'RPM × 1000');dial(699,157,126,220,11,'km/h');
  for(const [x,title] of [[92,'TEMP'],[930,'FUEL']]){arc(x,159,54,-75,75,2,'#9bada3');for(let i=0;i<5;i++)tick(x,159,54,-75+i*37.5,i%2?7:13,i===4&&x<200?'#d18a61':'#cbd4c8',3);text(title,x,183,16,'#a5b4aa','600');text(x<200?'C':'E',x-45,160,12);text(x<200?'H':'F',x+45,160,12);const a=x<200?-5:28,dx=Math.sin(rad(a)),dy=-Math.cos(rad(a));c.beginPath();c.moveTo(x,158);c.lineTo(x+dx*37,158+dy*37);c.strokeStyle='#b78458';c.lineWidth=4;c.stroke();}
  // Small non-illuminated pre-OBD telltale strip; no fictitious warning state.
  const strip=c.createLinearGradient(0,0,W,0);strip.addColorStop(0,'#303a39');strip.addColorStop(.5,'#132020');strip.addColorStop(1,'#303a39');c.fillStyle=strip;c.fillRect(110,292,W-220,37);
  text('PALISADE     /     S4',515,310,16,'#a7ac9a','600');text('OIL   •   CHG',231,310,13,'#687066');text('ABS   •   BRAKE',793,310,13,'#697166');
  c.fillStyle='#15211e';c.fillRect(610,236,179,29);c.strokeStyle='#626c5d';c.lineWidth=1;c.strokeRect(610,236,179,29);text('TOURING  /  S4',699,251,13,'#adb49a','600');
 });
 const face=canvas(512,378,(c,w,h)=>{c.fillStyle='#263035';c.fillRect(0,0,w,h);c.lineWidth=2;const text=(t,x,y,s,co)=>{c.fillStyle=co;c.font=`600 ${s}px Arial,sans-serif`;c.textAlign='center';c.textBaseline='middle';c.fillText(t,x,y);};
  c.fillStyle='#121d20';c.fillRect(7,8,498,139);c.fillStyle='#4b4c36';c.fillRect(130,24,251,51);c.strokeStyle='#7d7a54';c.strokeRect(130,24,251,51);text('FM 1     98.4',257,50,29,'#e5c688');text('STEREO  /  RDS',90,89,13,'#b1b9ad');
  for(let i=0;i<6;i++){c.fillStyle='#354047';c.fillRect(31+i*75,105,67,24);text(String(i+1),65+i*75,118,13,'#bdc1b2');}
  c.fillStyle='#151f22';c.fillRect(8,162,496,203);text('CABIN  AIR',257,189,12,'#9ea9a3');for(const [x,txt] of [[94,'TEMP'],[257,'FAN'],[418,'AIR']]){c.beginPath();c.arc(x,266,48,Math.PI*.78,Math.PI*2.22);c.strokeStyle='#77857f';c.lineWidth=4;c.stroke();c.beginPath();c.arc(x,266,48,Math.PI*.82,Math.PI*1.12);c.strokeStyle=txt==='TEMP'?'#86aebe':'#a0a9a0';c.stroke();c.beginPath();c.arc(x,266,48,Math.PI*1.85,Math.PI*2.18);c.strokeStyle=txt==='TEMP'?'#bc735d':'#a0a9a0';c.stroke();text(txt,x,337,14,'#adb4a7');}
 });
 const horn=canvas(256,96,(c,w,h)=>{c.clearRect(0,0,w,h);c.fillStyle='#4d5852';c.fillRect(0,0,w,h);c.textAlign='center';c.textBaseline='middle';c.fillStyle='#b4b8a6';c.font='600 25px Arial,sans-serif';c.fillText('P A L I S A D E',w/2,36);c.fillStyle='#99a396';c.font='14px Arial,sans-serif';c.fillText('S R S   A I R B A G',w/2,67);});
 return {dials,face,horn};
}
// A small silvered mirror. Traces the rear aperture and seat/headrest silhouette
// in cabin coordinates. The distant sky/asphalt is analytic; no expensive
// second scene render is inserted into a driving frame.
function rearMirror(){return new T.ShaderMaterial({side:T.DoubleSide,uniforms:{day:{value:1}},
 vertexShader:`varying vec3 loc,N,V;varying mat3 frame;
  void main(){loc=position;N=normal;frame=mat3(modelMatrix);vec3 eye=transpose(frame)*(cameraPosition-modelMatrix[3].xyz);V=eye-loc;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
 fragmentShader:`uniform float day;varying vec3 loc,N,V;varying mat3 frame;
  void main(){vec3 n=normalize(N),view=normalize(V);if(dot(n,view)<0.0)n=-n;vec3 ray=reflect(-view,n),r=frame*ray;
   float z=max(.06,ray.z);vec3 q=loc+ray*((1.17-loc.z)/z),h=loc+ray*((1.047-loc.z)/z);
   float side=.687-.175*clamp((q.y-.928)/.405,0.,1.);
   float aperture=smoothstep(.0,.017,q.y-.94)*(1.-smoothstep(.0,.015,q.y-1.34))*(1.-smoothstep(-.012,.013,abs(q.x)-side))*step(.02,ray.z);
   float horizon=.038+.012*sin(r.x*18.)+.012*cos(r.z*23.);float sky=smoothstep(horizon-.013,horizon+.009,r.y);
   vec3 landscape=mix(vec3(.095,.135,.14),mix(vec3(.48,.62,.65),vec3(.29,.48,.60),smoothstep(.07,.75,r.y)),sky);
   landscape=mix(landscape,vec3(.30,.38,.38),.55*exp(-abs(r.y-horizon)*43.));
   vec3 cab=mix(vec3(.038,.058,.062),vec3(.15,.17,.155),smoothstep(.90,1.36,q.y));
   float seat=1.-smoothstep(.0,.018,length(max(abs(h.xy-vec2(h.x<0.?-.37:.37,.902))-vec2(.109,.047),vec2(0)))-.014);
   vec3 col=mix(mix(cab,landscape,aperture),vec3(.105,.13,.12),seat*step(.02,ray.z));
   vec3 bright=mix(vec3(.062,.095,.15),vec3(1.),sqrt(day));gl_FragColor=vec4((col*.91+vec3(.022,.035,.038))*bright,1.0);
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
  }`});}
class Batch{
 constructor(materials){this.buf={};this.mats=materials;}
 push(key,geom,color,at=[0,0,0],rot=ident,scale=one){const g=geom.index?geom.toNonIndexed():geom;if(g!==geom)geom.dispose();g.applyMatrix4(new T.Matrix4().compose(v(...at),rot,scale));
  const dst=this.buf[key]??=( {p:[],n:[],c:[],uv:[]} ),pp=g.getAttribute('position'),nn=g.getAttribute('normal'),uu=g.getAttribute('uv'),t=new T.Color(color);
  for(let i=0;i<pp.count;i++){dst.p.push(pp.getX(i),pp.getY(i),pp.getZ(i));dst.n.push(nn.getX(i),nn.getY(i),nn.getZ(i));dst.c.push(t.r,t.g,t.b);dst.uv.push(uu?uu.getX(i):0,uu?uu.getY(i):0);}g.dispose();return this;
 }
 // Keep tiny manufactured vent blades but don't send 300 soft-skinned triangles
 // for a 1.8 mm bevel. Large wheel/panel profiles and all fittings remain modeled.
 box(at,size,col,key='vinyl',round=0,rot=ident){return this.push(key,round>.002?new RoundedBoxGeometry(size[0],size[1],size[2],round<.011?1:2,Math.min(round,...size.map(x=>x*.48))):new T.BoxGeometry(...size),col,at,rot);}
 mesh(rows,col,key='vinyl'){const vert=[],ix=[];rows.forEach(r=>r.forEach(p=>vert.push(...p)));const n=rows[0].length;for(let i=0;i<rows.length-1;i++)for(let j=0;j<n-1;j++){const a=i*n+j,b=a+1,c=a+n,e=c+1;ix.push(a,c,b,b,c,e);}const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(vert,3));g.setIndex(ix);g.computeVertexNormals();return this.push(key,g,col);}
 rod(a,b,r,tip,col,key='vinyl',count=10){const start=v(...a),end=v(...b),dir=end.clone().sub(start),len=dir.length();const q=new T.Quaternion().setFromUnitVectors(v(0,1,0),dir.normalize());return this.push(key,new T.CylinderGeometry(tip,r,len,count),col,start.lerp(end,.5).toArray(),q);}
 disk(at,r,t,col,key='vinyl',n=20){return this.push(key,new T.CylinderGeometry(r,r,t,n),col,at,qq(P/2));}
 panel(at,w,h,key){return this.push(key,new T.PlaneGeometry(w,h),0xffffff,at);}
 prism(profile,z,back,key,col){const coords=[],sh=new T.Shape();profile.forEach(([x,y],i)=>{if(!i)sh.moveTo(x,y);else sh.lineTo(x,y)});sh.closePath();const depth=z-back,geometry=new T.ExtrudeGeometry(sh,{depth,bevelEnabled:true,bevelSize:.0034,bevelThickness:.0034,bevelSegments:2,steps:1});return this.push(key,geometry,col,[0,0,back]);}
 done(parent,label,skeleton=null){for(const [k,b] of Object.entries(this.buf)){const g=new T.BufferGeometry();for(const [n,list,unit] of [['position',b.p,3],['normal',b.n,3],['color',b.c,3],['uv',b.uv,2]])g.setAttribute(n,new T.Float32BufferAttribute(list,unit));g.computeBoundingSphere();let m;
   if(skeleton){const n=g.attributes.position.count,i=new Uint16Array(n*4),w=new Float32Array(n*4);for(let j=0;j<n;j++){const f=cowlBlend(b.p[3*j]);i[4*j+1]=1;w[4*j]=1-f;w[4*j+1]=f;}
    g.setAttribute('skinIndex',new T.Uint16BufferAttribute(i,4));g.setAttribute('skinWeight',new T.Float32BufferAttribute(w,4));m=new T.SkinnedMesh(g,this.mats[k]);m.bindMode=T.DetachedBindMode;m.bind(skeleton,new T.Matrix4());m.frustumCulled=false;
   }else m=new T.Mesh(g,this.mats[k]);m.name=label+' / '+k;m.castShadow=false;m.receiveShadow=false;parent.add(m);}return parent;}
}
const AX=-.346,AY=.841,AZ=-.341; // wheel centre; left seat, not vehicle centreline
const CLUSTER={x:-.347,y:.885,z:-.534,w:.424,h:.145,tilt:-.17};
const roadFwd=v(...COCKPIT_VIEW.target).sub(v(...COCKPIT_VIEW.eye)).normalize();
export function createCockpit(parent,vehicle,anchor){
 const maps=drawMaps(),std=(p={})=>new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.80,metalness:.012,...p});
 const mts={vinyl:std(),metal:std({roughness:.39,metalness:.32}),silk:std({roughness:.69,metalness:.04}),
  dial:new T.MeshBasicMaterial({map:maps.dials,side:T.DoubleSide,toneMapped:false}),radio:new T.MeshBasicMaterial({map:maps.face,side:T.DoubleSide,toneMapped:false}),badge:std({map:maps.horn,roughness:.71}),
  needle:new T.MeshBasicMaterial({color:0xf17945,side:T.DoubleSide,toneMapped:false}),mirror:rearMirror()};
 const mount=new T.Group();mount.name='passenger-cell local cabin';parent.add(mount);const H=new Batch(mts),C=new Batch(mts);
 const sim=vehicle.sim??vehicle,seatFrames=[0,1].map(s=>createSeatMount(sim,s)),cowls=[0,1].map(s=>createCowlMount(sim,s));
 const group=(name,host=mount)=>{const g=new T.Group();g.name=name;host.add(g);return g};
 const seats=[group('driver seat rails'),group('passenger seat rails')],crossBones=[new T.Bone(),new T.Bone()];
 for(let i=0;i<2;i++){crossBones[i].name=i?'right cowl land':'left cowl land';mount.add(crossBones[i]);}
 const crossSkin=new T.Skeleton(crossBones); // both bind transforms are identity in the car's rest coordinates
 const stackMount=group('centre carrier brackets'),podMount=group('gauge pod bracket'),columnMount=group('steering-column bracket');
 // Formed lower shell and separate padded upper dashboard: tapered ends, swept
 // upper lip at the scuttle, shallow tiers instead of large square blocks.
 const station=[[-.745,.022],[-.677,.009],[-.58,0],[-.39,-.012],[-.18,-.011],[0,-.013],[.23,-.003],[.46,-.005],[.66,.006],[.745,.021]],section=[[.620,-.640],[.688,-.533],[.758,-.474],[.819,-.500],[.852,-.545],[.876,-.634],[.890,-.765],[.869,-.795],[.701,-.790]];
 H.mesh(station.map(([x,edge])=>section.map(([y,z])=>[x,y-.011*(Math.abs(x)/.745)**2,z-edge])),trim.dash);
 // Divided grained dash pad and narrow restrained walnut trim for a 1990s civilian saloon.
 H.mesh(station.map(([x,edge])=>[[x,.770,-.488-edge],[x,.782,-.485-edge],[x,.789,-.489-edge]]),0x55463c);
 H.mesh(station.map(([x,edge])=>[[x,.761,-.484-edge],[x,.764,-.484-edge]]),0x68706b,'metal');
 // Only dash-mounted fittings belong in this rigid instrument frame.
 // A-pillar trim and the scuttle are node-skinned in sedan.js.
 for(const a of [-1,1]){
  // Defrost slot at the base of the screen and front corner demister.
  H.box([a*.39,.884,-.735],[.39,.006,.022],trim.black,'vinyl',.004);for(let i=0;i<13;i++)H.box([a*(.224+i*.028),.888,-.735],[.004,.003,.017],trim.vent);
  H.box([a*.642,.878,-.696],[.099,.006,.035],trim.dark,'vinyl',.004);
  for(let i=0;i<5;i++)H.box([a*(.602+i*.018),.884,-.695],[.006,.004,.026],trim.vent);

 }
 // Two central directional vents and two outboard eyeball vents with individual louvres.
 function vent(x,y,z,w,h){H.box([x,y,z],[w,h,.019],trim.black,'vinyl',.008);for(let i=0;i<5;i++){const yy=y-h*.32+i*h*.16;H.box([x,yy,z+.013],[w*.88,.0035,.009],trim.vent,'vinyl',.0018,qq(-.18));}H.box([x-.018,y,z+.020],[.021,.009,.008],trim.satin,'metal',.002);}
 for(const a of [-1,1]){vent(a*.654,.803,-.493,.114,.064);vent(.006+a*.058,.834,-.500,.106,.045);}

 // Passenger glovebox lid, inset handle, key escutcheon; no extra unsupported physics body.
 H.mesh([[[.170,.760,-.479],[.690,.753,-.510]],[[.174,.668,-.526],[.668,.657,-.550]]],trim.edge);
 H.box([.422,.749,-.489],[.136,.016,.018],trim.dark,'vinyl',.004);H.box([.422,.753,-.477],[.106,.004,.009],trim.satin,'metal',.0018);
 // Center stack printed radio fascia, heater controls, hazard button, lower console.
 const stack=new T.Group();stack.name='centre heater and radio stack';stackMount.add(stack);stack.position.set(.007,.687,-.477);stack.rotation.x=-.24;
 const S=new Batch(mts);S.box([0,0,0],[.255,.204,.048],trim.dark,'vinyl',.012);S.panel([0,-.004,.025],.234,.174,'radio');
 for(const [x,rr] of [[-.084,.016],[0,.016],[.084,.016]]){S.disk([x,-.034,.029],rr,.011,trim.black);S.disk([x,-.034,.036],rr*.86,.003,trim.vent);S.box([x-.001,-.034+rr*.45,.042],[.0027,.010,.001],trim.light,'silk');}
 for(const x of [-.089,.090])S.disk([x,.057,.032],.011,.010,trim.dark);
 S.box([.0,.102,.018],[.044,.023,.013],0x792e2f,'vinyl',.004);S.prism([[0,.111],[-.010,.096],[.010,.096]],.027,.026,'silk',0xd39b84);S.done(stack,'radio and heater controls');
 H.mesh([[[-.132,.681,-.480],[.133,.681,-.480]],[[-.137,.540,-.389],[.134,.540,-.389]],[[-.118,.501,-.26],[.120,.501,-.26]]],trim.dark);
 // Instrument hood. The brow projects a little toward the driver to shade both dials; lacks any opaque overlay in their sightline.
 const gong=new T.Group();gong.name='instrument pod';gong.position.set(CLUSTER.x,CLUSTER.y,CLUSTER.z);gong.rotation.x=CLUSTER.tilt;podMount.add(gong);const G=new Batch(mts);
 G.box([0,0,-.017],[.450,.163,.030],trim.black,'vinyl',.013);G.panel([0,0,.001],CLUSTER.w,CLUSTER.h,'dial');
 G.mesh([[-1,-.925,-.70,-.34,0,.34,.70,.925,1].map(t=>[t*.235,.071+.018*(1-t*t),-.047]),[-1,-.925,-.70,-.34,0,.34,.70,.925,1].map(t=>[t*.232,.073+.022*(1-t*t),.003]),[-1,-.925,-.70,-.34,0,.34,.70,.925,1].map(t=>[t*.223,.069+.019*(1-t*t),.031])],trim.dark);
 for(const a of [-1,1])G.mesh([[[a*.226,-.063,-.012],[a*.227,.075,-.014]],[[a*.223,-.069,.023],[a*.223,.069,.032]]],trim.dark);
 G.done(gong,'recessed analogue binnacle');
 // Steering column belongs to the passenger cell; stalks are not on the spinning part.
 const center=v(AX,AY,AZ),tilt=-.335;C.rod([AX,.738,-.574],[AX,.812,-.376],.038,.040,trim.black,'vinyl',16);
 C.box([AX,.813,-.408],[.105,.082,.135],trim.dark,'vinyl',.016,qq(tilt));
 for(const a of [-1,1]){C.rod([AX+a*.046,.827,-.408],[AX+a*.134,.852,-.416],.009,.008,trim.black);C.rod([AX+a*.134,.852,-.416],[AX+a*.193,.861,-.426],.014,.012,trim.vent,'vinyl',11);for(let j=0;j<3;j++)C.rod([AX+a*(.165+j*.008),.858,-.424],[AX+a*(.168+j*.008),.859,-.424],.013,.013,trim.satin,'metal',10);}
 const hub=new T.Group();hub.position.copy(center);hub.rotation.x=tilt;columnMount.add(hub);hub.name='tilted column shaft';const ring=new T.Group();hub.add(ring);ring.name='steering rim / physical rack';
 const R=new Batch(mts); // elliptical leather rim with thicker handgrips around 9 and 3
 const rimRows=[];for(let j=0;j<=96;j++){const a=tau*j/96,ca=Math.cos(a),sa=Math.sin(a),hand=Math.abs(ca)**5,front=.003+.004*hand,r=.168+.002*sa,section=[];
  for(let k=0;k<=11;k++){const b=tau*k/11,dr=(.0129+.0040*hand)*Math.cos(b),z=(.017+.0032*hand)*Math.sin(b);section.push([(r+dr)*ca,(r+dr)*sa,front+z]);}rimRows.push(section);}
 R.mesh(rimRows,trim.leather); // asymmetric branching four-spoke pad, not a featureless torus
 for(const a of [-1,1]){R.prism([[a*.042,.031],[a*.104,.027],[a*.148,.052],[a*.158,.042],[a*.139,.012],[a*.079,-.019],[a*.056,-.025]],.016,-.016,'vinyl',trim.dark);
 R.prism([[a*.050,-.021],[a*.108,-.113],[a*.104,-.132],[a*.080,-.132],[a*.019,-.051]],.012,-.015,'vinyl',trim.dark);
 R.prism([[a*.089,.014],[a*.139,.040],[a*.141,.036],[a*.101,.012]],.019,.017,'metal',0x69716b);}
 R.prism([[-.073,.022],[-.058,.041],[-.011,.045],[.051,.042],[.073,.025],[.069,-.010],[.045,-.040],[.010,-.055],[-.040,-.051],[-.067,-.023]],.030,-.014,'vinyl',0x363f40);
 R.panel([0,-.002,.0353],.072,.027,'badge');
 for(const base of [-.68,.67,2.50,3.8])for(let j=0;j<5;j++){const a=base+j*.043,rad=.155;R.rod([rad*Math.cos(a),rad*Math.sin(a),.014],[rad*Math.cos(a+.024),rad*Math.sin(a+.024),.014],.0011,.0011,0x768079,'silk',4);}
 R.done(ring,'stitched moving wheel, centre pad, split spokes');
 // True two-needle assembly: the geometry is attached to the dials, not drawn in screen coordinates.
 const needles=[];for(const col of [318,699]){const n=new T.Group();n.name=col===318?'tachometer needle':'road speed needle';n.position.set((col/1024-.5)*CLUSTER.w,(.5-157/352)*CLUSTER.h,.0032);gong.add(n);
  const nb=new Batch(mts);const len=.045;nb.mesh([[[-.0017,-.006,.002],[.0017,-.006,.002]],[[-.0015,.030,.002],[.0015,.030,.002]],[[-.00055,len,.002],[.00055,len,.002]]],0xffffff,'needle');nb.done(n,'fluorescent needle');needles.push(n);
  const hb=new Batch(mts);hb.disk([n.position.x,n.position.y,.008],.0042,.0027,trim.dark,'vinyl',14);hb.done(gong,'lower spindle cap');}
 // The mirror is fastened near the roof header, not to the instrument panel.
 // Its short solid bracket moves with a local patch of the passenger cell.
 const mirror=new T.Group();mirror.name='roof-header rearview mirror';parent.add(mirror);
 const Bmirror=new Batch(mts);
 Bmirror.box([-.027,1.298,-.478],[.044,.031,.034],trim.plastic||trim.vent,'vinyl',.005,qq(-.42));Bmirror.rod([-.027,1.294,-.466],[-.008,1.251,-.410],.008,.012,trim.dark);
 Bmirror.box([-.010,1.246,-.400],[.206,.059,.030],trim.black,'vinyl',.008,qq(.105,-.276));Bmirror.box([-.010,1.246,-.384],[.191,.046,.006],0x83989a,'mirror',.006,qq(.105,-.276));Bmirror.box([.017,1.212,-.395],[.035,.007,.011],trim.dark,'vinyl',.003);
 Bmirror.done(mirror,'header mirror');H.done(mount,'padded dashboard and vents',crossSkin);C.done(columnMount,'column housing and stalks');
 // The mirror and dash use the same ambient strength as the track. Turning on
 // parking/head lights powers period-correct instrument illumination at night.
 const baseNeedle=new T.Color(0xf17945);for(const root of [mount,mirror])root.traverse(o=>{if(!o.isMesh)return;const m=o.material;
  if(m===mts.mirror)o.onBeforeRender=(_r,scene)=>{m.uniforms.day.value=T.MathUtils.clamp((scene.environmentIntensity??.72)/.72,0,1)};
  if(m===mts.dial||m===mts.radio||m===mts.needle)o.onBeforeRender=(_r,scene)=>{const a=T.MathUtils.clamp((scene.environmentIntensity??.72)/.72,0,1),powered=(vehicle.lighting?.state??vehicle.lights?.state)?.tail,
   L=T.MathUtils.lerp(powered?.91:.225,1,Math.sqrt(a));if(m===mts.needle)m.color.copy(baseNeedle).multiplyScalar(L);else m.color.setRGB(L,L*(powered?.94:1),L*(powered?.80:1));};
 });
 const M=new T.Matrix4(),right=v(),back=v(),up=v(),origin=v(),eye=v(),fr=v(),worldUp=v(),rect={eye,forward:fr,up:worldUp};
 const neutralEye=v(...DRIVER_EYE),left=v(),other=v(),seatEye=v(),observerOffset=v(),baseOrient=new T.Quaternion(),tiltEye=new T.Euler(0,0,0,'ZXY');
 const podPoint=v(CLUSTER.x,CLUSTER.y,CLUSTER.z),columnPoint=v(AX,AY,AZ),stackPoint=v(.007,.687,-.477),podWorld=v();
 function fitting(node,p){const a=cowls[0],b=cowls[1],t=cowlBlend(p.x);node.quaternion.slerpQuaternions(a.q,b.q,t);
  node.position.copy(a.at(p,left)).lerp(b.at(p,other),t).sub(other.copy(p).applyQuaternion(node.quaternion));}
 const header=[-.027,1.298,-.478],headerOff=v(...header),headerRefs=[header,[header[0]+.18,header[1],header[2]],[header[0],header[1],header[2]+.16]].map(p=>anchor('chassis',...p));
 function place(root,[a,b,c],offset){right.set(b.x-a.x,b.y-a.y,b.z-a.z);back.set(c.x-a.x,c.y-a.y,c.z-a.z);
  if(right.lengthSq()>1e-7&&back.lengthSq()>1e-7){right.normalize();up.crossVectors(back,right);if(up.lengthSq()>1e-7){up.normalize();back.crossVectors(right,up).normalize();root.quaternion.setFromRotationMatrix(M.makeBasis(right,up,back));}}
  root.position.set(a.x,a.y,a.z).sub(origin.copy(offset).applyQuaternion(root.quaternion));
 }
 let wheelAngle=0,speed=0,rpm=0;
 function update(){
  for(let i=0;i<2;i++){const seat=seatFrames[i],land=cowls[i];seat.update();land.update();seats[i].position.copy(seat.p);seats[i].quaternion.copy(seat.q);crossBones[i].position.copy(land.p);crossBones[i].quaternion.copy(land.q);}
  fitting(stackMount,stackPoint);fitting(podMount,podPoint);fitting(columnMount,columnPoint);place(mirror,headerRefs,headerOff);
  podWorld.copy(podPoint).applyQuaternion(podMount.quaternion).add(podMount.position);
  const seat=seatFrames[0],off=vehicle.driverOffset;observerOffset.set(off?.x||0,off?.y||0,off?.z||0);
  seat.at(neutralEye,seatEye);eye.copy(observerOffset).applyQuaternion(seat.q).add(seatEye);
  // Belted head pitch/roll as displacement over the shoulder/neck lever. No second
  // render-clock spring; head/look input stays superimposed by the camera controls.
  // Small acceleration shifts a belted driver's head without also pointing
  // the gaze up/down in direct proportion. Larger crash excursions still rotate it.
  const neckBlend=.22+.78*T.MathUtils.smoothstep(Math.abs(observerOffset.z),.018,.085);
  tiltEye.set(neckBlend*Math.atan2(observerOffset.z,.80),0,-Math.atan2(observerOffset.x,.85),'ZXY');baseOrient.setFromEuler(tiltEye).premultiply(seat.q);
  fr.copy(roadFwd).applyQuaternion(baseOrient);worldUp.set(0,1,0).applyQuaternion(baseOrient);
  const gear=vehicle.gear??vehicle.sim?.runningGear??{};wheelAngle=-T.MathUtils.clamp(Number.isFinite(gear.steerRack)?gear.steerRack:0,-.65,.65)*STEERING_RATIO;ring.rotation.z=wheelAngle;
  speed=Math.abs(Number.isFinite(gear.speedKmh)?gear.speedKmh:(gear.forwardSpeed||0)*3.6);rpm=Math.max(0,gear.rpm||0);
  needles[0].rotation.z=-rad(-132+264*T.MathUtils.clamp(rpm/8000,0,1));needles[1].rotation.z=-rad(-132+264*T.MathUtils.clamp(speed/220,0,1));
 }
 function dispose(){crossSkin.dispose();const geoms=new Set();for(const root of [mount,mirror]){root.traverse(o=>{if(o.geometry)geoms.add(o.geometry)});root.removeFromParent();}for(const g of geoms)g.dispose();for(const m of Object.values(mts))m.dispose();for(const t of Object.values(maps))t.dispose();}
 return {update,frame:()=>rect,seatMounts:seats,dispose,get steeringWheelRadians(){return ring.rotation.z},state:()=>({driverOffsetM:observerOffset.toArray(),neutralEyeWorldM:seatEye.toArray(),podWorldM:podWorld.toArray(),steeringWheelRads:ring.rotation.z,rackRads:vehicle.gear?.steerRack??0,ratio:STEERING_RATIO,speedKmh:speed,rpm,speedNeedleRads:needles[1].rotation.z,tachNeedleRads:needles[0].rotation.z})};
}
