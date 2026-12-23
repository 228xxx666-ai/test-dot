/** Reproducible, flat signed-speed diagnostics. Run: node tests/drive-surfaces.bench.mjs [other source tree]. */
import {pathToFileURL} from 'node:url';import path from 'node:path';import {fileURLToPath} from 'node:url';
const root=process.argv[2]||fileURLToPath(new URL('../',import.meta.url));
const {createStructure}=await import(pathToFileURL(path.resolve(root,'src/structure.js')));
const {createRunningGear}=await import(pathToFileURL(path.resolve(root,'src/running-gear.js')));
let surfaceSet;try{surfaceSet=(await import(pathToFileURL(path.resolve(root,'src/surfaces.js')))).SURFACES;}catch{}
const H=1/960,unit={x:0,y:1,z:0};
function rig(kind='dry'){const s=createStructure(),g=createRunningGear(s),W={height:()=>0,normal:()=>unit,grip:()=>({dry:1,wet:.72,gravel:.61,grass:.45})[kind]};
 if(surfaceSet)W.surface=()=>surfaceSet[kind];
 const advance=(t,input={},fn=null)=>{for(let i=0;i<Math.round(t/H);i++)s.step(H,W,(_s,h,w)=>{g.step(h,input,w);fn?.(i);});};
 advance(1.7);return{s,g,advance,W};}
function prime(r,v){for(const n of r.s.nodes)n.vz-=v;
 for(const w of r.g.wheels){w.omega=v/.30;for(let row=0;row<2;row++)for(let j=0;j<w.tread[row].length;j++){
 const i=w.tread[row][j],a=j*Math.PI*2/w.tread[row].length+w.angle,n=r.s.nodes[i];n.vz-=w.omega*.288*Math.cos(a);n.vy-=w.omega*.288*Math.sin(a);
 } } }
const avg=a=>a.reduce((s,x)=>s+x,0)/a.length;
const sd=a=>{let m=avg(a);return Math.sqrt(avg(a.map(x=>(x-m)**2)));};
const rms=a=>Math.sqrt(avg(a.map(x=>x*x)));
const round=o=>Object.fromEntries(Object.entries(o).map(([k,v])=>[k,typeof v==='number'?+v.toFixed(5):v]));
function straight(){
 const r=rig();prime(r,19);r.s.parts.engine.detached=true;
 r.advance(.23);let vb=[],vhub=[],load=[],ay=[],ax=[],slip=[],speed=[],ang=[],prev;
 r.advance(.85,{},i=>{const p=r.s.pose(),w=r.g.wheels[0];vb.push(p.velocity.y);vhub.push(w.center.vy);load.push(w.load);
 slip.push(w.slip);speed.push(r.g.forwardSpeed);ang.push(Math.abs(w.omega));if(i%8===0){const z=r.g.forwardSpeed,y=p.velocity.y;if(prev){ax.push((z-prev.z)/(8*H));ay.push((y-prev.y)/(8*H));}prev={y,z};}});
 return round({meanMps:avg(speed),coastDecelMps2:(speed[0]-speed.at(-1))/.85,loadCV:sd(load)/avg(load),
  hubVyRms:rms(vhub),bodyVyRms:rms(vb),bodyVerticalAccelSd120:sd(ay),bodyLongAccelSd120:sd(ax),patchSlip:avg(slip),wheelOmega:avg(ang),guards:r.s.stats().guardHits});}
function terminal(){let r=rig(),vs={};const input={throttle:1};r.advance(40,input,i=>{if(i%9600===9599)vs['at'+Math.round((i+1)/960)]=r.g.speedKmh;});return round({...vs,rpm:r.g.rpm,gear:r.g.gear,guards:r.s.stats().guardHits});}
function brake(kind){const r=rig(kind);prime(r,13.89);let distance=0,t=0;
 for(;t<12;t+=1/120){let z=r.s.pose().z;r.advance(1/120,{brake:1});distance+=Math.abs(r.s.pose().z-z);if(t>.20&&Math.abs(r.g.forwardSpeed)<.275)break;}
 return round({m:distance,t,guards:r.s.stats().guardHits});}
