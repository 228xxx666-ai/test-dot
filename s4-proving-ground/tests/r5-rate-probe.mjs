/** Laboratory sensitivity only. Production source is neither edited nor imported
 * from a mutable temporary URL: both branches start from one copied snapshot.
 * node tests/r5-rate-probe.mjs [10 75 110 200] -> JSON on stdout.
 * This is not a performance assertion or a physical validation against a real car. */
import {mkdtemp,cp,copyFile,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';import {join} from 'node:path';import {pathToFileURL,fileURLToPath} from 'node:url';import {createHash} from 'node:crypto';
const source=fileURLToPath(new URL('../',import.meta.url)),tmp=await mkdtemp(join(tmpdir(),'s4-rate-probe-'));
async function mod(file,pairs){let s=await readFile(file,'utf8');for(const [a,b] of pairs){if(!s.includes(a))throw Error('Rate probe: changed solver; re-audit '+a);s=s.replace(a,b);}await writeFile(file,s);}
const speed=(ns)=>{let m=0,p=0;for(const n of ns){m+=n.mass;p+=n.mass*n.vz;}return p*3.6/m;};
try{
 const root=join(tmp,'nominal'),fine=join(tmp,'halfstep');await cp(join(source,'src'),join(root,'src'),{recursive:true});await copyFile(join(source,'package.json'),join(root,'package.json'));await cp(root,fine,{recursive:true});
 // Hold the original diagonal stiffness and damping budgets, not just EA.
 // Materials, geometry, masses, terrain, CCD, controls and restitution are unchanged.
 await mod(join(fine,'src','structure.js'),[['STRUCTURE_HZ=960','STRUCTURE_HZ=1920'],['const kb=.76/(H*H),cb=.27/H','const kb=.76*960*960,cb=.27*960'],['.35/(H*H*im)','.35*960*960/im'],['.22/(H*H*im)','.22*960*960/im'],['Math.sign(dh)*over*.52','Math.sign(dh)*over*(1-Math.sqrt(1-.52))'],['(steps&7)===0&&sim.onGlassStep)sim.onGlassStep(8*H','(steps&15)===0&&sim.onGlassStep)sim.onGlassStep(16*H']]);
 await mod(join(fine,'src','part-contacts.js'),[['ROAD_TICKS=8, IMPACT_TICKS=4','ROAD_TICKS=16, IMPACT_TICKS=8']]);
 const argv=process.argv.slice(2),projections=argv.includes('--projections'),values=argv.filter(x=>x!=='--projections'),speeds=values.length?values.map(Number):[10,75,110,200],out=[];let ref=[];
 for(const [i,p] of [root,fine].entries()){
  const {createVehicle}=await import(pathToFileURL(join(p,'src','vehicle.js')));for(const v of speeds){
   const c=createVehicle({x:0,z:0}),s=c.sim;for(let k=0;k<90;k++)c.step(1/120,{brake:.68});
   const coeff=s.beams.map(b=>[b.stiffness,b.damping]).concat(s.sockets.map(q=>[q.k,q.c]),s.folds.map(q=>[q.k,q.damping]));
   if(!ref.length)ref=coeff;const maxRelativeConditionDiff=Math.max(...coeff.flatMap((p,j)=>p.map((x,k)=>Math.abs(x-ref[j][k])/Math.max(1,Math.abs(ref[j][k])))));
   if(maxRelativeConditionDiff>1e-12||coeff.length!==ref.length)throw Error('Differing conditioned element coefficients.');
   const vf=-v/3.6;s.setVelocity(0,0,vf);for(const w of c.gear.wheels){const omega=-vf/.308;w.omega=omega;for(const e of w.states){const n=e.n;n.vy+=omega*(n.z-w.center.z);n.vz-=omega*(n.y-w.center.y);}}
   const before=c.physicsEnergyBaseline({projections});let reboundKmh=0;for(let j=0;j<180;j++){c.step(1/120,{});reboundKmh=Math.max(reboundKmh,speed(s.nodes));}
   const e=c.physicsEnergy(),g=s.stats();out.push({hz:s.hz,frequencyFactor:1+i,kmh:v,seconds:1.5,maxRelativeConditionDiff,K0J:before.kineticJ,
    K1J:e.kineticJ,bulkReboundKmh:reboundKmh,plasticJ:e.plasticJ,fractureJ:e.fractureJ,peakProjectionM:e.projectionMaxM,elasticJ:e.elasticJ,beamDampingJ:e.beamDampingJ,selfProjectionWorkJ:e.selfProjectionWorkJ,worldProjectionWorkJ:e.worldProjectionWorkJ,forceDriftMismatchJ:e.forceDriftMismatchJ,
    wallAndGroundNormalJ:e.contactNormalLossJ,worldFrictionJ:e.contactFrictionLossJ,selfContactLossJ:e.selfContactLossJ,externalWorkJ:e.externalWorkJ,
    residualJ:e.balanceResidualJ,residualPctK0:100*e.balanceResidualJ/before.kineticJ,kineticClosureJ:e.kineticClosureJ,guardWorkJ:e.guardWorkJ,guards:g.guardHits,guardByPart:g.guardByPart,maxGuardSpeedMps:g.maxGuardSpeedMps});
  }
 }
 const sourceSHA256={};async function hashGraph(name){
  if(sourceSHA256[name])return;const file=await readFile(join(root,'src',name),'utf8');sourceSHA256[name]=createHash('sha256').update(file).digest('hex');
  for(const m of file.matchAll(/from ['"]\.\/([^'"]+\.js)['"]/g))await hashGraph(m[1]);
 }
 await hashGraph('vehicle.js');const solverGraphSHA256=createHash('sha256').update(Object.keys(sourceSHA256).sort().map(k=>k+':'+sourceSHA256[k]).join('\n')).digest('hex');
 const sh=await readFile(join(root,'src','structure.js'));console.log(JSON.stringify({solverGraphSHA256,sourceSHA256,nodeVersion:process.version,fixture:'same finite world barrier, 1.5s, rolling launch after 0.75s settle, 120 Hz output',sourceStructureSHA256:createHash('sha256').update(sh).digest('hex'),projections,rows:out},null,2));
}finally{await rm(tmp,{recursive:true,force:true});}
