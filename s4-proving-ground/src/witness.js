import * as T from 'three';
/** Transient material effects are read-only: the solver, never this layer, determines damage. */
export function createWitness(scene,world){
 const N=350,ink=new T.InstancedMesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({color:0x22282a,transparent:true,opacity:.37,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,side:T.DoubleSide}),N);
 ink.frustumCulled=false;ink.renderOrder=2;scene.add(ink);const o=new T.Object3D(),last=[null,null,null,null];let cursor=0,count=0,stamp=0;
 function clear(){cursor=count=0;ink.count=0;last.fill(null);}
 clear();
 const gn=28,pts=new Float32Array(gn*3),v=new Float32Array(gn*3),age=new Float32Array(gn);pts.fill(-800);
 const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(pts,3).setUsage(T.DynamicDrawUsage));
 const dust=new T.Points(g,new T.PointsMaterial({color:0xbcb9a8,size:.074,transparent:true,opacity:.76,depthWrite:false}));dust.frustumCulled=false;scene.add(dust);
 function hit(h){
  const n=Math.min(gn,Math.max(4,Math.round(h.speed*1.7)));for(let i=0;i<n;i++){const a=i*2.3999;
   pts.set([h.x+(i%3)*.035,h.y,h.z],3*i);v.set([Math.sin(a)*(1+i%4),.62+(i%6)*.42,Math.cos(a)*(1+i%3)],3*i);age[i]=.32+(i%8)*.07;}
 }
 let disposed=false;return {dispose(){if(disposed)return;disposed=true;ink.removeFromParent();dust.removeFromParent();
  ink.dispose();ink.geometry.dispose();ink.material.dispose();dust.geometry.dispose();dust.material.dispose();},setVisible(value){ink.visible=dust.visible=!!value;},get visible(){return ink.visible||dust.visible;},clear(){clear();age.fill(0);pts.fill(-800);g.attributes.position.needsUpdate=true;},hit,update(dt,car){
  if((stamp+=dt)>.065){
   stamp=0;for(let i=0;i<car.gear.wheels.length;i++){
    const w=car.gear.wheels[i],n=car.sim.nodes[w.hub];if(!n)continue;const l=last[i],x=n.x,z=n.z;
    const sr=Math.abs(w.slip??0),groundSpeed=Math.hypot(n.vx,n.vz);
    // Braking or steering alone does not paint asphalt. Mark only loaded rubber
    // whose physical tread is actually sliding relative to the contact surface.
    if(l&&(w.load??0)>300&&groundSpeed>.62&&(w.skid??0)>.42&&sr>Math.max(.8,groundSpeed*.075)){
     const dx=x-l[0],dz=z-l[1],d=Math.hypot(dx,dz);if(d>.05&&d<2.1){
      o.position.set((x+l[0])*.5,world.height((x+l[0])*.5,(z+l[1])*.5)+.028,(z+l[1])*.5);o.rotation.set(-Math.PI/2,0,-Math.atan2(dx,-dz),'XYZ');o.scale.set(.145,d*1.03,1);o.updateMatrix();ink.setMatrixAt(cursor,o.matrix);cursor=(cursor+1)%N;count=Math.min(N,count+1);ink.count=count;ink.instanceMatrix.needsUpdate=true;
     }
    }last[i]=[x,z];
   }
  }
  for(let i=0;i<gn;i++){if(age[i]<=0)continue;age[i]-=dt;const j=3*i;pts[j]+=v[j]*dt;pts[j+1]+=v[j+1]*dt;pts[j+2]+=v[j+2]*dt;v[j+1]-=5.8*dt;if(age[i]<=0)pts[j+1]=-800;}g.attributes.position.needsUpdate=true;
 }};
}
