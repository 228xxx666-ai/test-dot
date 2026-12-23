/** SI metres. The rendered geometry and physical collision map share this file. */
export const BAYS=[
 {name:'Барьер',subtitle:'Лобовой стенд · 55 метров до бетона',x:0,z:53,yaw:0},
 {name:'Подвеска',subtitle:'Разновысотная гребёнка и профилированная рампа',x:30,z:48,yaw:0},
 {name:'Свободный заезд',subtitle:'Слалом, площадка торможения и смещённый блок',x:-34,z:53,yaw:0}
];
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v)),sm=(a,b,x)=>{const u=clamp((x-a)/(b-a),0,1);return u*u*(3-2*u)};
const up=Object.freeze({x:0,y:1,z:0});
function surface(x,z){
 if(x<=20||x>=40||z>=37||z<=-48)return 0;
 const edge=sm(20,25,x)*sm(40,35,x);
 if(z>1){const u=35-z;
   const amp=sm(0,3.8,u)*sm(34,30,u)*(.071+.089*sm(4,26,u));
   const phase=sm(28.6,31.4,x)*2.02;
   return edge*amp*(.5-.5*Math.cos(u*(2*Math.PI/3.65)+phase));
 }
 if(z< -6){const u=-6-z;return edge*1.17*sm(0,13,u)*sm(42,27,u);}
 return 0;
}
const boxes=[
 {x:0,y:.825,z:-3.5,w:12.6,h:1.65,d:1.6,type:'impact',label:'BARRIER / 01'},
 {x:-46,y:.72,z:-46,w:7.8,h:1.44,d:2.0,type:'offset',label:'OFFSET / 02'},
 {x:7.6,y:1.5,z:-8.0,w:.68,h:3,d:.70,type:'sensor'},
 {x:75,y:4.7,z:4,w:19,h:9.4,d:58,type:'shed'},
 {x:76,y:3.1,z:58,w:21,h:6.2,d:22,type:'control'},
 {x:-81,y:3.4,z:-46,w:21,h:6.8,d:50,type:'shed'},
 {x:0,y:.76,z:-129,w:219,h:1.52,d:1.05,type:'perimeter'},
 {x:0,y:.76,z:111,w:219,h:1.52,d:1.05,type:'perimeter'},
 {x:109,y:.76,z:-9,w:1.05,h:1.52,d:241,type:'perimeter'},
 {x:-109,y:.76,z:-9,w:1.05,h:1.52,d:241,type:'perimeter'}
];
const shapes=boxes.map(b=>({...b,minX:b.x-b.w/2,maxX:b.x+b.w/2,minY:b.y-b.h/2,maxY:b.y+b.h/2,minZ:b.z-b.d/2,maxZ:b.z+b.d/2}));
export function createWorld(){
 const pole={x:-19,z:-74,r:.42,h:3.7};
 function normal(x,z){
   if(x<19.98||x>40.02||z>37.02||z< -48.02)return up;
   const d=.025,dx=(surface(x+d,z)-surface(x-d,z))/(2*d),dz=(surface(x,z+d)-surface(x,z-d))/(2*d),n=1/Math.sqrt(1+dx*dx+dz*dz);
   return {x:-dx*n,y:n,z:-dz*n};
 }
 function contact(x,y,z,r){
  for(const a of shapes){
   if(x<a.minX-r||x>a.maxX+r||y<a.minY-r||y>a.maxY+r||z<a.minZ-r||z>a.maxZ+r)continue;
   const dx=x-clamp(x,a.minX,a.maxX),dy=y-clamp(y,a.minY,a.maxY),dz=z-clamp(z,a.minZ,a.maxZ),d2=dx*dx+dy*dy+dz*dz;
   if(d2>=r*r)continue;
   if(d2>1e-14){const d=Math.sqrt(d2);return {nx:dx/d,ny:dy/d,nz:dz/d,depth:r-d,type:a.type};}
   let q=a.maxZ-z,nx=0,ny=0,nz=1;
   if(z-a.minZ<q){q=z-a.minZ;nz=-1;}
   if(a.maxX-x<q){q=a.maxX-x;nx=1;nz=0;}
   if(x-a.minX<q){q=x-a.minX;nx=-1;nz=0;}
   if(a.maxY-y<q){q=a.maxY-y;ny=1;nx=nz=0;}
   // At the base of grounded boxes, horizontal ejection avoids pushing through asphalt.
   return {nx,ny,nz,depth:r+q,type:a.type};
  }
  if(Math.abs(x-pole.x)<1.5+r&&Math.abs(z-pole.z)<1.5+r&&y<pole.h+r&&y>-r){
   const dx=x-pole.x,dz=z-pole.z,d=Math.hypot(dx,dz);if(d<pole.r+r){
    if(y>=pole.h-.02)return {nx:0,ny:1,nz:0,depth:pole.h+r-y,type:'pole'};
    return {nx:d>.000001?dx/d:0,ny:0,nz:d>.000001?dz/d:1,depth:pole.r+r-d,type:'pole'};
   }
  }
  return null;
 }
 return {height:surface,normal,contact,grip(x,z){return Math.abs(x)>62||z< -110||z>94?.78:1;},boxes:shapes,pole,bays:BAYS};
}
