// Independent material-marker bench. No instrumentation, speed-triggered damage, or
// application of forces after launch. R4/R5 use the same local chassis and shell nodes.
import {resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const ROOT=fileURLToPath(new URL('../',import.meta.url));
const sub=(a,b)=>a.map((x,j)=>x-b[j]),dot=(a,b)=>a.reduce((s,x,j)=>s+x*b[j],0),cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a],norm=a=>Math.hypot(...a),unit=a=>a.map(x=>x/Math.max(1e-12,norm(a))),pt=(n,rest)=>rest?[n.rx,n.ry,n.rz]:[n.x,n.y,n.z],dist=(a,b)=>norm(sub(a,b));
const mean=(ns,rest)=>ns.reduce((a,n)=>a.map((x,i)=>x+pt(n,rest)[i]/ns.length),[0,0,0]);
function tri(a,b,c){const x=unit(sub(b,a)),z=unit(cross(x,sub(c,a)));return[x,cross(z,x),z];}
// Express the centre and two lamp axes in the *local* last chassis cross-section.
// This eliminates global yaw, pitch and roll. No solver socket target is reused.
function lampProbe(s,name){const ns=s.parts[name].nodes.map(i=>s.nodes[i]),rear=name[4]==='R',hand=name[5]==='L'?0:1,k=rear?40:0,inward=rear?36:4;
 const pose=rest=>{const a=pt(s.nodes[k+hand+2],rest),B=tri(a,pt(s.nodes[inward+hand+2],rest),pt(s.nodes[k+hand],rest)),p=mean(ns,rest),t=tri(pt(ns[0],rest),pt(ns[1],rest),pt(ns[3],rest));
 return{p:B.map(v=>dot(v,sub(p,a))),r:t.map(v=>B.map(w=>dot(v,w)))};};const ref=pose(true);
 return()=>{const q=pose(false);return{travel:dist(q.p,ref.p),angle:Math.acos(Math.max(-1,Math.min(1,(q.r.reduce((z,v,i)=>z+dot(v,ref.r[i]),0)-1)*.5)))*180/Math.PI};};}
