/** Per-part telemetry, never a global health value painted onto every panel.
 * Plastic strain (not current elastic deflection), failed connectors, wheel
 * condition and actual glazing transitions are the only damage sources.
 */
const sides={FL:'Front left',FR:'Front right',RL:'Rear left',RR:'Rear right'};
export const PART_NAMES={chassis:'Frame',hood:'Hood',trunk:'Trunk',engine:'Engine',frontBumper:'Front bumper',rearBumper:'Rear bumper',mirrorL:'Left mirror',mirrorR:'Right mirror',glassFront:'Windshield',glassRear:'Rear window'};
for(const [k,s] of Object.entries(sides))for(const [p,n] of Object.entries({door:'door',fender:'fender',wheel:'wheel',lamp:'light',glass:'window'}))PART_NAMES[p+k]=s+' '+n;
const gp={front:'glassFront',rear:'glassRear',FL:'glassFL',FR:'glassFR',RL:'glassRL',RR:'glassRR'};
const clamp=x=>Math.min(1,Math.max(0,x));
export function createDamageMap(sim,gear,glass){
 const gr=new Map();for(const [id,p] of Object.entries(sim.parts))if(PART_NAMES[id])gr.set(id,{part:p,metal:[],folds:[]});
 for(const b of sim.beams)if(b.kind!=='stop'&&b.kind!=='seat')gr.get(b.part)?.metal.push(b);
 for(const q of sim.folds||[])gr.get(q.part)?.folds.push(q);
 let count=0,last=new Map(),events=[];const log=(clock,text,level,part)=>{events.push({id:++count,clock,text,level,part});if(events.length>12)events.shift();};
 function reset(){last=new Map();events=[];count=0;log(0,'Vehicle reset','info',null);}
 function read(clock){const map={};for(const [id,g] of gr){let local=0,broken=0,affected=0,peak=0,high=0;
  for(const b of g.metal){if(b.broken){++broken;continue;}if(!b.yielded)continue;
   const strain=Math.abs(b.plastic||b.rest-b.original)/Math.max(.025,b.original);if(strain<.002)continue;++affected;local+=strain;if(strain>peak){high=peak;peak=strain;}else if(strain>high)high=strain;}
  let crease=0;for(const f of g.folds){if(f.yielded&&Math.abs(f.plastic)>.002)crease=Math.max(crease,Math.abs(f.plastic)/.16);}
  const total=Math.max(1,g.metal.length),level=clamp(Math.max(.68*(peak+high)*1.25,2.4*local/total,crease*.54,broken?Math.min(.9,.12+2*broken/total):0));
  map[id]={damage:g.part.detached?1:level,detached:!!g.part.detached,broken,plastified:affected};
 }
 for(const w of gear.wheels||[])map['wheel'+w.key]={damage:w.detached?1:clamp(Math.max(w.punctured?.80:0,w.axleDamage||0,w.sidewallDamage||0)),detached:!!w.detached,punctured:!!w.punctured};
 for(const [k,id] of Object.entries(gp)){const p=glass.panes[k],a=map[id]||{damage:0,detached:false};a.stage=p.stage;a.open=p.open;
  a.damage=Math.max(a.damage,[0,.36,.78,1][p.stage]||0);map[id]=a;}
 const deformed=[],lost=[],cracked=[];for(const [id,a] of Object.entries(map)){const old=last.get(id)||{};
  if(a.detached&&!old.detached)lost.push(id);
  if(a.stage>0&&a.stage>(old.stage||0))cracked.push([id,a.open?'open':a.stage===2?'fractured':'cracked']);
  if(a.damage>.14&&!(old.max>.14)&&!a.detached&&!(a.stage>0))deformed.push([id,a.damage]);
  last.set(id,{max:Math.max(old.max||0,a.damage),stage:a.stage||0,detached:a.detached});
 }
 deformed.sort((a,b)=>b[1]-a[1]);for(const [id] of deformed.slice(0,2))log(clock,PART_NAMES[id]+' deformed','damage',id);
 for(const [id,kind] of cracked){const word=kind==='open'?(id==='glassFront'?'released':'shattered'):kind;log(clock,PART_NAMES[id]+' '+word,kind==='open'?'critical':'damage',id);}
 for(const id of lost)if(!cracked.some(([g])=>g===id))log(clock,PART_NAMES[id]+' detached','critical',id);
 return {partDamage:map,statusEvents:events.map(e=>({...e}))};}
 reset();return {read,reset};
}
