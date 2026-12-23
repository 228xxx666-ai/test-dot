import * as T from 'three';
/** Painted sky, rim light and contact cues. All artwork is generated locally. */
export function addAtmosphere(scene,renderer,mobile){
  const sunDir=new T.Vector3(-.72,.87,-.47).normalize();
  const sky=new T.Mesh(new T.SphereGeometry(290,48,20),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,uniforms:{sun:{value:sunDir}},
    vertexShader:`varying vec3 dir;void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 dir;uniform vec3 sun;void main(){vec3 n=normalize(dir);float h=max(0.,n.y);
    vec3 col=mix(vec3(.85,.76,.62),vec3(.39,.66,.77),smoothstep(.0,.27,h));
    col=mix(col,vec3(.11,.33,.56),smoothstep(.18,.95,h));
    float d=max(0.,dot(n,sun));col+=vec3(.26,.17,.07)*pow(d,12.)+vec3(.65,.39,.17)*pow(d,400.);
    col=mix(col,vec3(3.2,2.1,1.25),smoothstep(.9991,.9998,d));gl_FragColor=vec4(col,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }`
  }));sky.renderOrder=-10;scene.add(sky);
  scene.fog=new T.FogExp2(0xe4d8c5,.0067);
  const hemi=new T.HemisphereLight(0xfff4df,0xacc4bf,1.72);scene.add(hemi);
  const sun=new T.DirectionalLight(0xffe6c1,2.62);sun.castShadow=true;sun.shadow.mapSize.setScalar(mobile?1024:1536);
  Object.assign(sun.shadow.camera,{left:-22,right:22,top:22,bottom:-22,near:.5,far:115});sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias=-.00043;sun.shadow.normalBias=.044;sun.shadow.radius=2;
  scene.add(sun,sun.target);
  const fill=new T.DirectionalLight(0xc9dff3,.50);fill.position.set(13,20,20);scene.add(fill);
  // Fine, flat high-altitude island clouds, not costly volumetric fog.
  const cv=document.createElement('canvas');cv.width=192;cv.height=62;const c=cv.getContext('2d');
  for(const [x,y,a,b] of [[37,42,37,8],[66,36,32,12],[86,27,27,19],[109,32,27,14],[134,38,34,10],[153,44,31,5]]){
    c.fillStyle='rgba(255,249,230,.65)';c.beginPath();c.ellipse(x,y,a,b,0,0,7);c.fill();
  }
  const tex=new T.CanvasTexture(cv);tex.colorSpace=T.SRGBColorSpace;
  const cm=new T.SpriteMaterial({map:tex,color:0xfff2d8,transparent:true,opacity:.66,depthWrite:false,fog:false});
  const clouds=[];
  for(let i=0;i<12;i++){
    const a=2.4+i*2.39996,r=145+i%3*13;const p=new T.Sprite(cm);
    p.position.set(Math.sin(a)*r,24+(i*17%27),Math.cos(a)*r);p.scale.set(21+i*7%25,6+i%4,1);
    p.renderOrder=-3;scene.add(p);clouds.push([p,p.position.x]);
  }
  const offset=sunDir.clone().multiplyScalar(59);
  return {update(x,z,time){sun.target.position.set(Math.round(x*2)/2,.1,Math.round(z*2)/2);sun.position.copy(sun.target.position).add(offset);
    for(let i=0;i<clouds.length;i++)clouds[i][0].position.x=clouds[i][1]+Math.sin(time*.023+i)*3.1;}};
}
function shadowTexture(){
  const c=document.createElement('canvas');c.width=c.height=64;const f=c.getContext('2d'),g=f.createRadialGradient(32,32,1,32,32,32);
  g.addColorStop(0,'rgba(40,40,52,.72)');g.addColorStop(.55,'rgba(49,44,59,.39)');g.addColorStop(1,'rgba(45,40,60,0)');f.fillStyle=g;f.fillRect(0,0,64,64);return new T.CanvasTexture(c);
}
export function createContacts(scene){
  const material=new T.MeshBasicMaterial({map:shadowTexture(),transparent:true,depthWrite:false,opacity:.43,polygonOffset:true,polygonOffsetFactor:-1}),quad=new T.PlaneGeometry(1,1);
  function disc(){const p=new T.Mesh(quad,material);p.rotation.x=-Math.PI/2;p.renderOrder=1;scene.add(p);return p;}
  const a=disc(),b=disc();
  return {update(s,height=()=>0){a.position.set(s.x,height(s.x,s.z)+.018,s.z);a.scale.set(s.riding?1.30:1.04,s.riding?2.45:1.37,1);a.rotation.z=s.yaw;b.visible=!s.riding;b.position.set(s.bikeX,height(s.bikeX,s.bikeZ)+.018,s.bikeZ);b.scale.set(1.05,2.45,1);b.rotation.z=s.bikeYaw;}};
}
function envelopeTexture(){
  const cv=document.createElement('canvas');cv.width=192;cv.height=128;
  const c=cv.getContext('2d');c.fillStyle='#ffefd0';c.fillRect(0,0,192,128);
  c.save();c.beginPath();c.rect(4,4,184,120);c.clip();for(let x=-128;x<320;x+=24){c.fillStyle=(x+128)%48===0?'#ec5a40':'#167472';c.beginPath();c.moveTo(x,0);c.lineTo(x+10,0);c.lineTo(x+76,128);c.lineTo(x+66,128);c.fill();}c.restore();
  c.fillStyle='#fff3d4';c.fillRect(9,9,174,110);c.strokeStyle='#d3b88f';c.lineWidth=2;c.strokeRect(10,10,172,108);
  c.fillStyle='#4b7774';c.fillRect(128,18,40,33);c.fillStyle='#ffda65';c.beginPath();c.arc(152,29,6,0,7);c.fill();
  c.fillStyle='#e2f0db';c.beginPath();c.moveTo(132,46);c.lineTo(144,26);c.lineTo(144,46);c.fill();
  c.fillStyle='#bc8f72';for(let i=0;i<3;i++)c.fillRect(92,71+i*10,66-i*7,2);
  c.fillStyle='#bb4f36';c.font='bold 17px sans-serif';c.fillText('PORT',21,37);c.fillText('VENTO',21,55);
  const t=new T.CanvasTexture(cv);t.colorSpace=T.SRGBColorSpace;return t;
}
export function createBeacon(scene,height=()=>0){
  const group=new T.Group();scene.add(group);
  const gold=new T.MeshBasicMaterial({color:0xffbe41,transparent:true,opacity:.85,depthWrite:false,side:T.DoubleSide});
  const ring=new T.Mesh(new T.RingGeometry(1.80,1.94,48),gold);ring.rotation.x=-Math.PI/2;ring.position.y=.17;group.add(ring);
  const ripple=new T.Mesh(new T.RingGeometry(1.52,1.56,48),gold.clone());ripple.rotation.x=ring.rotation.x;ripple.position.y=.16;group.add(ripple);
  const medal=new T.Group();group.add(medal);
  const stamp=new T.Mesh(new T.BoxGeometry(1.19,.77,.085),[
    new T.MeshStandardMaterial({color:0xdb9451}),new T.MeshStandardMaterial({color:0xdb9451}),
    new T.MeshStandardMaterial({color:0xf9bb65}),new T.MeshStandardMaterial({color:0xf9bb65}),
    new T.MeshStandardMaterial({map:envelopeTexture(),emissive:0x372515,emissiveIntensity:.3}),
    new T.MeshStandardMaterial({map:envelopeTexture()})]);
  medal.add(stamp);stamp.rotation.z=-.12;medal.position.y=2.25;
  const gems=new T.InstancedMesh(new T.OctahedronGeometry(.075,0),new T.MeshBasicMaterial({color:0xffce6e}),8);gems.frustumCulled=false;group.add(gems);
  const o=new T.Object3D();
  return {set(t){group.visible=!!t;if(t)group.position.set(t.x,height(t.x,t.z),t.z);},update(time,yaw){
    medal.position.y=2.0+Math.sin(time*2.05)*.16;medal.rotation.y=yaw+Math.sin(time*1.3)*.28;
    const wave=time*.63%1;ripple.scale.setScalar(.68+wave*.57);ripple.material.opacity=(1-wave)*.66;
    for(let i=0;i<8;i++){const a=i*.785+time*.4;o.position.set(Math.cos(a)*1.48,.26+((time*.48+i/8)%1)*1.22,Math.sin(a)*1.48);o.scale.setScalar(.42+.5*Math.sin(i+time)**2);o.rotation.set(a-1,a,0);o.updateMatrix();gems.setMatrixAt(i,o.matrix);}gems.instanceMatrix.needsUpdate=true;
  }};
}
export function createEffects(scene){
  const n=42,geo=new T.BufferGeometry(),pos=new Float32Array(n*3),color=new Float32Array(n*3),v=new Float32Array(n*3),life=new Float32Array(n);let cursor=0;
  pos.fill(-1200);const colors=['#ffc367','#f1765e','#f7edd1','#80bfb3','#e6a976'].map(x=>new T.Color(x));
  for(let i=0;i<n;i++)colors[i%colors.length].toArray(color,i*3);
  geo.setAttribute('position',new T.BufferAttribute(pos,3).setUsage(T.DynamicDrawUsage));geo.setAttribute('color',new T.BufferAttribute(color,3));
  const points=new T.Points(geo,new T.PointsMaterial({vertexColors:true,size:.11,transparent:true,opacity:.92,depthWrite:false}));points.frustumCulled=false;scene.add(points);
  return {burst(x,z){for(let j=0;j<28;j++){const i=cursor++%n,d=j*2.3999;pos.set([x,.72+(j%8)*.16,z],i*3);v.set([Math.sin(d)*(1+j%4),2+(j%7)*.4,Math.cos(d)*(1+j%4)],i*3);life[i]=.6+(j%8)/10;}},update(dt){
    for(let i=0;i<n;i++){if(life[i]<=0)continue;const k=i*3;life[i]-=dt;pos[k]+=v[k]*dt;pos[k+1]+=v[k+1]*dt;pos[k+2]+=v[k+2]*dt;v[k+1]-=5.1*dt;if(life[i]<=0)pos[k+1]=-1200;}geo.attributes.position.needsUpdate=true;
  }};
}
