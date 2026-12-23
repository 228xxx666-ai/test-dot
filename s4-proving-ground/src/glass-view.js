/*
 * S4 / optical glazing and fragments. The physics owns which pane breaks, where,
 * its material and severity. This module has NO crash timer or damage threshold.
 * All UVs are attached to a live, deformable structural aperture in world space.
 */
import * as T from 'three';
const keys=['front','rear','FL','FR','RL','RR'];
const aspect={front:2.22,rear:2.25,FL:1.33,FR:1.33,RL:1.47,RR:1.47};
const clamps=(x,a,b)=>Math.max(a,Math.min(b,x));
const GRID_U=7,GRID_V=5,MAX_SHARDS=100,TAU=Math.PI*2;
function rng(seed){let x=(Math.imul(seed|0,0x21f0aaad)^0xa5bc6ef3)>>>0;return ()=>{x=(x+0x6d2b79f5)>>>0;let k=Math.imul(x^x>>>15,1|x);k=k+Math.imul(k^k>>>7,k|61)^k;return ((k^k>>>14)>>>0)/4294967296}}
function clipLine(x0,y0,x1,y1){ // Liang–Barsky at the rubber seal, not a floating decal
 const inset=.003,dx=x1-x0,dy=y1-y0;let lo=0,hi=1;
 for(const [p,q] of [[-dx,x0-inset],[dx,1-inset-x0],[-dy,y0-inset],[dy,1-inset-y0]]){
   if(Math.abs(p)<1e-10){if(q<0)return null;continue}const t=q/p;
   if(p<0)lo=Math.max(lo,t);else hi=Math.min(hi,t);if(hi<=lo)return null;
 }return [x0+dx*lo,y0+dy*lo,x0+dx*hi,y0+dy*hi]
}
/* Each initial radial path is preserved when a laminate impact grows. Tangential
   branches and interrupted ring links appear outside its original compact star.
   Lengths use pane-space metres up to a common scale, not square-window UVs. */
