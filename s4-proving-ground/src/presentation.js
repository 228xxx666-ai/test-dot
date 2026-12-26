/** Fixed-tick simulation → continuous drawing. Only the presentation objects
 * own interpolated coordinates. Contact, constraints, pedals and audio never
 * read positions back from the renderer. The display is at most one tick behind.
 */
const axes=['right','up','forward'],values=['steerRack','speedKmh','rpm','forwardSpeed'];
const v=(x=0,y=0,z=0)=>({x,y,z}),blend=(a,b,k)=>a+(b-a)*k;
function copy(to,from){to.x=from.x;to.y=from.y;to.z=from.z;}
function mix(to,a,b,k){to.x=blend(a.x,b.x,k);to.y=blend(a.y,b.y,k);to.z=blend(a.z,b.z,k);}
function norm(a){const s=1/(Math.sqrt(a.x*a.x+a.y*a.y+a.z*a.z)||1);a.x*=s;a.y*=s;a.z*=s;}
function cross(a,b,out){const x=a.y*b.z-a.z*b.y,y=a.z*b.x-a.x*b.z,z=a.x*b.y-a.y*b.x;out.x=x;out.y=y;out.z=z;}
function basis(out,a,b,k){mix(out.right,a.right,b.right,k);mix(out.forward,a.forward,b.forward,k);norm(out.right);cross(out.right,out.forward,out.up);norm(out.up);cross(out.up,out.right,out.forward);}
function basisShell(){return {right:v(1,0,0),up:v(0,1,0),forward:v(0,0,-1)};}
function poseShell(){return {...basisShell(),...v(),velocity:v()};}
function snapshot(s,p){copy(s,p);copy(s.velocity,p.velocity);for(const a of axes)copy(s[a],p[a]);}
// Never make a hot solver object a JavaScript prototype: a display wrapper
// per point used to give 462 physically identical masses 462 different maps
// in V8. The 960 Hz solver then paid for megamorphic reads throughout a run.
// Sibling views now share one accessor table per kind. Only interpolated DOFs
// are owned by a view; dynamic damage state, links and telemetry stay live.
const source=Symbol('physical source');
function reader(owned) {
 // Dynamically installed diagnostics can appear *after* a view is created.
 // Only unknown fields take this fallback; all hot fields have shared getters.
 const late=new Proxy({},{get(_t,key,receiver){return key===source?undefined:receiver[source]?.[key];}});
 const proto=Object.create(late),known=new Set(owned);
 return function viewOf(item) {
  for(const key of Object.keys(item))if(!known.has(key)){
   known.add(key);Object.defineProperty(proto,key,{enumerable:true,get(){return this[source][key];}});
  }
  const view=Object.create(proto);Object.defineProperty(view,source,{value:item});return view;
 };
}
const nodeView=reader(['x','y','z']),wheelView=reader([...axes,'angle','center','links']),
 linkView=reader(['a','b']),simView=reader(['nodes','runningGear','pose']),
 gearView=reader(['wheels',...values]),carView=reader(['sim','gear','clock','pose','driverOffset']);
export function createPresentation(car){
 const N=car.sim.nodes,cache=new Float64Array(3*N.length),V=N.map(n=>Object.assign(nodeView(n),v(n.x,n.y,n.z)));
 const byNode=new Map(N.map((n,i)=>[n,V[i]])),srcW=car.gear.wheels||[],oldW=srcW.map(()=>({...basisShell(),angle:0}));
 const viewW=srcW.map(w=>Object.assign(wheelView(w),basisShell(),{center:V[w.hub],angle:w.angle,links:(w.links||[]).map(l=>Object.assign(linkView(l),{a:byNode.get(l.a),b:byNode.get(l.b)}))}));
 const sim=simView(car.sim),gear=gearView(car.gear),oldGear={},oldPose=poseShell(),render=poseShell();
 Object.defineProperties(sim,{nodes:{value:V},pose:{value:()=>render},runningGear:{value:gear}});Object.defineProperty(gear,'wheels',{value:viewW});
 const oldDriver=v(),sampledDriver=v(),view=carView(car);Object.defineProperties(view,{driverOffset:{value:sampledDriver},sim:{value:sim},gear:{value:gear},pose:{value:()=>render},clock:{get:()=>displayClock}});
 let lastClock=0,displayClock=0,alpha=1;
 function beforeStep(){
  for(let i=0,j=0;i<N.length;i++){const n=N[i];cache[j++]=n.x;cache[j++]=n.y;cache[j++]=n.z;}
  snapshot(oldPose,car.pose());if(car.driverOffset)copy(oldDriver,car.driverOffset);lastClock=car.clock;
  for(let i=0;i<srcW.length;i++){const w=srcW[i],o=oldW[i];o.angle=w.angle;for(const a of axes)copy(o[a],w[a]);}
  for(const a of values)oldGear[a]=Number(car.gear[a])||0;
 }
 function sample(f){
  const k=alpha=Math.min(1,Math.max(0,Number.isFinite(f)?f:1));displayClock=blend(lastClock,car.clock,k);
  for(let i=0,j=0;i<N.length;i++){const n=N[i],q=V[i];q.x=blend(cache[j++],n.x,k);q.y=blend(cache[j++],n.y,k);q.z=blend(cache[j++],n.z,k);}
  if(car.driverOffset)mix(sampledDriver,oldDriver,car.driverOffset,k);
  const p=car.pose();mix(render,oldPose,p,k);mix(render.velocity,oldPose.velocity,p.velocity,k);basis(render,oldPose,p,k);
  for(let i=0;i<srcW.length;i++){const w=srcW[i],o=oldW[i],q=viewW[i],da=w.angle-o.angle;
   q.angle=o.angle+k*(Math.abs(da)>Math.PI?Math.atan2(Math.sin(da),Math.cos(da)):da);basis(q,o,w,k);}
  for(const a of values)gear[a]=blend(oldGear[a],Number(car.gear[a])||0,k);return render;
 }
 function sync(){beforeStep();return sample(1);}sync();
 return {view,beforeStep,sample,sync,pose:()=>render,get alpha(){return alpha;},get clock(){return displayClock;}};
}
