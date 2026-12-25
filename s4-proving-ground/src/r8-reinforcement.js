// Inter-car contact skin for stamped *material*. R5 added nodes & load paths to
// the bumper reinforcements, locally boxed crash mounts and inner aprons, but
// the older contact triangulation covered the floor, firewall and roof only.
// A newly exposed beam behind a torn cover must not become a sieve. No surface
// across the grille window, passenger/engine/boot volume or suspension travel.
// Coordinates and the three supporting weld/edge records stay live; this mesh
// never consults a rest pose, a vehicle box or the visual body registration.
export function reinforcementFaces(sim){
 const s=sim.sections;if(!s?.bumperCells||!s?.optical||!s?.rings)return [];
 const n=sim.nodes.length,key=(a,b)=>Math.min(a,b)*n+Math.max(a,b),edges=new Map();
 for(const b of sim.beams){if(b.kind!=='skeleton'||b.part!=='chassis')continue;
  const k=key(b.a,b.b),old=edges.get(k);if(!old)edges.set(k,b);
  else{const strip=old.strip??[old];strip.push(b);edges.set(k,{strip,get broken(){return strip.every(e=>e.broken);}});}
 }
 const result=[];
 function skin(a,b,c,area){const e1=edges.get(key(a,b)),e2=edges.get(key(a,c)),e3=edges.get(key(b,c));
  // A non-existent diagonal is not a permanent invisible plate. All three
  // strips are required with this explicit triangulation.
  if(!e1||!e2||!e3)throw new Error('Unsupported '+area+' contact weld: '+[a,b,c]);
  result.push({a:sim.nodes[a],b:sim.nodes[b],c:sim.nodes[c],e1,e2,e3,pane:null,area});
 }
 for(let end=0;end<2;end++){
  const ring=s.rings[end?10:0],[center,header]=s.barCenter[end];
  for(let side=0;side<2;side++){
   const bar=s.bridge[end][side],[outerHigh,outerLow]=s.bumperCells[end][side],A=s.optical[end][side][0];
   skin(center,bar,ring[side],'bar lip');skin(center,header,bar,'bar web');
   skin(bar,outerLow,outerHigh,'receiver');skin(bar,outerLow,ring[side],'receiver');
   skin(bar,outerHigh,ring[side+2],'receiver');skin(bar,ring[side],ring[side+2],'rail end');
   skin(bar,A,ring[side+2],'apron flange');
  }
 }
 // Short end sections of each load-bearing inner apron. Do not span the
 // passenger doors, or cap an entire wheel opening with a chassis polygon.
 for(const j of [1,10])for(let side=0;side<2;side++){
  const a=s.rings[j-1],b=s.rings[j];
  skin(a[side],b[side],b[side+2],'inner apron');skin(a[side],b[side+2],a[side+2],'inner apron');
 }
 return result;
}
