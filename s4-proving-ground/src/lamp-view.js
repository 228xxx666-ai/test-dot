/* PALISADE / wired optics. Actual emissive apertures and two photometric spot
   sources; no headlamp texture painted onto the ground. All emitter positions
   are points embedded in the interpolated live mass cage of the corresponding
   assembly. The electrical controller is independent of this visualisation. */
import * as T from 'three';
const keys=['FL','FR','RL','RR'],sides=['L','R'],clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export const opticalKey=(k,c)=>c==='reverse'&&k==='RR'?'reverse':c+'_'+k;
const color={markerF:0xffe6b9,beam:0xffe3af,high:0xffe9c2,indicator:0xff780d,markerR:0xf32818,stop:0xff2112,reverse:0xfff0ce,aux:0xffe3aa,plate:0xffdea8};
export function addLampMaterials(mats){const mk=hex=>new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.31,metalness:.09,emissive:hex,emissiveIntensity:0});
 for(const k of keys){const front=k[0]==='F';for(const c of (front?['marker','beam','high','indicator','aux']:['marker','stop','reverse','indicator'])){const key=opticalKey(k,c),col=c==='marker'?color[front?'markerF':'markerR']:color[c];if(!mats[key])mats[key]=mk(col);else{mats[key].emissive.setHex(col);mats[key].emissiveIntensity=0;}}}
 mats.plateBulb=mk(color.plate);mats.brake.emissive.setHex(color.stop);mats.brake.emissiveIntensity=0;return mats;
}
function texture(high){const W=96,H=96,A=new Uint8Array(W*H*4);for(let y=0;y<H;y++)for(let x=0;x<W;x++){
 const u=(x+.5)/W*2-1,v=(y+.5)/H*2-1;let p;
 if(high){const core=Math.exp(-1.35*(u*u+v*v)),halo=Math.exp(-3.55*u*u-2.45*v*v);p=core*.56+.44*halo;}
 else{ // Beam cut-off and modest nearside kick. Light spreads below the horizon, not into the sky.
  const cutoff=.20+.105*clamp(u*3,0,1),shade=1-.985*T.MathUtils.smoothstep(v,cutoff-.085,cutoff+.085);
  const wide=Math.exp(-.78*u*u-2.1*(v+.07)**2),core=Math.exp(-4.4*(u-.045)**2-7.9*(v-.05)**2);p=(.55*wide+.45*core)*shade;}
 const i=(y*W+x)*4,Ai=Math.round(255*clamp(p,0,1));A[i]=A[i+1]=A[i+2]=Ai;A[i+3]=255;}
 const map=new T.DataTexture(A,W,H,T.RGBAFormat);map.magFilter=map.minFilter=T.LinearFilter;map.generateMipmaps=false;map.needsUpdate=true;map.name=high?'main-beam distribution':'dipped-beam distribution';return map;}