export function fracturePattern(key,pane){
 if(!pane||pane.stage<1||pane.open||pane.stage>=3)return [];
 const seg=[],ar=aspect[key]||1.5,st=pane.stage,isL=pane.material==='laminated'||key==='front';
 const pen=(a,b,w,opacity,level=1)=>{if(level>st||seg.length>=1050)return;const m=clipLine(a[0],a[1],b[0],b[1]);if(m&&Math.abs(m[0]-m[2])+Math.abs(m[1]-m[3])>.0008)seg.push([...m,w,opacity]);};
 for(const [number,hit] of (pane.hits||[]).slice(0,5).entries()){
   const ox=clamps(hit.u,.002,.998),oy=clamps(hit.v,.002,.998);
   const r=rng(hit.seed??hit.serial??447),pw=clamps(Number(hit.power)||.46,.01,1);
   const n=(isL?7:5)+Math.floor(r()*3+pw*1.6),start=(Number(hit.angle)||0)+.33*r();
   const sp=[];const ratio=number===0?1:.73+.19*r();
   for(let j=0;j<n;j++){
    const th=start+(j+(r()-.5)*.49)*TAU/n;
    const length=(.31+.35*r()+pw*.33)*ratio*(isL?1:.86);
    const vis=.32+.27*r();let a=th;const path=[[ox,oy]],levels=[1];
    let last=path[0];for(let z=1;z<=10;z++){
     // Local path meanders, branches, and only the long later wavefront crosses the pane.
     a+= (r()-.5)*.24+ .11*Math.sin(th-a);
     const d=(.065+z*.007)*length*(.85+.30*r());
     const next=[last[0]+Math.cos(a)*d/ar,last[1]+Math.sin(a)*d];path.push(next);
     const tier=z/10<=vis ? 1:2;levels.push(tier);
     pen(last,next,Math.max(.41,1.02-z*.051)*(.82+r()*.21),.89-z*.026,tier);
     if((z===2||z===4||z===6||z===8)&&r()<.78){
      let branch=next,ba=a+(r()<.5?-1:1)*(.35+r()*.57);
      const L=d*(.36+r()*.54);for(let t=0;t<3;t++){ba+=(r()-.5)*.33;
       const branchEnd=[branch[0]+Math.cos(ba)*L*(1-t*.1)/ar,branch[1]+Math.sin(ba)*L*(1-t*.1)];
       pen(branch,branchEnd,.50-t*.065,.56-t*.09,tier);branch=branchEnd}
     }last=next;
    }sp.push({path,levels});
   }
   for(let j=0;j<n;j++){
    const a=sp[j].path,b=sp[(j+1)%n].path;
    for(const k of [1,2,4,6,8]){const chance=k<3?.65:k===4?.72:.38;if(r()>chance)continue;
     const l=clamps(k+(r()<.40?1:0),1,9),u=a[k],v=b[l],f=.24+.50*r();
     const m=[(1-f)*u[0]+f*v[0],(1-f)*u[1]+f*v[1]];
     m[0]=ox+(m[0]-ox)*(.91+.15*r());m[1]=oy+(m[1]-oy)*(.90+.16*r());
     const lev=k<=2?1:2;pen(u,m,.40,.48,lev);pen(m,v,.40,.48,lev);
    }
   }
   // Tiny bright irregular chip at the origin, not a giant opaque impact disc.
   if(isL){let p;const shape=[];for(let i=0;i<6;i++){const a=start+i*TAU/6,
      d=(.005+r()*.010)*(.75+pw*.45);shape.push([ox+d*Math.cos(a)/ar,oy+d*Math.sin(a)]);}
      for(let i=0;i<shape.length;i++){p=shape[(i+1)%shape.length];pen(shape[i],p,.84,.83)}}
   if(!isL&&st>=2&&number===0){
    // Tempered glass releases fine polygonal cells in a *local* wave at the hit.
    // Neighbour bisectors form genuine connected cells; unlike laminate, this
    // short-lived granular layer vanishes completely when the pane opens.
    const S=[];for(let y=-1;y<=6;y++)for(let x=-1;x<=9;x++){
     const sx=(x+.16+.68*r())/8,sy=(y+.13+.73*r())/5;
     S.push([sx*ar,sy]);}
    const range=.50+.32*pw;
    for(let i=0;i<S.length;i++)for(let j=i+1;j<S.length;j++){
     const A=S[i],B=S[j],dx=B[0]-A[0],dy=B[1]-A[1],len=Math.hypot(dx,dy);if(len<.013||len>.48)continue;
     const x=.5*(A[0]+B[0]),y=.5*(A[1]+B[1]);if(Math.hypot(x-ox*ar,y-oy)>range+.10)continue;
     const tx=-dy/len,ty=dx/len;let lo=-.35,hi=.35;
     for(let q=0;q<S.length;q++){if(q===i||q===j)continue;const ex=S[q][0]-A[0],ey=S[q][1]-A[1],den=2*(tx*ex+ty*ey);
      const lim=S[q][0]*S[q][0]+S[q][1]*S[q][1]-A[0]*A[0]-A[1]*A[1]-2*(x*ex+y*ey);
      if(Math.abs(den)<1e-8){if(lim<0){hi=lo;break}}else if(den>0)hi=Math.min(hi,lim/den);else lo=Math.max(lo,lim/den);
      if(hi<=lo)break;
     }if(hi-lo<.005)continue;
     pen([(x+tx*lo)/ar,y+ty*lo],[(x+tx*hi)/ar,y+ty*hi],.45,.54,2);
    }
   }
 }
 return seg
}
const winVS=`
 varying vec3 vNorm,vWorld; varying vec2 uv0;
 void main(){uv0=uv;vec4 p=modelMatrix*vec4(position,1.);vWorld=p.xyz;
   vNorm=mat3(modelMatrix)*normal;gl_Position=projectionMatrix*viewMatrix*p;}
`;
const winFS=`
 uniform float heater; varying vec3 vNorm,vWorld;varying vec2 uv0;
 void main(){vec3 N=normalize(vNorm),V=normalize(cameraPosition-vWorld);
  float face=dot(V,N),f=pow(1.-abs(face),3.1);
  vec3 R=reflect(-V,N);float sky=smoothstep(-.12,.62,R.y);
  vec3 col=mix(vec3(.073,.128,.145),vec3(.39,.54,.60),sky);
  float horizon=1.-smoothstep(.030,.18,abs(R.y-.09));col+=vec3(.12,.115,.096)*horizon;
  float opacity=mix(.16,.57,f)*(face<0.?.46:1.);
  // Enamel heater conductors belong only to the rear sheet. No wires remain in
  // an empty frame. Derivative AA keeps thin wires subtle on distant glass.
  if(heater>.5){float k=(uv0.y-.115)*9.3,d=abs(fract(k+.5)-.5);
   float aa=clamp(fwidth(k),.01,.36),line=(1.-smoothstep(.013,.013+aa,d))*.013/(.013+.36*aa);
   line*=step(.11,uv0.y)*step(uv0.y,.82)*step(.039,uv0.x)*step(uv0.x,.961);
   col=mix(col,vec3(.26,.151,.093),line*.67);opacity+=.21*line;}
  gl_FragColor=vec4(col,opacity);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
 }`;