export async function shoot(root=ROOT,speed=75,mode='front',fps=120,observe=null){const {createVehicle}=await import(pathToFileURL(resolve(root,'src/vehicle.js')));let wall=null,normal=mode==='rear'?-1:1;
 const world={height:()=>0,normal:()=>({x:0,y:1,z:0}),grip:()=>1,contact(x,y,z,r){if(wall==null)return null;const p=mode==='left'?x:z;
 if(mode==='offset'){
  // Signed distance to the *solid corner*: outside both planes the normal is
  // radial; inside, select the closest face. A node that has cleared a narrow
  // barrier can never be teleported back to its front face on crossing an X gate.
  const dx=x+.05,dz=z-wall,xx=Math.max(0,dx),zz=Math.max(0,dz),outside=Math.hypot(xx,zz);
  if(outside>=r)return null;if(outside>1e-8)return {nx:xx/outside,ny:0,nz:zz/outside,depth:r-outside,mu:.5,restitution:.025};
  return dx>dz?{nx:1,ny:0,nz:0,depth:r-dx,mu:.5,restitution:.025}:{nx:0,ny:0,nz:1,depth:r-dz,mu:.5,restitution:.025};
 }const depth=r-normal*(p-wall);return depth>0?{nx:mode==='left'?normal:0,ny:0,nz:mode==='left'?0:normal,depth,restitution:.025,mu:.5}:null;}};
 const c=createVehicle({world,z:0,x:0}),s=c.sim,st=()=>s.stats(),names=['lampFL','lampFR','lampRL','lampRR'],lamps=Object.fromEntries(names.map(k=>[k,{name:k,get:lampProbe(s,k),angle:0,travel:0,angleIntact:0,travelIntact:0}]));
 for(let j=0;j<90;j++)c.step(1/120,{brake:.68}); const g=k=>s.nodes.slice(k*4,k*4+4),ring=(j,rest)=>mean(g(j),rest),wheel=(i,r)=>pt(c.gear.wheels[i].center,r);
 const span=(a,b,r)=>dist(ring(a,r),ring(b,r)),chart=rest=>({length:span(0,10,rest),nose:span(0,4,rest),cell:span(4,7,rest),fireToB:span(4,6,rest),roof:dist(mean(s.nodes.slice(44,46),rest),mean(s.nodes.slice(48,50),rest)),L:dist(wheel(0,rest),wheel(2,rest)),R:dist(wheel(1,rest),wheel(3,rest)),towerL:dist(pt(s.nodes[10],rest),pt(s.nodes[34],rest)),towerR:dist(pt(s.nodes[11],rest),pt(s.nodes[35],rest))});
 const bind=chart(false),v=-normal*speed/3.6;s.setVelocity(mode==='left'?v:0,0,mode==='left'?0:v);
 // Start with rolling wheel angular momentum rather than a four-wheel skid sled.
 if(mode!=='left')for(const w of c.gear.wheels){const omega=-v/.308;w.omega=omega;for(const e of w.states){const n=e.n;n.vy+=omega*(n.z-w.center.z);n.vz-=omega*(n.y-w.center.y);}}
 const pn=s.nodes.filter(n=>n.contact),ext=normal>0?Math.min(...pn.map(n=>(mode==='left'?n.x:n.z)-n.radius)):Math.max(...pn.map(n=>n.z+n.radius));wall=ext-normal*.033;
 let rebound=0;const energy=()=>s.nodes.reduce((z,n)=>z+.5*n.mass*(n.vx*n.vx+n.vy*n.vy+n.vz*n.vz),0),initial=energy();
 for(let i=0;i<Math.round(1.0*fps);i++){c.step(1/fps);if(observe)observe(c,i/fps);for(const q of Object.values(lamps)){const t=q.get();q.angle=Math.max(q.angle,t.angle);q.travel=Math.max(q.travel,t.travel);if(s.parts[q.name].tornMounts===0){q.angleIntact=Math.max(q.angleIntact,t.angle);q.travelIntact=Math.max(q.travelIntact,t.travel);}}const vp=s.pose().velocity;rebound=Math.max(rebound,normal*(mode==='left'?vp.x:vp.z)*3.6);}
 const fin=chart(false),shrink=Object.fromEntries(Object.keys(bind).map(k=>[k,Math.round((bind[k]-fin[k])*1000)])),skeleton=s.beams.filter(b=>b.kind==='skeleton'),phys=st();
 const sideState=Object.fromEntries(['L','R'].map((k,i)=>[k,[c.gear.wheels[i],c.gear.wheels[i+2]].filter(w=>w.detached).map(w=>w.key)]));
 for(const k of ['L','R'])if(sideState[k].length)shrink[k]=null; // a flying hub is not a wheelbase
 const mountRead=Object.fromEntries(Object.entries(lamps).map(([k,q])=>{const r=q.get();return [k,{torn:s.parts[k].tornMounts,legs:s.parts[k].mounts.length,intactOnlyPeakMmDeg:[+(q.travelIntact*1000).toFixed(1),+q.angleIntact.toFixed(1)],finalMmDeg:[+(r.travel*1000).toFixed(1),+r.angle.toFixed(1)]}];}));
 return{speed,mode,shrinkMm:shrink,sideState,mountRead,reboundKmh:+rebound.toFixed(2),residualKJ:+(energy()/1000).toFixed(2),initialKJ:+(initial/1000).toFixed(2),brokenStructural:skeleton.filter(b=>b.broken).length,plasticStructural:skeleton.filter(b=>b.yielded).length,detached:phys.detached.filter(n=>!/^(tyre_|wheel_)/.test(n)),maxLamp:Object.fromEntries(Object.entries(lamps).map(([k,q])=>[k,[+(q.travel*1000).toFixed(1),+q.angle.toFixed(1)]])),guard:phys.guardHits};}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){const root=process.argv[2]||ROOT;for(const spec of process.argv.slice(3).length?process.argv.slice(3):['10','30','50','75','105','130','160','200','42:rear','60:offset','42:left']){const[v,mode]=spec.split(':');console.log(JSON.stringify(await shoot(root,+v,mode||'front')));}}
