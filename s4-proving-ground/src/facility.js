import * as T from 'three';
const TAU=Math.PI*2;
function rng(seed){return()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);}
function canvasTex(W,H,paint){
 const c=document.createElement('canvas');c.width=W;c.height=H;paint(c.getContext('2d'),W,H);const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t;
}
function asphalt(){
 const r=rng(911),s=128;
 const t=canvasTex(s,s,(c)=>{let im=c.createImageData(s,s);
  for(let i=0;i<im.data.length;i+=4){let n=99+r()*14+(r()>.985?15:0);im.data[i]=n*.90;im.data[i+1]=n*.93;im.data[i+2]=n*.95;im.data[i+3]=255;}c.putImageData(im,0,0);
 });t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(50,50);return t;
}
/** Purpose-built outdoor proving ground. Geometry shares the vehicle's collision map. */
export function createFacility(scene,world,renderer,coarse){
 const rand=rng(84352),root=new T.Group();scene.add(root);
 const asphaltMap=asphalt();
 const roadMat=new T.MeshStandardMaterial({map:asphaltMap,color:0xbbc5c6,roughness:.99,metalness:.015});
 const ground=new T.Mesh(new T.PlaneGeometry(460,460),roadMat);ground.rotation.x=-Math.PI/2;ground.position.y=-.012;ground.receiveShadow=true;root.add(ground);
 const patch=new T.PlaneGeometry(20,86,26,315);patch.rotateX(-Math.PI/2);patch.translate(30,.002,-5);
 const pa=patch.attributes.position,uv=patch.attributes.uv;
 for(let i=0;i<pa.count;i++){const x=pa.getX(i),z=pa.getZ(i);pa.setY(i,world.height(x,z)+.002);uv.setXY(i,x/460+.5,.5-z/460);}
 patch.computeVertexNormals();const skin=new T.Mesh(patch,roadMat);skin.receiveShadow=true;root.add(skin);
 // Batch every static panel, mullion and painted line by solid type.
 const buckets=new Map(),ob=new T.Object3D(),col=new T.Color();
 const geos={box:new T.BoxGeometry(1,1,1),cyl:new T.CylinderGeometry(.5,.5,1,12),cone:new T.ConeGeometry(.5,1,12),sphere:new T.IcosahedronGeometry(.5,1)};
 const solids=new T.MeshStandardMaterial({color:0xffffff,roughness:.79,metalness:.07});
 function put(k,x,y,z,w,h,d,c,ry=0,rx=0,rz=0,shadow=true){
   const key=k+(shadow?'s':'n');if(!buckets.has(key))buckets.set(key,{k,shadow,all:[]});
   buckets.get(key).all.push([x,y,z,w,h,d,c,ry,rx,rz]);
 }
 const box=(x,y,z,w,h,d,c,ry=0,shadow=true)=>put('box',x,y,z,w,h,d,c,ry,0,0,shadow);
 const cyl=(x,y,z,w,h,c,shadow=true)=>put('cyl',x,y,z,w,h,w,c,0,0,0,shadow);
 function mark(x,z,w,d,c=0xdfdfc9,yaw=0){box(x,world.height(x,z)+.016,z,w,.012,d,c,yaw,false);}
 const letters=[];
 function panel(text,x,y,z,w,h,yaw=0,bg='#21343e',fg='#f9efd8',small='',ground=false){
  const t=canvasTex(768,Math.round(768*h/w), (c,W,H)=>{
    c.fillStyle=bg;c.fillRect(0,0,W,H);const fs=Math.min(H*(small?.49:.69),W/(Math.max(1,text.length)*.64));
    c.fillStyle=fg;c.font='900 '+fs+'px Arial, sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText(text,W*.5,H*(small?.38:.5),W*.9);
    if(small){c.font='bold '+(H*.15)+'px Arial, sans-serif';c.fillText(small,W*.5,H*.77,W*.9);}
  });
  const mat=new T.MeshStandardMaterial({map:t,roughness:.91,side:T.DoubleSide});
  const m=new T.Mesh(new T.PlaneGeometry(w,h),mat);m.position.set(x,y,z);m.rotation.y=yaw;if(ground)m.rotation.x=-Math.PI/2;m.receiveShadow=true;root.add(m);letters.push(m);
 }
 const white=0xe6e1ca,orange=0xe4753f,char=0x323d40,rail=0x9eaeae,con=0xb3ada0;
 // Apron paint. All standing barriers seen by a player are also present in world.contact().
 for(const [x,w] of [[0,12.7],[30,11.3],[-34,14.4]]){
  for(const s of [-1,1])for(let z=-112;z<91;z+=3.8)mark(x+s*w/2,z,.105,3.8,white);
  for(let z=86;z>56;z-=5.4)mark(x,z,.13,2.1,white);
 }
 for(let z=47;z>0;z-=5){
   mark(-6.02,z,.64,.105,white);mark(6.02,z,.64,.105,white);
 }
 for(const zz of [43,27,11]){
   mark(0,zz,12.6,.18,0xd7d8c6);
   for(const sx of [-1,1]){box(sx*7.7,.50,zz,.07,1,.07,char);
     panel(String(Math.round(zz+3))+' M',sx*7.7,1.05,zz,1.40,.53,0,'#e4e5d8','#334049');}
 }
 for(const [x,val,label] of [[0,'01','БАРЬЕР'],[30,'02','ПОДВЕСКА'],[-34,'03','СЛАЛОМ']]){
  panel(val,x-2.5,.034,62,3.6,2.7,0,'#556168','#e3dfc7','',true);
  panel(label,x+2.2,.034,62,5.1,1.3,0,'#556168','#dedbc4','',true);
  mark(x,58.4,11.3,.28,orange);
 }
 // Uneven slab bands follow the *same* height field as the tire contacts.
 const sb=[],gcol=[];
 function paintHatch(x1,x2,z1,z2,c){
  const C=new T.Color(c);
  for(let i=0;i<16;i++){const a=x1+(x2-x1)*i/16,b=x1+(x2-x1)*(i+1)/16;
    for(const [x,z] of [[a,z1],[a,z2],[b,z2],[a,z1],[b,z2],[b,z1]]){sb.push(x,world.height(x,z)+.016,z);gcol.push(C.r,C.g,C.b);}}
 }
 for(let z=34;z>2;z-=3.65)paintHatch(23.7,36.3,z,z-.24,0xc7a886);
 for(let z=-8;z> -46;z-=3)paintHatch(24.8,35.2,z,z-.16,0xd3c5a6);
 const sg=new T.BufferGeometry();sg.setAttribute('position',new T.Float32BufferAttribute(sb,3));sg.setAttribute('color',new T.Float32BufferAttribute(gcol,3));sg.computeVertexNormals();const stripe=new T.Mesh(sg,new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.95}));stripe.receiveShadow=true;root.add(stripe);
 // Physical barriers and buildings.
 for(const b of world.boxes){
  const {x,y,z,w,h,d,type}=b;box(x,y,z,w,h,d,type==='sensor'?0x39464a:type==='control'?0xb3b4a9:type==='shed'?0xb3bab6:con);
  if(type==='impact'||type==='offset'){
   box(x,h+.035,z,w+.04,.07,d+.04,0xcfcbbd);
   for(const side of [-1,1]){
    const f=z+side*(d/2+.014);
    box(x,h*.38,f,w-.08,h*.49,.04,0xe9a33e);
    for(let i=0;i<Math.floor(w/.95);i++)put('box',x-w/2+.61+i*.93,h*.38,f+side*.027,.38,.72,.035,char,0,0,-.50,false);
    for(const lane of [-1,1])for(let j=0;j<3;j++)cyl(x+lane*(w/2-.23),.24+j*.45,f,.065,.09,rail,false);
   }
   for(const u of [-.35,0,.35])box(x+u*w,y,z,w*.012,h+.06,d+.07,0x69716e);
   if(type==='impact')panel('01',x,h*.78,z+d/2+.047,1.23,.42,0,'#343c40','#f6eacb');
  }else if(type==='shed'||type==='control'){
   const face=x>0?x-w/2:x+w/2,s=x>0?-1:1;
   box(x,h+.17,z,w+.95,.34,d+1.1,0x657376);
   box(face+s*.09,h*.74,z,.18,.19,d,orange);
   const count=type==='control'?5:10;
   for(let j=0;j<count;j++){
    const zz=z+(j-(count-1)/2)*(d/count);
    box(face+s*.065,h*.52,zz,.13,h*.45,d/count*.83,type==='control'?0x54818a:0x758588);
    box(face+s*.15,h*.55,zz,.12,.099,d/count*.84,0x42545b);
    if(type==='shed')for(let k=0;k<6;k++)box(face+s*.14,h*.28+k*.46,zz,.10,.045,d/count*.81,0xa0aaa6,0,false);
    box(face+s*.2,h*.50,zz-d/count*.49,.18,h,.24,0x839593);
   }
   if(type==='control')panel('S4  /  CONTROL',face+s*.16,h*.855,z,14,1.45,s*Math.PI/2,'#304957','#f5e1b5','DYNAMICS LABORATORY');
   else panel('PALISADE',face+s*.25,h*.88,z,21,1.65,s*Math.PI/2,'#41535b','#e6e2d3','VEHICLE DEVELOPMENT');
   for(let k=0;k<4;k++)box(x+(k%2?3:-3),h+.65,z+(k-1.5)*5.5,2,.95,2.6,0x83908f);
  }else if(type==='perimeter'){
   if(w>d)for(let k=x-w/2+3;k<x+w/2;k+=8)box(k,y,z,.095,h+.022,d+.033,0x68706e,0,false);
   else for(let k=z-d/2+3;k<z+d/2;k+=8)box(x,y,k,w+.03,h+.022,.096,0x68706e,0,false);
  }
 }
 const p=world.pole;cyl(p.x,p.h/2,p.z,2*p.r,p.h,char);for(let i=0;i<3;i++)cyl(p.x,.45+i*.89,p.z,.86,.27,orange);
 // Numbered gate, cameras, glass observation tower, raceway gantries, distant trees.
 for(const x of [-10.2,10.2]){
  box(x,2.8,-8.7,.3,5.6,.3,rail);box(x,.62,-8.7,.42,1.24,.42,orange);box(x,5.55,-8.65,.73,.32,.5,char);
 }
 box(0,5.78,-8.7,20.72,.35,.27,0x718387);
 panel('PALISADE  /  DYNAMICS',0,5.86,-8.50,13.2,1.18,0,'#263944','#faf1cb','F A C I L I T Y    0 1');
 for(const [x,z,num,sub] of [[39,37,'02','ХОД ПОДВЕСКИ'],[-44,26,'03','СВОБОДНЫЙ ЗАЕЗД'],[9,41,'01','ФРОНТАЛЬНЫЙ УДАР']]){
   box(x,1.05,z,.20,2.1,.19,rail);box(x,2.64,z,3.6,2,.17,char);
   panel(num,x,2.64,z+.094,3.44,1.85,0,'#263b43','#ffc58d',sub);
 }
 // Asphalt slalom discs and flexible cones; cones yield visually at negligible mass.
 const cones=[];
 for(let i=0;i<12;i++){
  const cx=-34+(i%2?-1:1)*3.1,cz=36-i*11;mark(cx,cz,1.4,1.4,0xb4a27c,Math.PI/4);
  cones.push({x:cx,z:cz,baseX:cx,baseZ:cz,vx:0,vz:0,tip:0,twist:0});
 }
 const coneGeo=new T.ConeGeometry(.24,.75,12,4),cg=coneGeo.attributes.position,colors=[];
 for(let i=0;i<cg.count;i++){let c=new T.Color((cg.getY(i)>.03&&cg.getY(i)<.23)?0xffede0:0xea6e32);colors.push(c.r,c.g,c.b);}
 coneGeo.setAttribute('color',new T.Float32BufferAttribute(colors,3));const coneMesh=new T.InstancedMesh(coneGeo,new T.MeshStandardMaterial({vertexColors:true,roughness:.88}),cones.length);coneMesh.castShadow=true;coneMesh.receiveShadow=true;coneMesh.frustumCulled=false;root.add(coneMesh);
 const footMesh=new T.InstancedMesh(geos.box,new T.MeshStandardMaterial({color:0x354144}),cones.length);footMesh.castShadow=true;footMesh.frustumCulled=false;root.add(footMesh);
 for(let i=0;i<15;i++){const side=i%2?1:-1,x=side*(91+rand()*9),z=-113+i*14.3;
   cyl(x,5.5,z,.18,11,0x889b9c);box(x,11.1,z,-side*0+2.65,.14,.14,0x819295);
   for(const j of [-1,1])box(x+j*.94,10.95,z,1.12,.23,.55,0xd9d3ba);}
 // A clean silhouette on the horizon, not another city to distract from the vehicle.
 const mountains=[];
 for(let j=0;j<2;j++){const pos=[],colors=[],rr=180+j*48;
  for(let i=0;i<90;i++){const a=TAU*i/90,b=TAU*(i+1)/90;
   const ridge=t=>9+j*10+5*Math.sin(t*7.0+.7*j)+3.9*Math.sin(t*13.0+j)+2.1*Math.cos(t*22.0+j);
   const C=new T.Color(j?0x879497:(i%4?0x9ba193:0x999d91));
   for(const v of [[a,-1],[a,ridge(a)],[b,ridge(b)],[a,-1],[b,ridge(b)],[b,-1]]){pos.push(Math.sin(v[0])*rr,v[1],Math.cos(v[0])*rr);colors.push(C.r,C.g,C.b);}}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('color',new T.Float32BufferAttribute(colors,3));const m=new T.Mesh(g,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}));root.add(m);mountains.push(m);
 }
 for(let k=0;k<85;k++){const a=rand()*TAU,r=140+rand()*23,x=r*Math.sin(a),z=r*Math.cos(a)-8;
   if(x>65&&x<95)continue;const h=2+rand()*3;cyl(x,h*.26,z,.22,h*.52,0x81785f,false);
   put('sphere',x,h*.75,z,h*.93,h*.61,h*.8,k%2?0x777e58:0x7d895e,rand()*TAU,0,0,false);}
 for(const a of buckets.values()){
  const m=new T.InstancedMesh(geos[a.k],solids,a.all.length);let i=0;
  for(const [x,y,z,w,h,d,c,ry,rx,rz] of a.all){ob.position.set(x,y,z);ob.rotation.set(rx,ry,rz,'YXZ');ob.scale.set(w,h,d);ob.updateMatrix();m.setMatrixAt(i,ob.matrix);m.setColorAt(i++,col.setHex(c));}
  m.castShadow=a.shadow;m.receiveShadow=true;m.computeBoundingSphere();root.add(m);
 }
 // Sky-generated specular environment for glass, paint and chrome.
 const env=canvasTex(512,256,(c,W,H)=>{const a=c.createLinearGradient(0,0,0,H);a.addColorStop(0,'#629dc0');a.addColorStop(.38,'#b4d2e0');a.addColorStop(.49,'#f8e9c5');a.addColorStop(.53,'#797c70');a.addColorStop(.80,'#515961');a.addColorStop(1,'#515457');c.fillStyle=a;c.fillRect(0,0,W,H);c.fillStyle='#fff5d5';c.fillRect(116,51,14,10);c.fillStyle='#dae5e5';c.fillRect(265,107,82,11);c.fillStyle='#586065';c.fillRect(270,119,74,7);});
 env.mapping=T.EquirectangularReflectionMapping;
 const pm=new T.PMREMGenerator(renderer),rt=pm.fromEquirectangular(env);scene.environment=rt.texture;scene.environmentIntensity=.72;env.dispose();pm.dispose();
 const sunDir=new T.Vector3(-.69,.84,.54).normalize();
 const sky=new T.Mesh(new T.SphereGeometry(310,44,18),new T.ShaderMaterial({side:T.BackSide,depthWrite:false,uniforms:{sun:{value:sunDir}},
  vertexShader:`varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`varying vec3 d;uniform vec3 sun;void main(){vec3 n=normalize(d);float h=max(0.,n.y);vec3 c=mix(vec3(.84,.80,.71),vec3(.39,.65,.76),smoothstep(.0,.32,h));c=mix(c,vec3(.115,.32,.52),smoothstep(.15,.96,h));float f=max(0.,dot(n,sun));c+=vec3(.23,.17,.1)*pow(f,20.)+vec3(1.,.75,.4)*pow(f,1200.);gl_FragColor=vec4(c,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  }`}));
 sky.renderOrder=-5;scene.add(sky);scene.fog=new T.FogExp2(0xd2d8d1,.0038);
 const sun=new T.DirectionalLight(0xffe8c1,2.65);sun.castShadow=true;sun.shadow.mapSize.setScalar(coarse?1024:1536);Object.assign(sun.shadow.camera,{left:-19,right:19,top:19,bottom:-19,near:1,far:106});sun.shadow.camera.updateProjectionMatrix();sun.shadow.normalBias=.021;sun.shadow.bias=-.00022;scene.add(sun,sun.target);
 scene.add(new T.HemisphereLight(0xcfe8ff,0xd3c3a9,1.51));const fill=new T.DirectionalLight(0xbfd9ef,.43);fill.position.set(9,8,-17);scene.add(fill);
 const offset=sunDir.clone().multiplyScalar(52);
 const sh=canvasTex(64,64,c=>{const g=c.createRadialGradient(32,32,1,32,32,31.5);g.addColorStop(0,'rgba(24,30,31,.85)');g.addColorStop(.53,'rgba(21,27,28,.69)');g.addColorStop(1,'rgba(19,27,29,0)');c.fillStyle=g;c.fillRect(0,0,64,64);});
 const contactShade=new T.Mesh(new T.PlaneGeometry(2.25,4.95),new T.MeshBasicMaterial({map:sh,transparent:true,opacity:.46,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1}));contactShade.rotation.x=-Math.PI/2;root.add(contactShade);
 function update(dt,pose){
  const {x,y,z,forward,velocity}=pose;
  sun.target.position.set(Math.round(x*4)/4,.2,Math.round(z*4)/4);sun.position.copy(sun.target.position).add(offset);
  contactShade.position.set(x,world.height(x,z)+.027,z);contactShade.rotation.z=Math.atan2(-forward.x,-forward.z);contactShade.material.opacity=.45/(1+Math.max(0,y-world.height(x,z)-.7)*1.5);
  for(let i=0;i<cones.length;i++){
   const k=cones[i],dx=k.x-x,dz=k.z-z,dist=Math.hypot(dx,dz),spd=Math.hypot(velocity.x,velocity.z);
   if(dist<1.38&&spd>1.3){k.vx+=dx/(dist+.1)*spd*dt*5;k.vz+=dz/(dist+.1)*spd*dt*5;k.tip=Math.min(1.46,k.tip+dt*spd*.9);k.twist=Math.atan2(dx,dz);}
   k.x+=k.vx*dt;k.z+=k.vz*dt;const damp=Math.exp(-2.2*dt);k.vx*=damp;k.vz*=damp;
   ob.position.set(k.x+.34*Math.sin(k.tip)*Math.sin(k.twist),.055+.377*Math.cos(k.tip)+.14*Math.sin(k.tip),k.z+.34*Math.sin(k.tip)*Math.cos(k.twist));
   ob.rotation.set(k.tip,k.twist,0,'YXZ');ob.scale.set(1,1,1);ob.updateMatrix();coneMesh.setMatrixAt(i,ob.matrix);
   ob.position.set(k.x,.045+.14*Math.sin(k.tip),k.z);ob.scale.set(.55,.08,.54);ob.updateMatrix();footMesh.setMatrixAt(i,ob.matrix);
  }
  coneMesh.instanceMatrix.needsUpdate=footMesh.instanceMatrix.needsUpdate=true;
 }
 return {update,resetCones(){for(const k of cones){k.x=k.baseX;k.z=k.baseZ;k.vx=k.vz=k.tip=k.twist=0;}}};
}
