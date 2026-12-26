// Adapt the existing underfloor pipe and silencer into finite-mass hardware.
// SI units. This is a reduced eight-ring pipe/rubber hanger model, not an
// acoustic or CFD model. No linkage to speed, impact triggers or a world pose.
const rings=[
  [.20,.262,-1.30,.034,.032,1.10], [.19,.205,-.74,.036,.034,1.25],
  [.16,.186,-.05,.034,.032,1.20], [.15,.187,.56,.035,.032,1.15],
  [.28,.204,1.26,.035,.034,1.20], [.41,.233,1.65,.083,.061,2.50],
  [.43,.231,1.944,.086,.057,3.55], [.44,.200,2.165,.032,.030,1.05]
]; // 13 kg redistributed from the underfloor allowance, not added to vehicle.
export function addExhaust({component,addBeam,nodes,beams,parts,fold}) {
 const coords=[];
 for(const [x,y,z,rx,ry] of rings)coords.push([x-rx,.6*ry+y,z],[x+rx,.6*ry+y,z],[x,y-ry,z]);
 const p=component('exhaust',coords,13,'sheet',{
   indices:[4,10,15,19],k:.48,br:.66,yield:.13,plim:.20,creep:28,nodeRadius:.023,
   socket:()=>[2.0e4,.072,'rubber hanger'],
   link:(i,j)=>{const a=Math.floor(i/3),b=Math.floor(j/3);
     if(a===b)return 1.24;if(b-a!==1)return 0;
     return i%3===j%3?(a>=5?.88:.51):((i+1)%3===j%3?.43:0);}
 });
 const bodyMounts=p.mounts.slice();p.mass=0;
 for(let j=0;j<rings.length;j++)for(let k=0;k<3;k++){
   const n=nodes[p.nodes[3*j+k]];n.mass=rings[j][5]/3;n.invMass=1/n.mass;p.mass+=n.mass;
 }
 for(let j=1;j<rings.length-1;j++){
   const n=p.nodes;fold('exhaust',n[(j-1)*3],n[j*3],n[(j+1)*3],n[j*3+1],18500,.015,.19);
   // A closed pipe/silencer has distributed bending resistance around the
   // tube, not just along one upper seam. On our three-rail perimeter the
   // two flanks supply the remaining non-collinear signed curvature probes.
   // These are deforming material folds (finite flow/tear + damping), not
   // a pose controller or attachment to the world: detached pipe is free.
   fold('exhaust',n[(j-1)*3+2],n[j*3+2],n[(j+1)*3+2],n[j*3+1],9500,.019,.19);
   fold('exhaust',n[(j-1)*3+1],n[j*3+1],n[(j+1)*3+1],n[j*3+2],9500,.019,.19);
 }
 // Short multi-axis downpipe flex between the engine cradle and pipe. Unlike
 // a fixed pipe pivot it conveys actual velocities and can pull off the flange.
 const eng=parts.engine,front=p.nodes[1];
 const candidates=eng.nodes.map(i=>{
   const a=nodes[front],b=nodes[i];return [i,Math.hypot(a.rx-b.rx,a.ry-b.ry,a.rz-b.rz)];
 }).sort((a,b)=>a[1]-b[1]);
 const flange=[];
 for(const [i] of candidates.slice(0,3))flange.push(addBeam(front,i,{part:'exhaust',kind:'mount',
   stiffness:19000,damping:39,yieldStrain:.15,breakStrain:.60,plasticRate:32,plasticLimit:.30}));
 for(const i of flange){beams[i]._bolt=flange;beams[i].role='downpipe flex';}
 p.exhaustSupports=bodyMounts;p.exhaustFlex=flange;
 return ()=>{if(eng.detached&&!p.detached&&bodyMounts.every(i=>beams[i].broken))p.detached=true;};
}
// Closed silencer/pipe faces use the same material nodes. The four elastomer
// hangers do not add solid surfaces or hidden longitudinal collision boxes.
export function exhaustSkin(tri,quad){
 for(let j=0;j<rings.length-1;j++)for(let k=0;k<3;k++){
   const a=3*j+k,b=3*j+(k+1)%3;quad(a,b,b+3,a+3);
 }
 tri(0,2,1);const t=3*(rings.length-1);tri(t,t+1,t+2);
}