// Soft glare is limited to the visible side of the glass, grows with the actual
// source intensity and is depth-tested. One draw call, not a row of fake lights.
function glows(group,items){const G=new T.BufferGeometry(),N=items.length,pa=new Float32Array(3*N),na=new Float32Array(3*N),co=new Float32Array(3*N),va=new Float32Array(2*N);
 for(let i=0;i<N;i++){const c=new T.Color(items[i].color);co.set([c.r,c.g,c.b],3*i);va[2*i]=items[i].diam;}
 const at=(name,a,k)=>{const t=new T.BufferAttribute(a,k);if(name!=='shade')t.setUsage(T.DynamicDrawUsage);G.setAttribute(name,t);return t;};const ap=at('position',pa,3),no=at('facing',na,3),dc=at('shade',co,3),av=at('weights',va,2);
 const M=new T.ShaderMaterial({transparent:true,depthTest:true,depthWrite:false,blending:T.AdditiveBlending,uniforms:{height:{value:700}},vertexShader:`uniform float height;attribute vec3 facing,shade;attribute vec2 weights;varying vec3 c;varying float a;
 void main(){vec4 mv=modelViewMatrix*vec4(position,1.);vec3 w=(modelMatrix*vec4(position,1.)).xyz;float d=dot(normalize(cameraPosition-w),normalize(mat3(modelMatrix)*facing));a=weights.y*smoothstep(-.30,.72,d);c=shade;gl_Position=projectionMatrix*mv;gl_PointSize=clamp(height*.5*projectionMatrix[1][1]*weights.x/max(.075,-mv.z),2.,56.);}`,
 fragmentShader:`varying vec3 c;varying float a;void main(){float r=length(gl_PointCoord-.5)*2.;if(r>=1.||a<.002)discard;float glow=(1.-smoothstep(.0,1.,r));gl_FragColor=vec4(c,a*glow*glow*.42);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`});const obj=new T.Points(G,M),dim=new T.Vector2();obj.frustumCulled=false;obj.name='energized bulb glare';obj.renderOrder=2;obj.onBeforeRender=r=>{M.uniforms.height.value=r.getDrawingBufferSize(dim).y;};group.add(obj);
 function update(){let any=false;for(let i=0;i<N;i++){const a=items[i],p=a.pos,d=a.dir,e=a.mat.emissiveIntensity;pa[i*3]=p.x+.009*d.x;pa[i*3+1]=p.y+.009*d.y;pa[i*3+2]=p.z+.009*d.z;na[i*3]=d.x;na[i*3+1]=d.y;na[i*3+2]=d.z;va[2*i+1]=clamp(e*.43,0,1.2);if(e>.01)any=true;}obj.visible=any;ap.needsUpdate=no.needsUpdate=av.needsUpdate=true;}
 return {update,dispose(){G.dispose();M.dispose();}};
}
// Integration also works with a headless, partially constructed vehicle for
// geometry unit tests. That fallback never reinterprets accelerator as brake.
function fallback(v){const brake=(v.controls?.brake||0)>.035,reverse=(v.gear?.gear||1)<0;return {mode:'off',brake,reverse,centerStop:brake,plate:false,on:{FL:{},FR:{},RL:{stop:brake,reverse},RR:{stop:brake,reverse}}};}
export function createLampView(solid,vehicle,anchor,mats){
 const group=new T.Group();group.name='live wired vehicle lamps';solid.add(group);const maps=[texture(false),texture(true)],spots={},frames={},items=[],snapshot={},ray=new T.Vector3(),worldUp=new T.Vector3(0,1,0);
 const gl=(code,c,host,x,y,z,diam,col,dir)=>{items.push({pos:anchor(host,x,y,z),dir,mat:mats[opticalKey(code,c)],diam,color:col});};
 for(const k of keys){const front=k[0]==='F',side=k[1]==='L'?-1:1,host='lamp'+k,sign=front?-1:1,x=side*(front?.60:.575),y=front?.636:.709,z=front?-2.181:2.156;
  const midway=anchor(host,x,y,z),behind=anchor(host,x,y,z-.115*sign),higher=anchor(host,x,y+.095,z),dir=new T.Vector3(0,0,sign),up=new T.Vector3(0,1,0),right=new T.Vector3(1,0,0);frames[k]={midway,behind,higher,dir,up,right};
  if(front){const l=new T.SpotLight(0xffe3b4,0,56,.48,.42,2),t=new T.Object3D();l.name='road illumination '+k;l.target=t;l.castShadow=false;l.map=maps[0];l.shadow.camera.near=.08;l.shadow.camera.far=125;l.shadow.focus=1;group.add(l,t);spots[k]=l;
   gl(k,'beam',host,side*.6,.635,-2.185,.29,color.beam,dir);gl(k,'high',host,side*.435,.635,-2.184,.26,color.high,dir);gl(k,'indicator',host,side*.754,.635,-2.174,.21,color.indicator,dir);
   gl(k,'marker',host,side*.665,.592,-2.180,.105,color.markerF,dir);gl(k,'aux','frontBumper',side*.642,.351,-2.245,.14,color.aux,dir);
  }else{gl(k,'marker',host,side*.573,.657,2.152,.18,color.markerR,dir);gl(k,'stop',host,side*.584,.752,2.161,.25,color.stop,dir);gl(k,'indicator',host,side*.746,.756,2.141,.21,color.indicator,dir);gl(k,'reverse',host,side*.419,.755,2.178,.17,color.reverse,dir);}
 }
 const dir3=new T.Vector3(0,0,1);items.push({pos:anchor('chassis',0,.937,1.281),dir:dir3,mat:mats.brake,diam:.24,color:color.stop});
 const glare=glows(group,items);let shown=true;
 function setVisible(v){shown=!!v;group.visible=shown;}
 function update(){const state=vehicle.lighting?.state??vehicle.lights?.state??fallback(vehicle),parts=vehicle.sim?.parts||{};let liveFront=false;
  for(const k of keys){const f=frames[k],{midway:a,behind:b,higher:c,dir,up,right}=f;
   dir.set(a.x-b.x,a.y-b.y,a.z-b.z);if(dir.lengthSq()<1e-8)dir.set(0,0,k[0]==='F'?-1:1);dir.normalize();
   up.set(c.x-a.x,c.y-a.y,c.z-a.z).addScaledVector(dir,-((c.x-a.x)*dir.x+(c.y-a.y)*dir.y+(c.z-a.z)*dir.z));if(up.lengthSq()<1e-8)up.copy(worldUp);up.normalize();right.crossVectors(dir,up).normalize();if(k[0]==='R')right.negate();
   const front=k[0]==='F',elect=state.on?.[k]||{},ok=state.working?.[k]!==false&&!parts['lamp'+k]?.detached;
   const set=(c,on,power)=>mats[opticalKey(k,c)].emissiveIntensity=ok&&on?power:0;
   set('marker',elect.marker,front?.66:.43);set('indicator',elect.indicator,2.05);
   if(front){const l=spots[k],hi=ok&&!!elect.high,low=ok&&!!elect.beam,active=hi||low;
    set('beam',low,2.35);set('high',hi,3.55);set('aux',low&&!parts.frontBumper?.detached,.66);
    // Real inverse-square point source with an aperture map; beam direction
    // uses this very lamp's current four-point frame, not global vehicle yaw.
    l.map=maps[hi?1:0];l.intensity=active?(hi?12800:4200):0;l.distance=hi?104:54;l.angle=hi?.273:.475;l.penumbra=hi?.42:.40;
    ray.copy(dir).addScaledVector(up,hi?-.010:-.054).addScaledVector(right,(k==='FL'?-1:1)*(hi?.012:.035)).normalize();
    l.position.set(a.x,a.y,a.z).addScaledVector(dir,.038);l.target.position.copy(l.position).addScaledVector(ray,14);liveFront=liveFront||active;
   }else{set('stop',elect.stop,2.23);set('reverse',elect.reverse,1.84);}
  }
  mats.brake.emissiveIntensity=(state.centerStop??state.brake)?2.16:0;mats.plateBulb.emissiveIntensity=state.plate&&!parts.trunk?.detached? .80:0;
  // The number of active shader lights remains constant during indicator pulses and
  // after losing one headlamp. Daytime running/off has no projector shader overhead.
  for(const side of ['FL','FR'])spots[side].visible=liveFront;
  dir3.copy(frames.RL.dir).add(frames.RR.dir);if(dir3.lengthSq()<.01)dir3.set(0,0,1);else dir3.normalize();glare.update();
 }
 function stats(){const on={},energy={},beams={},projectors={};for(const k of keys){const front=k[0]==='F';on[k]={};energy[k]={};for(const c of front?['marker','beam','high','indicator','aux']:['marker','stop','reverse','indicator']){const power=shown?mats[opticalKey(k,c)].emissiveIntensity:0;energy[k][c]=power;on[k][c]=power>0;}
   if(front){const l=spots[k],cd=shown&&l.visible?l.intensity:0;beams[k]=cd;const d=ray.subVectors(l.target.position,l.position).normalize();projectors[k]={candela:cd,distance:l.distance,angle:l.angle,decay:l.decay,position:l.position.toArray(),direction:d.toArray()};}}
  return {visible:shown,on,energy,beams,projectors,centerStop:shown&&mats.brake.emissiveIntensity>0,plate:shown&&mats.plateBulb.emissiveIntensity>0};
 }
 function dispose(){glare.dispose();for(const k of sides){spots['F'+k].map=null;spots['F'+k].dispose();}for(const map of maps)map.dispose();group.removeFromParent();}
 return {update,setVisible,stats,dispose};
}
