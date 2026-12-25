// Independent optical-envelope gauge. Samples the *drawn, deformed triangles*, in metres.
// No collision-solver geometry, impulse/contact counters, pose boxes or assumed rest lengths.
// Each ray has fixed world x/y; its two hits delimit that car's outer coachwork on that exact ray.
// Enclosed cabin/engine-bay air counts as occupied envelope, open/detached pieces do not certify
// metal thickness. Used on ordinary upright on-road vehicles; not a general mesh-volume oracle.
const SX=.095,SY=.071,W=57,H=15;
const parts=/^(chassis|hood|trunk|frontBumper|rearBumper|fender[FR][LR]|door[FR][LR]|glassFront|glassRear|lamp[FR][LR])$/;
const methods=/^live node skin \/ (paint|trim|glass|lenses)$/;
function field(){const a=new Float64Array(W*H),b=new Float64Array(W*H);a.fill(Infinity);b.fill(-Infinity);return {a,b};}
function raster(f,ox,x0,y0,z0,x1,y1,z1,x2,y2,z2){
 const ux=x1-x0,uy=y1-y0,uz=z1-z0,vx=x2-x0,vy=y2-y0,vz=z2-z0,d=ux*vy-uy*vx;
 if(Math.abs(d)<1e-10)return;
 const i0=Math.max(0,Math.ceil((Math.min(x0,x1,x2)-ox)/SX)),i1=Math.min(W-1,Math.floor((Math.max(x0,x1,x2)-ox)/SX));
 const j0=Math.max(0,Math.ceil((Math.min(y0,y1,y2)-.295)/SY)),j1=Math.min(H-1,Math.floor((Math.max(y0,y1,y2)-.295)/SY));
 if(i0>i1||j0>j1)return;
 for(let j=j0;j<=j1;j++){const y=.295+j*SY-y0;for(let i=i0;i<=i1;i++){
   const x=ox+i*SX-x0,u=(x*vy-y*vx)/d,v=(ux*y-uy*x)/d;if(u< -1e-8||v< -1e-8||u+v>1.00000001)continue;
   const z=z0+u*uz+v*vz,k=j*W+i;if(z<f.a[k])f.a[k]=z;if(z>f.b[k])f.b[k]=z;
 }}
}
function body(model,car,ox,swap=false,update=true){
 if(update)model.update(0);const f=field();
 for(const object of model.group.children){
  if(!methods.test(object.name)||!object.visible)continue;const g=object.geometry,p=g.attributes.position.array,ix=g.index.array;
  const {partNames,partIndex}=g.userData;const include=partNames.map(n=>parts.test(n)&&!car.sim.parts[n]?.detached&&!car.sim.parts[n]?.free);
  for(let i=0;i<ix.length;i+=3){const ia=ix[i],ib=ix[i+1],ic=ix[i+2];if(ia===ib||!include[partIndex[ia]])continue;
   const a=ia*3,b=ib*3,c=ic*3;
   if(swap)raster(f,ox,p[a+2],p[a+1],p[a],p[b+2],p[b+1],p[b],p[c+2],p[c+1],p[c]);
   else raster(f,ox,p[a],p[a+1],p[a+2],p[b],p[b+1],p[b+2],p[c],p[c+1],p[c+2]);}
 }
 return f;
}
// Independent local material-cell witness: 11 contiguous four-node chassis stations from the
// fictional sedan's real beam skeleton. Each of the 10 cells is bounded by 12 triangles, rebuilt
// from its *current* corner masses. Take the union of per-cell ray intervals (not the whole-car
// convex hull). Unlike a centre/cage-distance proxy this detects penetration of either crush zone.
const quadFaces=[[0,1,3,2],[4,5,7,6],[0,2,6,4],[1,3,7,5],[0,1,5,4],[2,3,7,6]];
function wheels(model,ox,swap){
 const rows=[];
 for(const object of model.group.children){
  if(!/^live pneumatic casing /.test(object.name)||!object.visible)continue;const g=object.geometry,p=g.attributes.position.array,ix=g.index.array,f=field();rows.push(f);
  for(let i=0;i<ix.length;i+=3){const a=3*ix[i],b=3*ix[i+1],c=3*ix[i+2];
   if(swap)raster(f,ox,p[a+2],p[a+1],p[a],p[b+2],p[b+1],p[b],p[c+2],p[c+1],p[c]);
   else raster(f,ox,p[a],p[a+1],p[a+2],p[b],p[b+1],p[b+2],p[c],p[c+1],p[c+2]);}
 }return rows;
}
function chassis(car,ox,swap=false){const n=car.sim.nodes,rows=[];
 for(let s=0;s<10;s++){const f=field(),k=s*4;for(const q of quadFaces)for(let t=1;t<3;t++){const a=n[k+q[0]],b=n[k+q[t]],c=n[k+q[t+1]];
 if(swap)raster(f,ox,a.z,a.y,a.x,b.z,b.y,b.x,c.z,c.y,c.x);
 else raster(f,ox,a.x,a.y,a.z,b.x,b.y,b.z,c.x,c.y,c.z);}rows.push(f);}return rows;
}
function intervals(rows,k){let u=[];for(const f of rows){const a=f.a[k],b=f.b[k];if(b-a>1e-6)u.push([a,b]);}
 u.sort((a,b)=>a[0]-b[0]);const o=[];for(const r of u){const last=o.at(-1);if(last&&last[1]>=r[0]-.0001)last[1]=Math.max(last[1],r[1]);else o.push(r);}return o;}