function curve(kind){const r=rig(kind);prime(r,13.89);r.g.gear=3;r.g.engineOmega=13.89/.30*1.41*4.1;r.g.rpm=r.g.engineOmega*60/(2*Math.PI);
 let slip=[],sides=[],lat=[],fs=[],def=[],vel=[],omega=[],prev;
 for(let i=0;i<960*4;i++){const a={steer:.20*Math.min(1,i/700),throttle:Math.max(0,Math.min(1,.33+(13.89-r.g.forwardSpeed)*.7))};
  r.advance(H,a,()=>{const p=r.s.pose(),v=p.velocity,l=v.x*p.right.x+v.z*p.right.z,fwd=v.x*p.forward.x+v.z*p.forward.z;
    if(i>1600){slip.push((r.g.wheels[2].slip+r.g.wheels[3].slip)*.5);sides.push(Math.abs(Math.atan2(l,fwd))*180/Math.PI);fs.push(fwd);def.push(r.g.wheels[0].steer);
     if(prev)lat.push(Math.abs((v.x-prev.x)*p.right.x+(v.z-prev.z)*p.right.z)/(H*9.81));omega.push(Math.max(...r.g.wheels.map(w=>Math.abs(w.omega))));}
    prev={x:v.x,z:v.z};});
 }
 return round({signedKmh:avg(fs)*3.6,rearSlipMps:avg(slip),bodySlipDeg:avg(sides),latG:avg(lat),steerDeg:avg(def)*180/Math.PI,guards:r.s.stats().guardHits});}
function weave(kind){
 const r=rig(kind);prime(r,13.89);r.g.gear=3;r.g.engineOmega=13.89/.30*1.41*4.1;r.g.rpm=r.g.engineOmega*60/(2*Math.PI);
 let last=null,inertia=.22;const response=[],rear=[],skid=[],velocity=[],front=[];
 for(let i=0;i<120*8;i++){
   const t=i/120,e=13.89-r.g.forwardSpeed;inertia=Math.max(0,Math.min(.96,inertia+e*.003));
   r.advance(1/120,{steer:.42*Math.sin(2*Math.PI*t*.35),throttle:Math.max(0,Math.min(1,inertia+e*.45))});
   const p=r.s.pose(),a=Math.atan2(p.forward.x,-p.forward.z),W=r.g.wheels;
   if(last!==null&&t>1){
    response.push(Math.atan2(Math.sin(a-last),Math.cos(a-last))*120*180/Math.PI);velocity.push(r.g.speedKmh);
    for(const w of W.slice(2)){const c=w.center;const vr=c.vx*w.right.x+c.vy*w.right.y+c.vz*w.right.z;
     const vf=c.vx*w.forward.x+c.vy*w.forward.y+c.vz*w.forward.z;rear.push(Math.atan2(Math.abs(vr),Math.max(.5,Math.abs(vf)))*180/Math.PI);skid.push(w.skid||0);}
    front.push((W[0].steer+W[1].steer)*.5*180/Math.PI);
   }last=a;
 }
 return round({meanKmh:avg(velocity),minYawDegS:Math.min(...response),maxYawDegS:Math.max(...response),
    rearSlipAnglePeakDeg:Math.max(...rear),skidPeak:Math.max(...skid),frontSteerPeakDeg:Math.max(...front),guards:r.s.stats().guardHits});
}
if(pathToFileURL(path.resolve(process.argv[1]||'.')).href===import.meta.url){
 const K=['dry','wet','gravel','grass'],sample=fn=>Object.fromEntries(K.map(s=>[s,fn(s)]));
 console.log(JSON.stringify({straight:straight(),acceleration:terminal(),brake:sample(brake),curve:sample(curve),slalom:sample(weave)},null,2));
}