const lineVS=`
 uniform vec2 res;attribute vec3 other;attribute vec4 mark;varying vec3 signal;
 void main(){vec4 a=projectionMatrix*modelViewMatrix*vec4(position,1.);
  vec4 b=projectionMatrix*modelViewMatrix*vec4(other,1.);
  vec2 du=(b.xy/max(.025,b.w)-a.xy/max(.025,a.w))*res*.5;
  float d=length(du);vec2 nor=vec2(-du.y,du.x)/max(.001,d);
  float halfwidth=clamp(.45*mark.z+.0011*res.y*projectionMatrix[1][1]*mark.z/max(.10,abs(a.w)),.40,2.4);
  // mark.x is signed side at this vertex; y compensates for reversed endpoint.
  a.xy+=nor*(2.*halfwidth/res)*a.w*mark.x*mark.y;
  a.z-=.000012*a.w;gl_Position=a;signal=vec3(mark.x,mark.w,smoothstep(.15,1.9,d));}`;
const lineFS=`
 varying vec3 signal;void main(){float across=signal.x;
  vec3 c=mix(vec3(.022,.056,.065),vec3(.78,.91,.94),smoothstep(-.54,.18,across));
  float a=(1.-smoothstep(.68,1.,abs(across)))*signal.y*signal.z;
  gl_FragColor=vec4(c,a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
 }`;
