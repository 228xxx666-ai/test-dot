/** Instrumented production Suspension bay, no injected velocity, pose, forces or steering.
 * Start in FWD Touring, let actual tyre contact settle, then use an ordinary sustained
 * throttle at the unmodified track. Report each wheel versus its own deformed tower;
 * vehicle heave and pitch aren't mistaken for suspension travel. `--root` supports A/B. */
import {fileURLToPath,pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url)),dt=1/120,deg=180/Math.PI;
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length,p95=a=>a.toSorted((x,y)=>x-y)[Math.floor((a.length-1)*.95)];
export async function inspectSuspension(dir=root,throttle=.6){
 const api=k=>import(pathToFileURL(resolve(dir,'src/'+k+'.js'))),[{createVehicle},{createWorld,stationStart},{createPedals}]=await Promise.all(['vehicle','world','pedals'].map(api));
 const world=createWorld(),c=createVehicle({...stationStart(1),y:.002,world}),ww=c.gear.wheels,pa=createPedals();
 const tick=raw=>{const p=c.pose(),v=p.velocity;c.step(dt,pa.update(dt,raw,c.gear.forwardSpeed,c.gear.gear,Math.hypot(v.x,v.z)));};
 for(let t=0;t<240;t++)tick({});
 const rest=ww.map(w=>w.travel),M={displacement:[],rate:[],load:[],lateral:[],toe:[],camber:[],speed:[],heave:[]},unloaded=ww.map(()=>0),longest=ww.map(()=>0),released=ww.map(()=>0),peak=ww.map(()=>0),phase=[],ground=ww.map(()=>0);let lastY=c.pose().velocity.y,n=0,all=0;
 function pos(w,p){const v=w.center;return (v.x-p.x)*p.right.x+(v.y-p.y)*p.right.y+(v.z-p.z)*p.right.z;}
 const startX=ww.map(w=>pos(w,c.pose()));
 while(all++<1800&&c.pose().z> -4.5){tick({throttle});let p=c.pose(),v=p.velocity,active=p.z<32&&p.z>2;if(active){n++;M.speed.push(Math.hypot(v.x,v.z)*3.6);M.heave.push(Math.abs(v.y-lastY)/dt);}
  for(const [i,w] of ww.entries()){const h=w.center,top=c.sim.nodes[w.anchor],u=w.strutAxis;
    if(active){const dy=w.travel-rest[i],speed=(h.vx-top.vx)*u.x+(h.vy-top.vy)*u.y+(h.vz-top.vz)*u.z;
      M.displacement.push(1000*Math.abs(dy));M.rate.push(Math.abs(speed));M.lateral.push(1000*Math.abs(pos(w,p)-startX[i]));M.camber.push(deg*Math.abs(Math.asin(Math.min(1,Math.max(-1,w.right.x*p.up.x+w.right.y*p.up.y+w.right.z*p.up.z)))));
      M.toe.push(deg*Math.abs(Math.atan2(w.forward.x*p.right.x+w.forward.y*p.right.y+w.forward.z*p.right.z,w.forward.x*p.forward.x+w.forward.y*p.forward.y+w.forward.z*p.forward.z)));
      M.load.push(w.roadLoad);ground[i]+=+(w.roadLoad>50);if(w.roadLoad<100){unloaded[i]++;longest[i]=Math.max(longest[i],++released[i]);}else released[i]=0;peak[i]=Math.max(peak[i],Math.abs(dy));}}
   lastY=v.y;
 }
 const compact=xs=>({mean:mean(xs),p95:p95(xs),max:Math.max(...xs)});
 return{throttle,n,entryKmh:M.speed[0],exitKmh:M.speed.at(-1),travelMm:compact(M.displacement),springSpeedMps:compact(M.rate),lateralMm:compact(M.lateral),toeDeg:compact(M.toe),camberDeg:compact(M.camber),verticalAccelMps2:compact(M.heave),wheelTravelMm:peak.map(v=>v*1000),lightFraction:unloaded.reduce((a,b)=>a+b)/4/n,lightTimeS:Math.max(...longest)*dt,groundedFraction:ground.map(x=>x/n),guard:c.sim.stats().guardHits,broken:c.sim.stats().broken,tyresLost:ww.filter(w=>w.detached||w.punctured).length};
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){for(const x of (process.argv[3]||'.35,.6,1').split(','))console.log(JSON.stringify(await inspectSuspension(process.argv[2]||root,+x)));}
