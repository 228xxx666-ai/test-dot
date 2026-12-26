// Fixed equipment carried by the deforming body. This is the fictional S4's
// original mass inventory (no BeamNG vehicle data). Each allocation changes
// the inertia of live material nodes; no ballast body or post-spawn weight.
export function distributeBodyMass(sim,totalBodyGroupKg){
 const p=sim.parts.chassis,n=sim.nodes,{rings:r,tunnel:t}=sim.sections;
 const lower=(j)=>r[j].slice(0,2),upper=(j)=>r[j].slice(2);
 const groups=[
  // Aggregate engine cradle/attachments and fixed chassis-side components.
  ['front subframe and fitted hardware',43.2,[...lower(2),...lower(3)]],
  ['rear subframe and fitted hardware',25.6,[...lower(7),...lower(8)]],
  ['seat rails and cushions',49.6,[...lower(4),...lower(5),...lower(6),...upper(5),...upper(6),...t[2],...t[3]]],
  ['tank, fuel and its supports',34.4,[...t[4],...t[5],...lower(7),...lower(8)]],
  ['cowl, HVAC, pedal box and column',22.4,[...lower(3),...t[1],...upper(4)]],
  ['battery/tray and engine-bay ancillaries',14.4,[...lower(2),...t[0]]],
 ];
 // Preserve the existing mass of the calibrated bumper assemblies, apron strips
 // and boot/crash-box ends. Equipment carried between the inner fenders is
 // distributed onto its actual receiving sections instead of every endpoint.
 const boundary=1.38;
 const amass=p.mass,original=(id)=>n[id].mass*(totalBodyGroupKg/amass);
 const invariant=p.nodes.filter(id=>Math.abs(n[id].rz)>boundary),inner=p.nodes.filter(id=>Math.abs(n[id].rz)<=boundary);
 const outerMass=invariant.reduce((a,id)=>a+original(id),0),innerMass=totalBodyGroupKg-outerMass;
 const explicit=groups.reduce((a,g)=>a+g[1],0),inventory={'distributed shell, trim and carried systems':totalBodyGroupKg-explicit};
 for(const id of invariant)n[id].mass=original(id);
 for(const id of inner)n[id].mass=original(id)*(1-explicit/innerMass);
 for(const [name,kg,ids] of groups){inventory[name]=kg;for(const id of ids)n[id].mass+=kg/ids.length;}
 p.mass=0;for(const i of p.nodes){const q=n[i];p.mass+=q.mass;q.invMass=1/q.mass;}
 sim.bodyMassInventory=Object.freeze(inventory);
}