function gridGeo(key){
 const g=new T.BufferGeometry(),pos=new Float32Array(GRID_U*GRID_V*3),uv=[],idx=[];
 const reverse=key==='front'||key==='FR'||key==='RR';
 for(let j=0;j<GRID_V;j++)for(let i=0;i<GRID_U;i++){uv.push(i/(GRID_U-1),j/(GRID_V-1));
  if(j===GRID_V-1||i===GRID_U-1)continue;const a=j*GRID_U+i,b=a+1,c=b+GRID_U,d=a+GRID_U;
  if(reverse)idx.push(a,d,b,b,d,c);else idx.push(a,b,d,b,c,d);
 }g.setAttribute('position',new T.BufferAttribute(pos,3).setUsage(T.DynamicDrawUsage));
 g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();return g
}
function uvRef(u,v){const x=clamps(u,0,1)*(GRID_U-1),y=clamps(v,0,1)*(GRID_V-1),i=Math.min(GRID_U-2,x|0),j=Math.min(GRID_V-2,y|0),n=(j*GRID_U+i)*3;u=x-i;v=y-j;return [n,(1-u)*(1-v),u*(1-v),(1-u)*v,u*v]}
function mapped(a,q,out){const n=q[0],d=GRID_U*3,w=q[1],x=q[2],y=q[3],z=q[4];out.set(a[n]*w+a[n+3]*x+a[n+d]*y+a[n+d+3]*z,a[n+1]*w+a[n+4]*x+a[n+d+1]*y+a[n+d+4]*z,a[n+2]*w+a[n+5]*x+a[n+d+2]*y+a[n+d+5]*z);return out}
function ribbons(lines){
 const g=new T.BufferGeometry(),n=lines.length,a=new T.BufferAttribute(new Float32Array(n*12),3).setUsage(T.DynamicDrawUsage),b=new T.BufferAttribute(new Float32Array(n*12),3).setUsage(T.DynamicDrawUsage);
 const m=new Float32Array(n*16),ix=[],end=[];
 for(let i=0;i<n;i++){const l=lines[i],q=i*4;end.push([uvRef(l[0],l[1]),uvRef(l[2],l[3])]);
  m.set([-1,1,l[4],l[5],1,1,l[4],l[5],-1,-1,l[4],l[5],1,-1,l[4],l[5]],i*16);
  ix.push(q,q+2,q+1,q+1,q+2,q+3);}
 g.setAttribute('position',a);g.setAttribute('other',b);g.setAttribute('mark',new T.BufferAttribute(m,4));g.setIndex(ix);
 return {g,a,b,end}
}
const ico=[[0,1,2],[0,2,3],[0,3,1],[1,3,2]];
function fragmentGeometry(){
 const g=new T.BufferGeometry(),pos=new T.BufferAttribute(new Float32Array(MAX_SHARDS*36),3).setUsage(T.DynamicDrawUsage),col=new T.BufferAttribute(new Float32Array(MAX_SHARDS*36),3).setUsage(T.DynamicDrawUsage);
 g.setAttribute('position',pos);g.setAttribute('color',col);g.setDrawRange(0,0);return {g,pos,col};
}
export function createGlassView(group,vehicle,sample){
 const root=new T.Group();root.name='Six physical glazing apertures / optics';group.add(root);
 const panes={},size=new T.Vector2(),lm=new T.ShaderMaterial({vertexShader:lineVS,fragmentShader:lineFS,uniforms:{res:{value:new T.Vector2(800,600)}},side:T.DoubleSide,transparent:true,depthWrite:false,forceSinglePass:true});
 const vec=new T.Vector3(),v0=new T.Vector3(),v1=new T.Vector3(),v2=new T.Vector3(),v3=new T.Vector3();
 for(const key of keys){
  const g=gridGeo(key),mat=new T.ShaderMaterial({vertexShader:winVS,fragmentShader:winFS,uniforms:{heater:{value:key==='rear'?1:0}},transparent:true,side:T.DoubleSide,forceSinglePass:true,depthWrite:false});
  const sheet=new T.Mesh(g,mat);sheet.name='Optical pane '+key;sheet.renderOrder=2;sheet.frustumCulled=false;root.add(sheet);
  const mark=new T.Mesh(new T.BufferGeometry(),lm);mark.name='Local fracture / '+key;mark.frustumCulled=false;mark.renderOrder=4;mark.visible=false;
  mark.onBeforeRender=(renderer)=>{renderer.getDrawingBufferSize(size);lm.uniforms.res.value.copy(size)};
  root.add(mark);panes[key]={sheet,mark,surface:g.attributes.position,edges:null,revision:-1,stage:0,open:false,hits:0,serial:0,shattered:false};
 }
 const frag=fragmentGeometry(),fm=new T.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:.91,side:T.DoubleSide,forceSinglePass:true,depthWrite:false});
 const pieces=new T.Mesh(frag.g,fm);pieces.name='Tempered granules and laminate edge chips';pieces.renderOrder=3;pieces.frustumCulled=false;pieces.visible=false;root.add(pieces);
 let serial=0,lastEpoch=-1,clock=-1,shown=true,disposed=false,active=[],emitted=0;
 function scatter(ev,phys){
  // Laminated windshields hold onto their PVB. Its actual physically detached
  // sheet moves with its carrier; only little edge chips become ballistic here.
  const key=ev.pane,p=panes[key];if(!p||!phys)return;
  const r=rng((ev.seed??ev.serial)^0x3c979daa),power=clamps(Number(ev.power)||.50,.01,1),isL=key==='front',
   count=(isL?7:ev.type==='eject'&&p.shattered?5:Math.round((key==='rear'?32:25)+13*power)),nodes=vehicle.sim?.nodes||[],hostNodes=vehicle.sim?.parts?.[phys.hostName]?.nodes||[];
  const pose=vehicle.pose?.(),base=pose?.velocity||{x:0,y:0,z:0};
  if(ev.type==='shatter')p.shattered=true;
  const u0=clamps(ev.u??.5,0,1),v=clamps(ev.v??.5,0,1);
  for(let i=0;i<count;i++){
   // Small blunt, irregular grains. Sample over the real opening; denser first burst at the local source.
   const breadth=isL?.11:i<count*.48?.27:.89;
   const su=clamps(u0+(r()-.5)*2*breadth/aspect[key],.016,.984),sv=clamps(v+(r()-.5)*2*breadth,.02,.98);
   sample(key,su,sv,v0);sample(key,clamps(su+.015,0,1),sv,v1);sample(key,su,clamps(sv+.015,0,1),v2);
   v1.sub(v0).normalize();v2.sub(v0).normalize();v3.crossVectors(v1,v2).normalize();
   if(key==='front'||key==='FR'||key==='RR')v3.negate();
   let vx=base.x||0,vy=base.y||0,vz=base.z||0,best=Infinity;
   for(const id of hostNodes){const q=typeof id==='number'?nodes[id]:id;if(!q)continue;
    const d=(q.x-v0.x)**2+(q.y-v0.y)**2+(q.z-v0.z)**2;if(d<best){best=d;vx=q.vx||0;vy=q.vy||0;vz=q.vz||0;}}
   const side=r()<.17?-1:1,normal=side*(.14+power*.78+r()*.87),lat=(r()-.5)*(1.2+power*1.25),down=(r()-.55)*1.32;
   const sz=isL?.006+r()*.009:.008+r()**1.65*.021,shade=.45+r()*.45,theta=r()*TAU;
   const s={x:v0.x,y:v0.y,z:v0.z,vx:vx+normal*v3.x+lat*v1.x+down*v2.x,vy:vy+normal*v3.y+lat*v1.y+down*v2.y+.12,
    vz:vz+normal*v3.z+lat*v1.z+down*v2.z,angle:theta,spin:(r()-.5)*20,tilt:r()*TAU,tiltV:(r()-.5)*16,
    size:sz,wide:.65+r()*.95,thick:.11+r()*.42,shade,age:0,life:1.24+r()*.80,ground:0};
   if(active.length>=MAX_SHARDS)active.shift();active.push(s);emitted++;
  }
 }
 function advance(dt){
  const world=vehicle.world;
  let alive=0;for(let k=0;k<active.length;k++){
   const h=active[k];h.age+=dt;if(h.age>h.life)continue;
   let t=dt;while(t>1e-8){const d=Math.min(t,.025);t-=d;h.vy-=9.81*d;
    h.x+=h.vx*d;h.y+=h.vy*d;h.z+=h.vz*d;
    const floor=(world?.height?.(h.x,h.z)??0)+h.size*.38;
    if(h.y<floor){h.y=floor;if(h.vy<-.45){h.vy*=-.23;h.vx*=.66;h.vz*=.66;h.spin*=.56;h.tiltV*=.56;}else{h.vy=0;h.vx*=.82;h.vz*=.82;h.spin*=.65;h.tiltV*=.65;}}
    if(world?.contact){const c=world.contact(h.x,h.y,h.z,h.size*.48);if(c&&c.depth<.3){const vn=h.vx*c.nx+h.vy*c.ny+h.vz*c.nz;h.x+=c.nx*c.depth;h.y+=c.ny*c.depth;h.z+=c.nz*c.depth;
      if(vn<0){h.vx-=1.17*vn*c.nx;h.vy-=1.17*vn*c.ny;h.vz-=1.17*vn*c.nz;}}}
    h.angle+=h.spin*d;h.tilt+=h.tiltV*d;
   }
   active[alive++]=h;
  }active.length=alive;pieces.visible=alive>0;
  let f=0;const xyz=frag.pos.array,col=frag.col.array;
  for(const s of active){const fade=clamps((s.life-s.age)*4,0,1),d=s.size*Math.min(1,fade+.015),cy=Math.cos(s.angle),sy=Math.sin(s.angle),cr=Math.cos(s.tilt),sr=Math.sin(s.tilt);
   const x0=-d*s.wide,x1=d*s.wide,k=d*s.thick;
   for(let q=0;q<4;q++){const face=ico[q],brightness=clamps(s.shade*(.66+.22*Math.sin(s.angle+q*1.8))+(q===0?.34:0),.21,1);
    for(const l of face){const xx=l===0?x0:l===1?x1:l===2?.27*x0:.09*x1,yy=l===0?.14*d:l===1?0:l===2?d:-.49*d,zz=l===3?k:-.19*k;
     const ry=yy*cr-zz*sr,rz=yy*sr+zz*cr;xyz[f]=s.x+xx*cy+rz*sy;col[f++]=brightness*.75;
     xyz[f]=s.y+ry;col[f++]=brightness*.90;xyz[f]=s.z-xx*sy+rz*cy;col[f++]=brightness;}
   }
  }if(alive){frag.pos.needsUpdate=frag.col.needsUpdate=true;}frag.g.setDrawRange(0,alive*12);
 }
 function update(dt=0){
  if(disposed)return;const glass=vehicle.glass,now=Number.isFinite(vehicle.clock)?vehicle.clock:(clock<0?0:clock)+dt;
  const rewind=now+1e-8<clock||(glass&&((glass.serial??0)<serial||(lastEpoch>=0&&glass.epoch!=null&&glass.epoch!==lastEpoch)));
  lastEpoch=glass?.epoch??lastEpoch;
  if(rewind){active=[];emitted=serial=0;for(const p of Object.values(panes)){p.revision=-1;p.shattered=false;}}
  const elapsed=rewind||clock<0?0:Math.max(0,now-clock);clock=now;
  for(const key of keys){const p=panes[key],state=glass?.panes?.[key],stage=state?.stage||0,open=!!state?.open||stage>=3,
    revision=state?.revision??stage,looseSheet=key==='front'&&open&&!!state?.host?.detached;
   // The front laminate can come out as one physical sheet. Its original
   // aperture is empty but its optics continue to follow its real moving nodes.
   const showSheet=!open||looseSheet;
   // Bead-seated laminated glass remains attached to its *own* deformed
   // receiver. No separate rigid world-space card, overlay or HUD is involved.
   if(showSheet&&shown){const ar=p.surface.array;let m=0;
    for(let j=0;j<GRID_V;j++)for(let i=0;i<GRID_U;i++){sample(key,i/(GRID_U-1),j/(GRID_V-1),vec);
       ar[m++]=vec.x;ar[m++]=vec.y;ar[m++]=vec.z;}
    p.surface.needsUpdate=true;p.sheet.geometry.computeVertexNormals();
   }
   if(revision!==p.revision||stage!==p.stage||open!==p.open){const lines=fracturePattern(key,looseSheet?{...state,open:false,stage:2}:state);
    p.edges=null;p.mark.geometry.dispose();if(lines.length){
     p.edges=ribbons(lines);p.mark.geometry=p.edges.g;
    }else p.mark.geometry=new T.BufferGeometry();
    p.revision=revision;p.stage=stage;p.open=open;p.hits=state?.hits?.length||0;
   }
   p.sheet.visible=showSheet;p.mark.visible=!!p.edges&&showSheet;
   if(p.mark.visible&&shown){const {a,b,end}=p.edges,ar=p.surface.array,aa=a.array,bb=b.array;
    for(let j=0;j<end.length;j++){let i=j*12;mapped(ar,end[j][0],v0);mapped(ar,end[j][1],v1);
     for(let e=0;e<4;e++){const l=e<2?v0:v1,r=e<2?v1:v0;aa[i]=l.x;bb[i++]=r.x;aa[i]=l.y;bb[i++]=r.y;aa[i]=l.z;bb[i++]=r.z;}}
    a.needsUpdate=b.needsUpdate=true;
   }
  }
  if(elapsed>1){active=[];}else if(active.length)advance(elapsed);
  if(glass){for(const ev of glass.events||[]){if(ev.serial<=serial)continue;
    if(shown&&elapsed<=.24&&(ev.type==='shatter'||ev.type==='eject'))scatter(ev,glass.panes[ev.pane]);}
    serial=glass.serial??serial;
  }
  if(!active.length){frag.g.setDrawRange(0,0);pieces.visible=false;}
  else if(glass&&active.length*12!==frag.g.drawRange.count)advance(0);
 }
 function setVisible(v){shown=!!v;root.visible=shown;if(!shown){active=[];pieces.visible=false;serial=vehicle.glass?.serial??serial;}}
 function stats(){return {panes:Object.fromEntries(keys.map(k=>[k,{stage:panes[k].stage,open:panes[k].open,segments:panes[k].edges?.end.length||0,hits:panes[k].hits,sheetVisible:panes[k].sheet.visible}])),
    activeShards:active.length,emittedShards:emitted};}
 function dispose(){if(disposed)return;disposed=true;for(const p of Object.values(panes)){p.sheet.geometry.dispose();p.sheet.material.dispose();p.mark.geometry.dispose();}
  lm.dispose();frag.g.dispose();fm.dispose();group.remove(root);active=[];}
 return {update,setVisible,stats,dispose}
}
