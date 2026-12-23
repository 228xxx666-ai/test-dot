// Physical pull-off fixture, separate from the game. A slow external crosshead
// pulls each live tab towards a moving jaw with finite spring/damper force; the
// counter-jaw reacts on nearby parent masses. Nothing calls breakBeam(), moves a
// node, sets a damage flag, or overwrites velocity. When the last fastener is
// lost the fixture releases, leaving the same point masses and inherited motion.
export function pullFixture(s,name){const p=s.parts[name],feet=[...new Set(p.mounts.map(i=>s.beams[i].a))];
 const sign=feet.reduce((a,i)=>a+s.nodes[i].rz,0)<0?-1:1,axis=[.21,.42,.882*sign],jaws=feet.map((id,j)=>{
  const n=s.nodes[id],q=s.sockets.find(q=>q.node===n&&q.legs?.length),anc=q?q.base:[s.nodes[s.beams[p.mounts.find(i=>s.beams[i].a===n.id)].b]],w=q?q.w:[1];
  const restOffset=axis.reduce((d,k,i)=>d+k*(n[['x','y','z'][i]]-anc.reduce((z,a,j)=>z+w[j]*a[['x','y','z'][i]],0)),0);
  return {n,q,anc,w,restOffset,scale:.65+.35*(j+1)/feet.length,j};});
 const u={on:false,time:0,peakN:0,workJ:0,sawPartial:false};
 u.apply=h=>{if(!u.on||p.free)return;u.time+=h;if(p.tornMounts>0)u.sawPartial=true;
  for(const o of jaws){const {n,anc,w}=o,offset=[0,0,0],v=[0,0,0];for(let i=0;i<3;i++){const k=['x','y','z'][i];offset[i]=n[k]-anc.reduce((z,a,j)=>z+w[j]*a[k],0);v[i]=n['v'+k]-anc.reduce((z,a,j)=>z+w[j]*a['v'+k],0);}
   const d=axis.reduce((z,k,i)=>z+offset[i]*k,0)-o.restOffset,rate=axis.reduce((z,k,i)=>z+v[i]*k,0),target=Math.min(.38,1.9*u.time)*o.scale;
   const F=Math.max(0,Math.min(6200,85000*(target-d)-180*rate));u.peakN=Math.max(u.peakN,F);u.workJ+=F*rate*h;
   const f=axis.map(k=>k*F);s.applyForce(n.id,...f);for(let i=0;i<anc.length;i++)s.applyForce(anc[i].id,-w[i]*f[0],-w[i]*f[1],-w[i]*f[2]);
  }};return u;}
export function armPull(car,name='frontBumper'){const u=pullFixture(car.sim,name),stock=car.gear.step;car.gear.step=(h,...args)=>{stock(h,...args);u.apply(h);};return u;}
