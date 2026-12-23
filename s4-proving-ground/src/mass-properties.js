// Centre of mass and tensor of the physically connected vehicle, not the camera
// origin or an immutable rigid-body mass. Detached debris remains in the world.
// Body axes are X right / Y up / Z rear; symmetric tensors (kg m²), SI.
export function createMassProperties(sim,gear){
 const ns=sim.nodes,links=Array.from(ns,()=>[]),wheelAt=new Map();
 function edge(a,b,live){const e={a,b,live};links[a].push(e);links[b].push(e);}
 for(const b of sim.beams)if(!b._pad&&b.kind!=='seat'&&b.kind!=='stop')edge(b.a,b.b,()=>!b.broken);
 for(const w of gear.wheels){wheelAt.set(w.hub,w);for(const s of w.states)edge(w.hub,s.n.id,()=>true);
   for(const m of w.members)edge(w.hub,m.anchor,()=>!w.detached&&!m.broken);}
 const seed=sim.nearest(0,.35,0),marks=new Uint8Array(ns.length),stack=new Int32Array(ns.length);
 let prevKey='',prevStep=-1,result=null,members=[];
 function visit(){marks.fill(0);let head=0,n=1;marks[seed]=1;stack[0]=seed;while(head<n){let i=stack[head++];
    for(const e of links[i]){const next=e.a===i?e.b:e.a;if(!marks[next]&&e.live()){marks[next]=1;stack[n++]=next;}}}members=stack.subarray(0,n);}
 const total=ns.reduce((s,n)=>s+n.mass,0),sumByPart=Object.freeze(Object.fromEntries(Object.entries(sim.parts).map(([k,p])=>[k,p.mass])));
 return (broken=0)=>{
   const stamp=sim.stepIndex,key=gear.massEpoch+':'+broken+':'+gear.wheels.map(w=>w.detached?'x':w.members.reduce((s,m,k)=>s+(m.broken?1<<k:0),0)).join(',');
   if(key!==prevKey||stamp<prevStep){visit();prevKey=key;prevStep=-1;}if(stamp===prevStep&&result)return result;
   prevStep=stamp;let m=0,cx=0,cy=0,cz=0;for(const i of members){const n=ns[i],v=n.mass;m+=v;cx+=v*n.x;cy+=v*n.y;cz+=v*n.z;}
   cx/=m;cy/=m;cz/=m;const p=sim.pose(),r=p.right,u=p.up,f=p.forward;let xx=0,yy=0,zz=0,xy=0,xz=0,yz=0;
   for(const i of members){const n=ns[i],d=n.mass,x=n.x-cx,y=n.y-cy,z=n.z-cz;
    const a=x*r.x+y*r.y+z*r.z,b=x*u.x+y*u.y+z*u.z,c=-(x*f.x+y*f.y+z*f.z);
    xx+=d*(b*b+c*c);yy+=d*(a*a+c*c);zz+=d*(a*a+b*b);xy-=d*a*b;xz-=d*a*c;yz-=d*b*c;
    const w=wheelAt.get(i);if(w){const ax=w.right.x*r.x+w.right.y*r.y+w.right.z*r.z,ay=w.right.x*u.x+w.right.y*u.y+w.right.z*u.z,az=-(w.right.x*f.x+w.right.y*f.y+w.right.z*f.z);
     const t=w.transverseInertiaKgM2,dif=w.spinInertiaKgM2-t;xx+=t+dif*ax*ax;yy+=t+dif*ay*ay;zz+=t+dif*az*az;xy+=dif*ax*ay;xz+=dif*ax*az;yz+=dif*ay*az;}}
   const x=cx-p.x,y=cy-p.y,z=cz-p.z;result={inventoryKg:total,connectedKg:m,disconnectedKg:Math.max(0,total-m),connectedNodes:members.length,
     centerWorldM:{x:cx,y:cy,z:cz},centerBodyM:{x:x*r.x+y*r.y+z*r.z,y:x*u.x+y*u.y+z*u.z,z:-(x*f.x+y*f.y+z*f.z)},
     tensorBodyKgM2:{xx,yy,zz,xy,xz,yz},partInventoryKg:sumByPart};return result;
 };
}
