/** Optional and intentionally expensive. Test-only engine copies; never rewrites src.
 * e.g. node tests/r5-contact-ab.mjs --profiles=base,progressive --cases=75:offset,75:front,110:front
 * Output signed residual and pre-correction contact depths from production-world crash fixtures. */
import {cp,mkdtemp,readFile,writeFile,rm,copyFile} from 'node:fs/promises';import {join} from 'node:path';import {tmpdir} from 'node:os';import {fileURLToPath} from 'node:url';
import {platform,crash} from './r5-lab.mjs';import {createHash} from 'node:crypto';
const game=fileURLToPath(new URL('../',import.meta.url)),tmp=await mkdtemp(join(tmpdir(),'s4-coupled-contact-'));
const option=(prefix,fallback)=>process.argv.slice(2).find(a=>a.startsWith('--'+prefix+'='))?.split('=')[1]||fallback;
const profiles=option('profiles','base,bounded,adaptive,progressive,progressive2').split(','),cases=option('cases','10:front,30:front,75:front,110:front,200:front,75:offset,50:side,50:rear').split(',').map(k=>k.split(':')),out=[];
const chosen='Math.min(.035,h.crossDepth,.5*SKIN+.30*Math.max(0,h.crossDepth-SKIN))*.78/inv';
function change(s,a,b){if(!s.includes(a))throw Error('Source changed; update comparison rather than silently skipping patch: '+a);return s.replace(a,b);}
try{
 const original=join(tmp,'snapshot');await cp(join(game,'src'),join(original,'src'),{recursive:true});await copyFile(join(game,'package.json'),join(original,'package.json'));
 const before=await readFile(join(original,'src','part-contacts.js'),'utf8');
 for(const profile of profiles){
  if(!['base','bounded','adaptive','progressive','progressive2'].includes(profile))throw Error('Unknown reference variant');
  const root=join(tmp,profile);await cp(original,root,{recursive:true});const f=join(root,'src','part-contacts.js');let s=before;
  if(profile==='base')s=change(s,chosen,'Math.min(.035,h.crossDepth+.001)*.78/inv');
  if(profile==='bounded')s=change(s,chosen,'Math.min(.5*SKIN,h.crossDepth)*.78/inv');
  if(profile==='progressive2')s=change(s,'IMPACT_TICKS=4','IMPACT_TICKS=2');
  if(profile==='adaptive'){
   // An experimentally rejected candidate: use full correction when that move
   // does not increase the actual local potential; otherwise use half a skin.
   const i=s.indexOf(' if(h.crossDepth>.001){'),j=s.indexOf(' return j;',i);if(i<0||j<0)throw Error('Cannot locate split-coordinate operation');
   s=s.slice(0,i)+` if(h.crossDepth>.001){const proj=h.projectionLedger,lim=h.constraintEnergy,big=Math.min(.035,h.crossDepth+.001),small=Math.min(.5*SKIN,h.crossDepth);
    const move=d=>{const f=d*.78/inv,x=nx*f,y=ny*f,z=nz*f;
     p.x+=p.invMass*x;p.y+=p.invMass*y;p.z+=p.invMass*z;a.x-=ia*x;a.y-=ia*y;a.z-=ia*z;b.x-=ib*x;b.y-=ib*y;b.z-=ib*z;c.x-=ic*x;c.y-=ic*y;c.z-=ic*z;};
    if(big>small&&lim){lim.prepareLocal();lim.beforeProjection(p,a,b,c);const o=[p.x,p.y,p.z,a.x,a.y,a.z,b.x,b.y,b.z,c.x,c.y,c.z];move(big);
     if(lim.deltaLocal()>0){[p.x,p.y,p.z,a.x,a.y,a.z,b.x,b.y,b.z,c.x,c.y,c.z]=o;move(small);}if(proj)proj.afterProjection('selfProjectionWorkJ');}
    else{if(proj)proj.beforeProjection(p,a,b,c);move(big);if(proj)proj.afterProjection('selfProjectionWorkJ');}
   }
`+s.slice(j);
   s=change(s,'if(best){hit.projectionLedger=', 'if(best){hit.constraintEnergy=sim.energy;hit.projectionLedger=');
   const p=join(root,'src','r5-energy.js'),energy=await readFile(p,'utf8');await writeFile(p,change(energy,'beforeProjection,afterProjection};','beforeProjection,afterProjection,prepareLocal:indices,deltaLocal:()=>localPotential()-pre};'));
  }
  await writeFile(f,s);const E=await platform(root),create=E.createVehicle;let tracked;E.createVehicle=x=>{const c=create(x);tracked??=c;return c;};
  for(const [v,mode] of cases){
   tracked=null;const r=crash(E,+v,mode,{deep:true}),e=r.energy.finalLedger,t=tracked.contacts.stats();out.push({profile,kmh:+v,mode,guards:r.stats.guards,
    residualPctK0:100*e.balanceResidualJ/r.energy.nodeEntryJ,connectedCarReboundKmh:r.peak.connectedCarReboundKmh,
    crossingSamples:t.crossingSamples,crossingRmsMm:1000*t.crossingRmsM,crossingMaxMm:1000*t.crossingMaxM,over20mm:t.crossing20mm,over60mm:t.crossing60mm,selfProjectionWorkJ:e.selfProjectionWorkJ});
  }
 }
 console.log(JSON.stringify({referencePartContactsSHA256:createHash('sha256').update(before).digest('hex'),rows:out},null,2));
}finally{await rm(tmp,{recursive:true,force:true});}