function summary(depths){
 const positive=depths.filter(d=>d>1e-4).sort((a,b)=>a-b);
 // A 3x2 patch rules out a single trim/crease or raster-edge outlier. Return the largest
 // penetration shared by all six neighbouring rays, with e.g. 20 cm anywhere still counted.
 let patch=0;for(let j=0;j<H-1;j++)for(let i=0;i<W-2;i++){
  const k=W*j+i;patch=Math.max(patch,Math.min(depths[k],depths[k+1],depths[k+2],depths[k+W],depths[k+W+1],depths[k+W+2]));}
 return {max:positive.at(-1)||0,patch,deepRays:positive.filter(x=>x>.10).length,
  overlapL:positive.reduce((a,b)=>a+b,0)*SX*SY*1000};
}
export function geometryGauge(cars,models){
 const ox=Math.round((((cars[0].pose().x+cars[1].pose().x)/2)-2.65)/SX)*SX+.017;
 const [A,B]=cars.map((c,i)=>body(models[i],c,ox)),[P,Q]=cars.map(c=>chassis(c,ox));
 const skins=[],core=[];
 for(let k=0;k<W*H;k++){skins.push(Math.max(0,Math.min(A.b[k],B.b[k])-Math.max(A.a[k],B.a[k])));
  const a=intervals(P,k),b=intervals(Q,k);let depth=0;for(const i of a)for(const j of b)depth+=Math.max(0,Math.min(i[1],j[1])-Math.max(i[0],j[0]));core.push(depth);}
 return {shell:summary(skins),frame:summary(core)};
}

// Complement, not replacement of the original Z-ray measurements. Certify the
// *same voxel* against both axes' deformed ray intervals. Measure a contiguous
// horizontal patch by its largest inscribed disk (8-neighbour chamfer distance;
// one voxel uncertainty and slight angular approximation). Useful when a long Z
// ray slips along a diagonal contact seam, not through its actual thickness.
function unionMask(rows){return Array.from({length:W*H},(_,k)=>intervals(rows,k));}
function contains(r,v){return r.some(q=>v>=q[0]&&v<=q[1]);}
function measureVoxels(A,B,P,Q,ox,oz,wheel=false){
 const solid=new Uint8Array(W*W),d=new Float32Array(W*W),s2=Math.SQRT2;let volume=0,radius=0,cells=0;
 for(let y=0;y<H;y++){
  solid.fill(0);for(let z=0;z<W;z++)for(let x=0;x<W;x++){
   const k=y*W+x,l=y*W+z,X=ox+x*SX,Z=oz+z*SX;
   const ah=contains(A[k],Z)&&contains(P[l],X),bh=contains(B[k],Z)&&contains(Q[l],X);
   if(wheel){const aw=contains(wheel[0][k],Z)&&contains(wheel[2][l],X),bw=contains(wheel[1][k],Z)&&contains(wheel[3][l],X);
     if(aw&&(bh||bw)||bw&&ah){solid[z*W+x]=1;cells++;}}
   else if(ah&&bh){solid[z*W+x]=1;cells++;}
  }
  for(let i=0;i<d.length;i++)d[i]=solid[i]?W:0;
  for(let z=0;z<W;z++)for(let x=0;x<W;x++){let i=z*W+x;if(!solid[i])continue;
   if(!x||!z)d[i]=Math.min(d[i],1);if(x)d[i]=Math.min(d[i],d[i-1]+1);if(z)d[i]=Math.min(d[i],d[i-W]+1);
   if(x&&z)d[i]=Math.min(d[i],d[i-W-1]+s2);if(x+1<W&&z)d[i]=Math.min(d[i],d[i-W+1]+s2);}
  for(let z=W-1;z>=0;z--)for(let x=W-1;x>=0;x--){let i=z*W+x;if(!solid[i])continue;
   if(x+1===W||z+1===W)d[i]=Math.min(d[i],1);if(x+1<W)d[i]=Math.min(d[i],d[i+1]+1);if(z+1<W)d[i]=Math.min(d[i],d[i+W]+1);
   if(x+1<W&&z+1<W)d[i]=Math.min(d[i],d[i+W+1]+s2);if(x&&z+1<W)d[i]=Math.min(d[i],d[i+W-1]+s2);radius=Math.max(radius,d[i]-.5);}
 }volume=cells*SX*SX*SY*1000;return {volumeL:volume,diskDiameterM:2*SX*radius,voxels:cells};
}
export function geometryGaugeOrthogonal(cars,models,alreadyUpdated=false){
 const ox=Math.round((((cars[0].pose().x+cars[1].pose().x)/2)-2.65)/SX)*SX+.017;
 const oz=Math.round((((cars[0].pose().z+cars[1].pose().z)/2)-2.65)/SX)*SX+.029;
 const axis=(c,m,o,swap)=>body(m,c,o,swap,!swap&&!alreadyUpdated);
 const [A,B]=cars.map((c,i)=>unionMask([axis(c,models[i],ox,false)])),[P,Q]=cars.map((c,i)=>unionMask([axis(c,models[i],oz,true)]));
 const [C,D]=cars.map(c=>unionMask(chassis(c,ox))),[R,S]=cars.map(c=>unionMask(chassis(c,oz,true)));
 const [wa,wb]=models.map(m=>unionMask(wheels(m,ox,false))),[wp,wq]=models.map(m=>unionMask(wheels(m,oz,true)));
 return {shell:measureVoxels(A,B,P,Q,ox,oz),frame:measureVoxels(C,D,R,S,ox,oz),wheel:measureVoxels(A,B,P,Q,ox,oz,[wa,wb,wp,wq])};
}
