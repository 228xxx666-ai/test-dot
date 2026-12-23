import * as THREE from 'three';

/**
 * Port Vetra. All scenery is generated from a fixed seed; no network assets.
 * Streets are aligned on x/z = -52, 0, 52. Forward on the main avenue is -Z.
 */
export function createCity(scene) {
  const town = new THREE.Group();
  town.name = 'Port Vetra / architecture';
  scene.add(town);
  const obstacles = [];
  const stops = [
    {x:6.6,z:11,name:'Почта у арки',phrase:'Письмо пахнет морской солью.'},
    {x:-44.5,z:-25,name:'Лимонный сад',phrase:'Садовник машет соломенной шляпой.'},
    {x:44.5,z:-26,name:'Кино «Прибой»',phrase:'Сегодня на экране — море!'},
    {x:-23,z:73,name:'Рыбный рынок',phrase:'На прилавке серебрится утренний улов.'},
    {x:65,z:73,name:'Старый маяк',phrase:'Смотритель зажигает фонарь.'},
    {x:-23,z:44.5,name:'Кафе «Буксир»',phrase:'На столик принесли лимонад.'}
  ];
  let seed = 804922;
  const rnd = () => ((seed = (Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const pick = arr => arr[Math.floor(rnd()*arr.length)];
  const TAU = Math.PI*2;
  const boxGeo = new THREE.BoxGeometry(1,1,1);
  function gableGeo(){
    const pos=[],tri=(a,b,c)=>pos.push(...a,...b,...c);
    const a=[-.5,0,-.5],b=[.5,0,-.5],c=[.5,0,.5],d=[-.5,0,.5],e=[0,1,-.5],f=[0,1,.5];
    tri(a,e,b);tri(d,c,f);tri(a,d,f);tri(a,f,e);tri(b,e,f);tri(b,f,c);tri(a,b,c);tri(a,c,d);
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.computeVertexNormals();return g;
  }
  function archGeo(){
    // Masonry arch: x in [-1,1], crown y=1, baseline y=0.
    const s=new THREE.Shape();s.moveTo(-1,0);s.absarc(0,0,1,Math.PI,0,true);s.lineTo(.79,0);
    s.absarc(0,0,.79,0,Math.PI,false);s.closePath();
    const g=new THREE.ExtrudeGeometry(s,{depth:1,bevelEnabled:false,curveSegments:9});g.translate(0,0,-.5);return g;
  }
  const geo={
    box:boxGeo,leaf:new THREE.IcosahedronGeometry(.5,0),bush:new THREE.DodecahedronGeometry(.5,0), round:new THREE.CylinderGeometry(.5,.5,1,10),
    oct:new THREE.CylinderGeometry(.5,.5,1,8),pole:new THREE.CylinderGeometry(.5,.5,1,6),
    frust:new THREE.CylinderGeometry(.35,.52,1,8),bowl:new THREE.CylinderGeometry(.5,.33,1,8),
    cone:new THREE.ConeGeometry(.54,1,8),roof:gableGeo(), arch:archGeo()
  };
  const regular=new THREE.MeshStandardMaterial({roughness:.88,metalness:.015});
  const luminous=new THREE.MeshBasicMaterial({toneMapped:true});
  const batch=new Map(), dummy=new THREE.Object3D(),color=new THREE.Color();
  // Small detail is receive-only; big shapes cast. Instances keep phones cheap.
  function inst(k,x,y,z,sx,sy,sz,tint,ry=0,rx=0,rz=0,shadow=1,unlit=false) {
    const key=k+'|'+shadow+'|'+Number(unlit);
    let list=batch.get(key);if(!list)batch.set(key,list={k,shadow,unlit,instances:[]});
    list.instances.push([x,y,z,sx,sy,sz,tint,ry,rx,rz]);
  }
  function box(x,y,z,w,h,d,c,ry=0,cast=0){inst('box',x,y,z,w,h,d,c,ry,0,0,cast)}
  function shaft(x,y,z,w,h,col){inst('pole',x,y,z,w,h,w,col)}
  function bar(a,b,width,col,cast=0){
    // Simplified line-cylinder, only used for harbour ropes and lamp arms.
    const start=new THREE.Vector3(...a),end=new THREE.Vector3(...b),v=end.clone().sub(start),mid=start.add(end).multiplyScalar(.5);
    const q=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),v.clone().normalize()),e=new THREE.Euler().setFromQuaternion(q,'YXZ');
    inst('pole',mid.x,mid.y,mid.z,width,v.length(),width,col,e.y,e.x,e.z,cast);
  }
  function addObstacle(x,z,w,d){if(Math.abs(x)<85&&Math.abs(z)<84)obstacles.push({minX:x-w/2,maxX:x+w/2,minZ:z-d/2,maxZ:z+d/2})}
  const iron='#305051',ink='#24474e',cream='#ffedcd',ivory='#fff3d4',gold='#ecb559',coral='#cb604b';
  const slate='#485b60',grout='#b8a484',sea='#4fa49f';
  const plaster=['#efbc91','#f1cd9b','#ce8b70','#e9ba88','#e2a494','#f3d9ac','#c3c4a0','#e4bc96','#bbd0c0','#f0d7b6'];
  const roofTile=['#ad5d4c','#be6954','#b7614c','#cb795c','#98594d'];
  const greens=['#547e68','#67885d','#6d9676','#74945e','#818f62'];
  const accent=['#356f75','#3e817e','#b85948','#436173','#7c8e60','#c7934b'];

  // One text atlas, one mesh. Signs remain crisp without dozens of textures.
  const canvas=document.createElement('canvas');canvas.width=2048;canvas.height=1024;
  const ctx=canvas.getContext('2d');const cells=new Map();let ci=0;
  const sp=[],uv=[],si=[];
  function label(name,bg='#235e67',fg='#fff0cc',kind='sign'){
    const key=[name,bg,fg,kind].join('/');if(cells.has(key))return cells.get(key);
    if(ci>=64)return 0;
    const i=ci++,cw=512,ch=64,x=(i%4)*cw,y=Math.floor(i/4)*ch;
    ctx.fillStyle=bg;ctx.fillRect(x,y,cw,ch);
    ctx.strokeStyle=fg;ctx.lineWidth=1.5;ctx.globalAlpha=.72;ctx.strokeRect(x+4,y+4,cw-8,ch-8);ctx.globalAlpha=1;
    ctx.fillStyle=fg;ctx.font=(kind==='hero'?'bold 42px Georgia, serif':'bold 37px Arial, sans-serif');ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillText(name,x+cw/2,y+ch*.525,cw-24);
    cells.set(key,i);return i;
  }
  function sign(x,y,z,w,h,yaw,text,bg,fg,kind){
    const i=label(text,bg,fg,kind),n=sp.length/3,dx=Math.cos(yaw)*w/2,dz=-Math.sin(yaw)*w/2;
    sp.push(x-dx,y-h/2,z-dz,x+dx,y-h/2,z+dz,x+dx,y+h/2,z+dz,x-dx,y+h/2,z-dz);
    const u=((i%4)*512+.75)/2048,v=(Math.floor(i/4)*64+.75)/1024,du=(512-1.5)/2048,dv=(64-1.5)/1024;
    uv.push(u,1-v-dv,u+du,1-v-dv,u+du,1-v,u,1-v);si.push(n,n+1,n+2,n,n+2,n+3);
  }

  // Island base, street beds, limestone curbs and zebra crossings.
  box(0,-.56,-8,173,1,181,'#b4b697',0,0);
  box(0,-.076,0,163,.13,160,'#decaaa',0,0);
  const lanes=[-52,0,52], edges=[[-79,-58.1],[-45.9,-6.1],[6.1,45.9],[58.1,79]];
  for(const [xa,xb] of edges)for(const [za,zb] of edges){
    box((xa+xb)/2,.035,(za+zb)/2,xb-xa,.09,zb-za,'#e1cba9');
    // Stone joints run around the perimeter of each block.
    for(let x=xa+2;x<xb-1;x+=3.8){box(x,.085,za+1.23,.035,.01,2.4,'#c7b598');box(x,.085,zb-1.23,.035,.01,2.4,'#c7b598')}
    for(let z=za+2;z<zb-1;z+=3.8){box(xa+1.23,.085,z,2.4,.01,.035,'#c7b598');box(xb-1.23,.085,z,2.4,.01,.035,'#c7b598')}
  }
  for(const a of lanes){
    box(a,-.008,-1,11.8,.045,159,slate);box(0,-.011,a,159,.045,11.8,slate);
    for(let p=-77;p<78;p+=7.3){
      if(lanes.some(l=>Math.abs(p-l)<8.7))continue;
      box(a,.022,p,.13,.012,3.2,'#d7c798');box(p,.022,a,3.2,.012,.13,'#d7c798');
    }
    for(const s of [-1,1])for(const [lo,hi] of edges){
      box(a+s*6,.063,(lo+hi)/2,.29,.12,hi-lo,'#f1dfbd');box((lo+hi)/2,.063,a+s*6,hi-lo,.12,.29,'#f1dfbd');
      box(a+s*5.45,.017,(lo+hi)/2,.09,.009,hi-lo-.6,'#a8b1a3');box((lo+hi)/2,.017,a+s*5.45,hi-lo-.6,.009,.09,'#a8b1a3');
    }
  }
  for(const x of lanes)for(const z of lanes)for(const dir of [-1,1]){
    for(let j=-4;j<=4;j++){box(x+j*1.08,.027,z+dir*7.1,.58,.012,1.9,'#e5e3cd');box(x+dir*7.1,.027,z+j*1.08,1.9,.012,.58,'#e5e3cd')}
    box(x+dir*2.7,.029,z+dir*8.95,4.6,.01,.16,'#e5e3cd');box(x-dir*8.95,.029,z+dir*2.7,.16,.01,4.6,'#e5e3cd');
  }
  function tree(x,z,s=1,style=0){
    const trunk='#927257',green=pick(greens);
    inst('oct',x,.13,z,1.6*s,.18,1.6*s,'#b89575',0,0,0,0);
    shaft(x,1.15*s,z,.26*s,2.3*s,trunk);
    if(style===1){ // Mediterranean cypress: tapered foliage, tiny highlights.
      inst('bush',x,3.2*s,z,1.38*s,4.3*s,1.45*s,'#496e5e',rnd()*3);
      inst('bush',x+.19*s,3.85*s,z+.1*s,1.04*s,3.0*s,1.03*s,green,.5);
    }else{
      inst('bush',x,3.45*s,z,3.6*s,2.9*s,3.35*s,green,rnd()*3,.14,.08);
      inst('leaf',x-.61*s,3.85*s,z+.63*s,2.3*s,2.35*s,2.3*s,pick(['#8aaa70','#96a66c','#8ba675']),.52);
      if(style===2)for(let k=0;k<8;k++){const a=k*2.4;inst('leaf',x+Math.sin(a)*1.25*s,(3.25+Math.cos(a*.5)*.8)*s,z+Math.cos(a)*1.25*s,.23*s,.27*s,.23*s,'#f5c343',0,0,0,0)}
    }
    addObstacle(x,z,.58*s,.58*s);
  }
  function bench(x,z,yaw=0) {
    const c=Math.cos(yaw),s=Math.sin(yaw);
    const at=(a,b)=>[x+a*c+b*s,z-a*s+b*c];
    for(const side of [-.8,.8]){let [px,pz]=at(side,0);box(px,.29,pz,.16,.55,.63,iron,yaw,1)}
    for(let q=0;q<3;q++){let [px,pz]=at(0,q*.18-.18);box(px,.63,pz,2.1,.13,.13,'#b17f53',yaw,1)}
    for(let q=0;q<2;q++){let [px,pz]=at(0,.29);box(px,.95+q*.17,pz,2.1,.13,.11,'#aa7853',yaw,1)}
    addObstacle(x,z,Math.abs(c)>0.5?2.1:.7,Math.abs(c)>0.5?.7:2.1);
  }
  function lamp(x,z,yaw=0){
    const c=Math.cos(yaw),s=Math.sin(yaw);shaft(x,.15,z,.42,.3,iron);shaft(x,2.04,z,.12,3.85,iron);
    const ex=x+.75*s,ez=z+.75*c;
    bar([x,3.82,z],[ex,4.09,ez],.11,iron,1);
    inst('cone',ex,3.99,ez,.76,.34,.76,iron);
    inst('round',ex,3.82,ez,.50,.07,.50,'#ffe9b6',0,0,0,0,true);
  }
  function planter(x,z,yaw){
    box(x,.34,z,2.1,.62,.82,'#c98e69',yaw,1);box(x,.66,z,2.2,.15,.93,'#e6b289',yaw);
    for(let j=0;j<4;j++){const v=(j-1.5)*.46,px=x+v*Math.cos(yaw),pz=z-v*Math.sin(yaw);inst('bush',px,.89,pz,.62,.52,.64,pick(greens),0,0,0,0);inst('leaf',px,.98,pz+.12,.29,.29,.29,pick(['#de7668','#f4be65','#f0aa91']),0,0,0,0)}
  }

  // Each facade is authored in its own local frame (+z faces the street).
  const shops=['БУЛОЧНАЯ','БУМАГА И ЧЕРНИЛА','ОТКРЫТКИ','АПТЕКА','ПАРУСА','МОЛОКО','АТЕЛЬЕ','КНИГИ','МОРОЖЕНОЕ','СЫРНАЯ ЛАВКА','ЛОДОЧНАЯ','ПЛАСТИНКИ','СОЛЬ И ПЕРЕЦ','МОРСКАЯ ПОЧТА'];
  const signsPalette={'БУЛОЧНАЯ':'#934838','БУМАГА И ЧЕРНИЛА':'#315d6c','ОТКРЫТКИ':'#ad6047','АПТЕКА':'#3e786a','ПАРУСА':'#376078','МОЛОКО':'#426d7a','АТЕЛЬЕ':'#695b73','КНИГИ':'#3a6970','МОРОЖЕНОЕ':'#ab655d','СЫРНАЯ ЛАВКА':'#866642','ЛОДОЧНАЯ':'#416672','ПЛАСТИНКИ':'#414a5a','СОЛЬ И ПЕРЕЦ':'#926349','МОРСКАЯ ПОЧТА':'#346367'};
  let buildingIndex=0;
  function house(cx,cz,w,d,h,yaw,name='',kind=0){
    const id=buildingIndex++,c=Math.cos(yaw),s=Math.sin(yaw),flat=kind===2||id%4===0;
    const col=kind===2?'#e7b6a0':pick(plaster),roof=pick(roofTile),shut=pick(accent),sash=pick(['#345562','#426973','#3d5a5f']);
    const loc=(x,z)=>[cx+x*c+z*s,cz-x*s+z*c];
    const b=(x,y,z,ww,hh,dd,tone,shadow=0)=>{const [px,pz]=loc(x,z);box(px,y,pz,ww,hh,dd,tone,yaw,shadow)};
    const elem=(k,x,y,z,ww,hh,dd,tone,angle=0,rx=0,rz=0,shadow=1)=>{const [px,pz]=loc(x,z);inst(k,px,y,pz,ww,hh,dd,tone,yaw+angle,rx,rz,shadow)};
    const txt=(x,y,z,ww,hh,text,bg,fg=ivory,kind='sign')=>{const [px,pz]=loc(x,z);sign(px,y,pz,ww,hh,yaw,text,bg,fg,kind)};
    const front=d/2;
    let ax=Math.abs(c)*w+Math.abs(s)*d,az=Math.abs(s)*w+Math.abs(c)*d;addObstacle(cx,cz,ax+.10,az+.10);
    b(0,h/2+.1,0,w,h,d,col,1);b(0,.36,0,w+.12,.55,d+.14,'#bda78d');
    b(0,3.25,0,w+.25,.20,d+.23,cream);b(0,h-.2,0,w+.24,.24,d+.24,cream);
    b(0,h+.04,0,w+.5,.25,d+.53,flat?'#cfa887':roof,1);
    // End pilasters and storefront with 'shop glass', sill, framed door.
    for(const xx of [-1,1]){b(xx*(w/2-.24),h*.5,front+.075,.36,h-.34,.17,'#e9d1ad');b(xx*(w/2-.24),1.6,front+.13,.53,2.94,.18,'#d1b294')}
    const store= name||shops[id%shops.length],bg=signsPalette[store]||({1:'#286975',2:'#884e57',3:'#365e68'}[kind]||'#385f62');
    const doorX=-(w*.285), winW=Math.min(3.0,w*.32);
    b(doorX,1.38,front+.07,1.53,2.69,.13,cream);b(doorX,1.32,front+.16,1.24,2.51,.13,shut);
    b(doorX,1.68,front+.238,.86,1.29,.035,sash);b(doorX+.39,.99,front+.26,.12,.22,.07,gold);
    b(doorX,.115,front+.38,1.83,.17,.72,'#e4d7bc');
    b(w*.16,1.48,front+.07,winW+.41,2.10,.14,cream);
    b(w*.16,1.51,front+.155,winW,1.84,.12,sash);
    b(w*.16,1.51,front+.234,.12,1.84,.06,'#bac4ae');
    b(w*.16,1.18,front+.24,winW,.14,.06,'#8fa6a0');
    // Alternating cloth and scallops: a real canopy with brackets, not a painted line.
    const awW=w*.83,n=Math.min(11,Math.floor(w*.68)|1);
    for(let j=0;j<n;j++){
      const tone=j%2===0?shut:ivory,xx=(j+.5-n/2)*awW/n;
      elem('box',xx,2.99,front+.77,awW/n+.014,.16,1.56,tone,0,.20,0,j%2?0:1);
      b(xx,2.76,front+1.48,awW/n+.012,.27,.12,tone);
    }
    b(0,3.69,front+.14,w*.84,.78,.20,'#ceb295');
    txt(0,3.70,front+.252,w*.79,.58,store,bg);
    const floors=Math.max(1,Math.round((h-4.25)/2.75)),cols=Math.max(2,Math.min(4,Math.floor(w/2.5)));
    for(let l=0;l<floors;l++)for(let j=0;j<cols;j++){
      const xx=(j+.5-cols/2)*(w-1.6)/cols,y=4.95+l*2.64;
      b(xx,y,front+.075,1.14,1.72,.14,cream);
      b(xx,y+.04,front+.15,.88,1.44,.095,sash);
      b(xx,y+.12,front+.206,.89,.075,.045,'#a9b5a7');
      b(xx,y-.89,front+.17,1.34,.15,.36,ivory);
      for(const q of [-1,1])b(xx+q*.763,y,front+.119,.35,1.51,.14,shut);
      if((id+j+2*l)%5===0){b(xx,y-.70,front+.42,1.48,.35,.55,'#ac7658');for(const off of [-.42,.0,.43])elem('leaf',xx+off,y-.45,front+.47,.53,.42,.48,off===0?'#d58170':'#658568',0,0,0,0)}
    }
    // Side facades are visible from avenue corners; varied shutters, cornice.
    const sideN=Math.min(3,Math.max(2,Math.floor(d/3.3)));
    for(let side of [-1,1])for(let j=0;j<sideN;j++)for(let l=0;l<floors;l++){
      let zz=(j+.5-sideN/2)*(d-1.3)/sideN,y=4.95+l*2.64;
      b(side*(w/2+.05),y,zz,.12,1.56,1.04,'#dec8a4');
      b(side*(w/2+.12),y,zz,.10,1.30,.82,sash);
      if((id+j+l)%2===0)b(side*(w/2+.15),y,zz+.62,.14,1.40,.26,shut);
      b(side*(w/2+.14),y-.83,zz,.34,.12,1.18,cream);
    }
    // Rear windows make free orbit feel like a complete district.
    for(let j=0;j<cols;j++)for(let l=0;l<floors;l++){
      const xx=(j+.5-cols/2)*(w-1.8)/cols,y=4.95+l*2.64;
      b(xx,y,-front-.045,.92,1.40,.12,sash);b(xx,y-.77,-front-.08,1.12,.13,.24,cream);
    }
    if(flat){
      b(0,h+.23,0,w*.93,.24,d*.91,'#b9aa94');
      for(const q of [-1,1]){b(q*(w/2-.08),h+.39,0,.26,.61,d+.12,col,1);b(0,h+.39,q*(d/2-.08),w,.61,.26,col,1)}
      if(id%3===0){b(w*.19,h+1.18,-d*.13,w*.38,1.80,d*.43,'#dec6a7',1);b(w*.19,h+2.11,-d*.13,w*.4,.15,d*.46,roof,1)}
    }else{
      const rt=1.15+.09*Math.min(w,d);
      elem('roof',0,h+.15,0,w+.56,rt,d+.65,roof);
      b(0,h+.15+rt,0,.22,.20,d+.65,'#d18a69',1);
      // Roof tiles are suggested by slender raised seams following the slope.
      const rw=(w+.56)/2, sl=Math.hypot(rw,rt);
      for(let j=1;j<=4;j++){const zz=-d/2+j*d/5;for(const q of [-1,1])elem('box',q*rw*.5,h+.17+rt*.5,zz,sl,.085,.10,'#c77d62',0,0,-q*Math.atan(rt/rw),0)}
    }
    b(-w*.26,h+.93,-d*.21,.80,2.15,.84,'#bd8b71',1);b(-w*.26,h+2.01,-d*.21,1.03,.22,1.04,'#966f5b',1);
    if(kind===2){ // Streamline cinema tower and marquee, visible above nearby roofs.
      b(w*.29,h+.58,front-.65,2.7,2.0,1.6,'#f1ccb4',1);
      for(let j=0;j<3;j++)b(w*.29+(j-1)*.58,h+1.53-Math.abs(j-1)*.33,front-.34,.30,2.4,.50,'#ad6a64',1);
      txt(0,3.69,front+.278,w*.79,.58,'КИНО  •  ПРИБОЙ','#884e57');
    }
  }
  // Several narrow streets terminate at squares rather than repeating the same block.
  for(let ix=0;ix<4;ix++)for(let iz=0;iz<3;iz++){
    const [xa,xb]=edges[ix],[za,zb]=edges[iz],nx=xb-xa>28?2:1,nz=zb-za>28?2:1;
    for(let i=0;i<nx;i++)for(let j=0;j<nz;j++){
      const cx=xa+(i+.5)*(xb-xa)/nx,cz=za+(j+.5)*(zb-za)/nz;
      if(cx< -30&&cx> -45&&cz< -6&&cz> -46)continue; // Garden.
      let yaw;
      if(Math.abs(cx)<18)yaw=cx>0?-Math.PI/2:Math.PI/2;
      else if(ix===0||ix===3)yaw=ix===0?Math.PI/2:-Math.PI/2;
      else if(Math.abs(cz)<21||iz===0)yaw=cz<0?0:Math.PI;
      else if(iz===1&&ix===2)yaw=Math.PI/2;
      else yaw=cz>0?0:Math.PI;
      let idname='',kind=0;
      if(cx>0&&cx<20&&cz>0&&cz<20){idname='МОРСКАЯ ПОЧТА';kind=1}
      if(cx>30&&cz<0&&cz> -20){idname='КИНО  •  ПРИБОЙ';kind=2;yaw=Math.PI/2}
      if(cx< -12&&cx> -26&&cz>30){idname='КАФЕ  •  БУКСИР';kind=3;yaw=0}
      const h=kind===2?9.0:pick([6.85,8.45,8.5,8.65,11.02]);
      house(cx,cz,10.4+rnd()*3,9.5+rnd()*3.35,h,yaw,idname,kind);
      // One narrow side planter outside the shopping arcade.
      if((ix+iz+i+j)%3===0){const s=Math.sin(yaw),c=Math.cos(yaw);planter(cx+3.45*c+6.6*s,cz-3.45*s+6.6*c,yaw)}
    }
  }
  // Arcade spanning the avenue, with room for both lanes and pedestrians.
  function triumph(z0){
    const c='#daa886',trim='#fae1b5',tile='#4d8990',edge='#c48c6a';
    for(const x of [-9.7,9.7]){
      box(x,.35,z0,2.2,.72,2.1,edge,0,1);box(x,3.54,z0,1.58,6.45,1.38,c,0,1);
      box(x,6.29,z0,2.08,.42,1.82,trim,0,1);box(x,8.04,z0,1.76,3.72,1.47,c,0,1);
      box(x,10.0,z0,2.26,.34,1.95,trim,0,1);
      inst('bowl',x,10.42,z0,1.28,.65,1.28,'#b48266');inst('bush',x,10.94,z0,.96,1.1,.96,'#6b8f70');
      for(const q of [-1,1])box(x+q*.53,3.82,z0+.73,.14,4.90,.075,trim);
      addObstacle(x,z0,2.15,1.9);
    }
    inst('arch',0,6.62,z0,9.6,3.07,1.37,c);
    inst('arch',0,6.62,z0+.66,9.6,3.09,.15,trim,0,0,0,0);
    inst('arch',0,6.62,z0-.66,9.6,3.09,.15,trim,0,0,0,0);
    box(0,9.63,z0,19.5,.57,1.70,edge,0,1);box(0,9.98,z0,19.8,.26,1.91,trim,0,1);
    box(0,9.28,z0+.88,9.4,.99,.14,tile);sign(0,9.28,z0+.967,9.1,.86,0,'П О Р Т   В Е Т Р А','#39727a',ivory,'hero');
    box(0,9.28,z0-.88,9.4,.98,.14,tile);sign(0,9.28,z0-.967,9.1,.86,Math.PI,'Д О Б Р О Г О   П У Т И','#39727a',ivory,'hero');
    // Small triangular pennants strung across the street.
    for(let j=0;j<13;j++){const x=-7.65+j*1.275,y=8.05+(x/8)**2*.55;
      if(j<12){const nx=x+1.275;bar([x,y,z0+.8],[nx,8.05+(nx/8)**2*.55,z0+.8],.044,iron)}
      inst('cone',x+.31,y-.24,z0+.82,.56,.63,.12,pick(['#e89b56','#94b3a5','#e38470','#dcc885','#7398a5']),0,0,Math.PI,0);
    }
  }
  triumph(-13);
  function clocktower(x,z){
    box(x,2.8,z,8.0,5.6,7.0,'#caa989',0,1);box(x,5.6,z,8.6,.46,7.6,cream,0,1);
    box(x,11.55,z,4.05,12.0,4.05,'#e5bf98',0,1);
    for(let j=0;j<3;j++)box(x,8.0+j*4.4,z,4.35,.27,4.35,'#f5dab5',0,1);
    for(let a=0;a<4;a++){
      const yaw=a*Math.PI/2,cs=Math.cos(yaw),sn=Math.sin(yaw),px=x+2.055*sn,pz=z+2.055*cs;
      box(px,13.4,pz,2.85,2.94,.18,'#b48067',yaw);
      inst('round',px+sn*.13,13.4,pz+cs*.13,2.65,.18,2.65,'#efdaae',yaw,Math.PI/2,0,0);
      box(px+sn*.29,13.72,pz+cs*.29,.11,.73,.11,ink,yaw);
      const ox=.28*cs,oz=-.28*sn;box(px+sn*.30+ox,13.4,pz+cs*.30+oz,.60,.11,.12,ink,yaw);
      box(px,8.65,pz,1.11,2.46,.18,'#5d6e68',yaw);
    }
    box(x,17.35,z,4.65,.58,4.65,cream,0,1);
    inst('cone',x,19.53,z,5.05,4.15,5.05,'#57837e',Math.PI/8);
    shaft(x,22.07,z,.13,1.4,gold);
  }
  clocktower(0,-86);
  // Public citrus garden with fountain, patterned tiles, trimmed hedge and benches.
  box(-36.0,.13,-26,18.55,.20,35,'#b8bd91');
  for(let z=-40;z<=-12;z+=7){for(const x of [-42.0,-29.3]){tree(x,z,.85+rnd()*.12,2)}}
  box(-36,.244,-25,17.8,.035,3.1,'#e2c7a2');box(-36,.242,-26,3.2,.034,34,'#e2c7a2');
  inst('round',-36,.32,-25,7.9,.13,7.9,'#dcc49c',0,0,0,0);
  inst('round',-36,.54,-25,4.25,.43,4.25,'#eee0bd');inst('round',-36,.78,-25,3.68,.105,3.68,'#64a4a4',0,0,0,0);
  inst('frust',-36,1.30,-25,.85,1.05,.85,'#d7c6a1');inst('bowl',-36,1.91,-25,2.16,.5,2.16,'#ede0c0');
  inst('leaf',-36,2.43,-25,.46,.91,.46,'#83c3be',0,0,0,0);addObstacle(-36,-25,3.6,3.6);
  bench(-39.8,-19.7,-Math.PI/2);bench(-31.9,-31,Math.PI/2);
  // Small enameled street markers at all delivery locations: visible from both sides.
  function placeBoard(x,z,yaw,title,col){
    box(x,1.30,z,.22,2.6,.21,iron,yaw,1);box(x,2.31,z,2.62,.72,.21,cream,yaw,1);
    const sx=Math.sin(yaw)*.116,sz=Math.cos(yaw)*.116;sign(x+sx,2.31,z+sz,2.48,.57,yaw,title,col,ivory);
    sign(x-sx,2.31,z-sz,2.48,.57,yaw+Math.PI,title,col,ivory);
  }
  placeBoard(9.4,11,-Math.PI/2,'ПОЧТА','#326c78');placeBoard(-42.9,-24,-Math.PI/2,'ЛИМОННЫЙ САД','#697d4a');
  placeBoard(43,-26,Math.PI/2,'КИНО  •  ПРИБОЙ','#884e57');placeBoard(-23,43,0,'КАФЕ  •  БУКСИР','#365e68');
  // Real mailbox, cafe tables and a tiny bicycle repair pump.
  box(9.00,.38,12.4,.25,.76,.25,'#384e54',0,1);box(9.00,1.23,12.4,.73,1.05,.68,'#bd594b',0,1);
  box(8.61,1.40,12.4,.06,.12,.43,'#343c42');box(9.0,1.79,12.4,.83,.15,.78,'#d47d62',0,1);
  for(const [x,z] of [[-25,41.8],[-22,41.75]]){
    inst('round',x,.84,z,.95,.12,.95,'#dbbb82',0,0,0,1);shaft(x,.48,z,.13,.86,iron);
    for(const q of [-1,1]){box(x+q*.8,.43,z,.56,.14,.53,'#738e78');box(x+q*.8,.23,z,.13,.42,.13,iron)}
  }
  // Leafy side streets, lamps, tiny drain gratings and tactile street furniture.
  for(const r of lanes)for(const p of [-68,-38,-18,18,37,67])for(const q of [-1,1]){
    if(!(r===0&&Math.abs(p)<19))lamp(r+q*6.28,p+(q>0?1.8:0),q>0?-Math.PI/2:Math.PI/2);
    if(!(p===18&&r===0))lamp(p+(q>0?1.8:0),r+q*6.28,q>0?Math.PI:0);
  }
  for(const [x,z,s,t] of [
    [-9.0,23,1.08,0],[9.24,32,.98,0],[-9.5,-28,1.08,1],[9.5,-33,1.05,0],
    [23,9.4,1.02,0],[-24,-9.6,.95,0],[-63,-9.4,.95,1],[41.4,20,.96,1],
    [-43.7,32,.95,0],[60.8,29,1,1],[-61.8,43.3,1.04,0],
    [60.9,-34,.93,0],[24,-43.1,1.07,0],[-22,-60.9,1.03,1],[-11,43.4,.95,0],
    [16,43.1,.94,0],[-64,8.9,1.01,0],[65,-43,.97,0]
  ])tree(x,z,s,t);
  for(const [x,z,rot] of [[-9.38,29,Math.PI/2],[9.52,-24,-Math.PI/2],[21,9.35,Math.PI],[61.2,21,Math.PI/2],[-61.2,24,Math.PI/2]])
    bench(x,z,rot);
  // Seafront: warm patterned paving, quay walls, fish stalls and arcade pergolas.
  box(0,.068,70.5,160,.12,22,'#dabb94');
  for(let x=-78;x<80;x+=3.8){box(x,.142,70.5,.047,.012,21,'#b99f84')}
  for(let z=60;z<80;z+=3.8){box(0,.144,z,159,.012,.048,'#b99f84')}
  box(0,-.7,80.8,170,1.9,1.62,'#9b8a73',0,1);box(0,.32,80.82,170,.39,1.88,'#e1c49b',0,1);
  // Side street endings become pedestrians-only boardwalk without blocking intersections.
  for(const x of [-70,-61,-45,-35,-16,11,26,38,61,72]){shaft(x,.68,78.85,.30,1.22,iron);inst('bush',x,1.31,78.85,.29,.26,.29,gold,0,0,0,0)}
  for(const x of [-70,-58,-40,-27,-7,7,28,40,58,73]){lamp(x,76.4,Math.PI);if((Math.floor(x)%3)!==0)bench(x-1,74.9,0)}
  for(const x of [-72,-59,-42,-6,9,39,61,74]){tree(x,60.9,.85,0)}
  for(const [x,z,r] of [[-67,66,0],[-13,63.4,0],[16,64,0],[68,63.5,0]]){
    house(x,z,10.0,6.65,6.85,r, x===-67?'ПАРУСА':x===-13?'БУЛОЧНАЯ':x===16?'ЛОДОЧНАЯ':'ОТКРЫТКИ');
  }
  function stall(x,z,w,tone,fish){
    for(const a of [-1,1])for(const b of [-1,1])shaft(x+a*(w*.5-.19),1.57,z+b*1.04,.105,3.05,'#ad845c');
    box(x,.88,z,w,.97,2.1,'#a77951',0,1);box(x,1.41,z,w+.22,.15,2.3,'#d2ac70',0,1);
    // Folding market tent with sloping, alternating canvas panels on both sides.
    for(let i=0;i<7;i++)for(const q of [-1,1]){
      const xx=x+w*((i+.5)/7-.5),tint=i%2===0?tone:ivory;
      inst('box',xx,3.24,z+q*.69,w/7+.025,.12,1.48,tint,0,q*.265,0,1);
      box(xx,2.94,z+q*1.40,w/7+.018,.30,.11,tint);
    }
    for(let i=0;i<3;i++){const xx=x+(i-1)*w*.26;box(xx,1.56,z,w*.23,.20,1.36,'#b48e64');
      for(let j=0;j<4;j++)inst('leaf',xx+(j%2-.5)*.24,1.70,z+(Math.floor(j/2)-.5)*.53,fish?.27:.34,fish?.16:.32,fish?.55:.34,fish?pick(['#7da8a8','#a6c1b4']):pick(['#e4af53','#cc7560','#84985d']),fish?-.47:0,0,0,0);
    }
    addObstacle(x,z,w+.12,2.17);
  }
  stall(-35,67.1,4.0,'#548c89',true);stall(-29.5,67.1,4,'#c46c52',true);stall(-23.7,67.1,4.1,'#548c89',false);
  placeBoard(-24,70.2,0,'РЫБНЫЙ РЫНОК','#416d74');placeBoard(64.8,75.2,Math.PI,'СТАРЫЙ МАЯК','#40667a');
  // A broad stone causeway and the striped lighthouse looking over the whole bay.
  box(64.5,-.51,86.4,4.5,1.55,14.4,'#ac9b82',0,1);box(63.6,-.54,95.2,14.0,2.05,9.24,'#ac9b82',0,1);
  box(64.5,.34,86.4,4.7,.32,14.4,'#ddc6a5',0,1);box(63.6,.62,95.2,14.15,.42,9.4,'#dbc5a3',0,1);
  const lx=64.0,lz=95;
  inst('oct',lx,1.20,lz,5.6,.82,5.6,'#a8876f');inst('oct',lx,1.75,lz,4.85,.34,4.85,cream);
  for(let i=0;i<5;i++){const w=3.92-i*.265;inst('round',lx,3.13+i*2.35,lz,w,2.39,w,i%2===1?coral:ivory)}
  box(lx,2.76,lz-1.96,1.05,1.70,.22,'#416c75',0,1);
  for(const [yy,zz] of [[6.2,-1.85],[8.65,1.72],[11,-1.60]])box(lx,yy,lz+zz,.40,.74,.15,ink);
  inst('round',lx,13.8,lz,4.05,.46,4.05,iron);inst('round',lx,14.10,lz,3.72,.15,3.72,'#b98b66');
  inst('round',lx,15.03,lz,2.35,1.7,2.35,'#f8da95',0,0,0,1,true);
  for(let i=0;i<8;i++){const a=i*TAU/8;shaft(lx+1.22*Math.cos(a),15.08,lz+1.22*Math.sin(a),.12,1.92,iron)}
  inst('cone',lx,16.54,lz,3.43,1.44,3.43,'#a45749');shaft(lx,17.41,lz,.1,.76,iron);
  // Low stone docks and wooden mooring poles are outside the playable rail.
  for(const x of [-59,-12,28]){
    box(x,-.22,88.35,2.65,.42,15.5,'#a07957',0,1);
    for(let zz=82;zz<97;zz+=2){box(x,.004,zz,2.58,.11,.08,'#7c6753');for(const q of [-1,1])if((zz%4)===2)shaft(x+q*1.40,.17,zz,.24,2.6,'#806954')}
  }
  function sailboat(x,z,scale,rot,col){
    const c=Math.cos(rot),s=Math.sin(rot);
    const pt=(a,b)=>[x+a*c+b*s,z-a*s+b*c];
    inst('bush',x,-.80,z,2.25*scale,1.2*scale,6.7*scale,ivory,rot);
    inst('bush',x,-.45,z,1.83*scale,.75*scale,5.65*scale,col,rot);
    shaft(x,2.57*scale-.57,z,.105*scale,6*scale,'#c5a877');
    // Triangular sail faces track the actual mast at all wind directions.
    function canvasSail(points,tone){
      const ps=[];for(const [a,yy,b] of points){const [px,pz]=pt(a*scale,b*scale);ps.push(px,yy*scale-.48,pz)}
      sailPts.push(...ps);const co=new THREE.Color(tone);for(let n=0;n<3;n++)sailCol.push(co.r,co.g,co.b);
    }
    canvasSail([[0,5.5,.04],[.06,.72,2.20],[.40,.75,.03]],ivory);
    canvasSail([[0,5.0,-.04],[-.15,1.0,-1.92],[-.36,1.2,-.12]],col);
  }
  const sailPts=[],sailCol=[];
  sailboat(-53,93,.95,.18,'#ba745d');sailboat(-16,98,1.12,-.2,'#519193');
  sailboat(32,91,.80,.15,'#527b8f');sailboat(-82,112,1.58,-.38,'#d79e67');sailboat(45,133,1.15,.58,'#b98072');
  if(sailPts.length){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(sailPts,3));g.setAttribute('color',new THREE.Float32BufferAttribute(sailCol,3));g.computeVertexNormals();town.add(new THREE.Mesh(g,new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:.92})))}
  // Water surrounds the pier; the anisotropic ripples keep the horizon calm.
  const oceanG=new THREE.PlaneGeometry(900,620);
  oceanG.rotateX(-Math.PI/2);
  const seaMat=new THREE.MeshStandardMaterial({color:sea,roughness:.39,metalness:.14});
  const ocean=new THREE.Mesh(oceanG,seaMat);ocean.position.set(0,-1.05,155);ocean.receiveShadow=true;town.add(ocean);
  // Mediterranean hills recede in successive softer layers; no box horizon.
  for(let i=0;i<26;i++){
    let x=-210+i*17.4,z=-127-rnd()*45;
    inst('bush',x,-4,z,32+rnd()*40,19+rnd()*41,28+rnd()*39,pick(['#88a49a','#9aafa0','#8c9f8c','#9baa95']),rnd()*TAU,0,0,0);
  }
  for(const sx of [-1,1])for(let i=0;i<10;i++){
    const z=-113+i*18,x=sx*(130+rnd()*31);
    inst('bush',x,-4,z,33+rnd()*30,13+rnd()*22,25+rnd()*34,pick(['#8a9d8d','#9da69a','#87a49e']),rnd()*TAU,0,0,0);
  }
  for(let j=0;j<12;j++){
    const x=(j-5.5)*22+rnd()*8;
    inst('bush',x,-6,190+rnd()*35,31+rnd()*37,13+rnd()*20,25+rnd()*28,pick(['#a1aaa2','#9eaaa5','#a4afa8']),rnd()*TAU,0,0,0);
  }
  for(let i=0;i<13;i++){const x=-87+i*14.5,z=-93-rnd()*9;if(Math.abs(x)<8)continue;
    const h=7+rnd()*7;box(x,h/2,z,7+rnd()*5,h,7+rnd()*4,pick(plaster),0,1);
    inst('roof',x,h,z,9.0,2.4,8.0,pick(roofTile));
  }
  // Finish all immutable geometry in globally instanced batches.
  for(const data of batch.values()){
    const m=new THREE.InstancedMesh(geo[data.k],data.unlit?luminous:regular,data.instances.length);
    m.name='City / '+data.k+(data.shadow?' silhouettes':' detail');
    for(let i=0;i<data.instances.length;i++){
      const a=data.instances[i];dummy.position.set(a[0],a[1],a[2]);dummy.rotation.set(a[8],a[7],a[9],'YXZ');dummy.scale.set(a[3],a[4],a[5]);dummy.updateMatrix();
      m.setMatrixAt(i,dummy.matrix);m.setColorAt(i,color.set(a[6]));
    }
    m.castShadow=!!data.shadow;m.receiveShadow=!data.unlit;
    m.computeBoundingSphere();town.add(m);
  }
  // Text faces are all normal-lit; palette was chosen for legibility in shade.
  if(si.length){
    const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=4;
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(sp,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(si);g.computeVertexNormals();g.computeBoundingSphere();
    const m=new THREE.Mesh(g,new THREE.MeshStandardMaterial({map:texture,roughness:.92,metalness:0}));m.name='Handlettered port signs';m.receiveShadow=true;town.add(m);
  }
  // A handful of animated water reflections and paired gull wings.
  const glints=new THREE.InstancedMesh(geo.box,new THREE.MeshBasicMaterial({color:'#a9d1c0'}),160),glintData=[];
  for(let j=0;j<glints.count;j++)glintData.push([rnd()*240-120,81+rnd()*97,.55+rnd()*3.05,.044+rnd()*.12,rnd()*TAU]);
  glints.frustumCulled=false;glints.castShadow=false;town.add(glints);
  const wing=new THREE.BufferGeometry();
  wing.setAttribute('position',new THREE.Float32BufferAttribute([0,0,.03,.69,.14,.12,.43,.09,-.10,.43,.09,-.10,.69,.14,.12,1.07,-.04,-.05],3));wing.computeVertexNormals();
  const gulls=new THREE.InstancedMesh(wing,new THREE.MeshBasicMaterial({color:'#fff1d2',side:THREE.DoubleSide}),16);gulls.frustumCulled=false;town.add(gulls);
  const gullData=Array.from({length:8},(_,j)=>[j<4?-18+j*10:-50+(j-4)*24,j<4?-36:70,15+rnd()*11,3.7+rnd()*6.0,rnd()*TAU,.33+rnd()*.27]);
  let last=-100;
  function update(dt=0,time=0){
    if(Math.abs(time-last)<1/15)return;last=time;
    for(let j=0;j<glintData.length;j++){
      const [x,z,w,h,p]=glintData[j];
      dummy.position.set(x+Math.sin(time*.49+p)*.66,-1.022,z+Math.sin(time*.28+p)*.13);dummy.rotation.set(0,.14*Math.sin(p),0);
      dummy.scale.set(w*(.76+.24*Math.cos(time*.83+p)),.012,h);dummy.updateMatrix();glints.setMatrixAt(j,dummy.matrix);
    }
    glints.instanceMatrix.needsUpdate=true;
    for(let j=0;j<gullData.length;j++){
      const [x,z,y,r,p,sz]=gullData[j],a=time*.16+p,flap=Math.sin(time*5.0+p);
      for(const q of [0,1]){
        dummy.position.set(x+Math.cos(a)*r,y+Math.sin(a*1.6)*.52,z+Math.sin(a)*r*.60);
        dummy.rotation.set(0,-a+Math.PI*.52+(q?Math.PI:0),(q?-1:1)*flap*.24,'YXZ');
        dummy.scale.set(sz,sz,sz);dummy.updateMatrix();gulls.setMatrixAt(j*2+q,dummy.matrix);
      }
    }
    gulls.instanceMatrix.needsUpdate=true;
  }
  update(0,0);
  /**
   * Height of walkable structural surfaces, not paint/tiles/grass tufts.
   * Keep navigation in the x/z plane; apply this only to visuals.
   */
  function surfaceHeight(x,z){
    const dx=Math.min(Math.abs(x+52),Math.abs(x),Math.abs(x-52));
    const dz=Math.min(Math.abs(z+52),Math.abs(z),Math.abs(z-52));
    let y=-.011;
    const blockX=Math.abs(x)<=79&&dx>=6.1,blockZ=Math.abs(z)<=79&&dz>=6.1;
    if(blockX&&blockZ)y=.08;
    if(dx<=5.9&&z>=-80.5&&z<=78.5)y=Math.max(y,.0145);
    if(dz<=5.9&&Math.abs(x)<=79.5)y=Math.max(y,.0115);
    if((Math.abs(dx-6)<=.145&&blockZ)||(Math.abs(dz-6)<=.145&&blockX))y=Math.max(y,.123);
    if(Math.abs(x)<=80&&z>=59.5&&z<=81.5)y=Math.max(y,.128);
    if(Math.abs(x+36)<=9.275&&Math.abs(z+26)<=17.5)y=Math.max(y,.23);
    if(Math.abs(x+36)<=8.9&&Math.abs(z+25)<=1.55)y=Math.max(y,.2615);
    if(Math.abs(x+36)<=1.6&&Math.abs(z+26)<=17)y=Math.max(y,.259);
    if((x+36)**2+(z+25)**2<3.86**2)y=Math.max(y,.385);
    return y;
  }
  return {obstacles,stops,roads:lanes,update,surfaceHeight};
}
