// A bending element and an embedded tetrahedral receiver cannot bridge a tear
// after their supporting material separates. Rebuild only on an actual
// internal rupture, reset or topology change, not 960 times/s on healthy roads.
// This graph is internal material connectivity; tyre/rim DOFs and mounts
// between different pieces are deliberately not "welds" between materials.
export function createMaterialPaths(sim,releaseFold,releaseSocket) {
 let dirty=true,count=-1,nodeCount=-1,islands,changedGeometry=true;
 const {nodes,beams,folds,sockets}=sim;
 const path=(n)=>{while(islands[n]!==n){islands[n]=islands[islands[n]];n=islands[n];}return n;};
 const relevant=b=>!b._pad&&b.kind!=='stop'&&nodes[b.a].part===nodes[b.b].part;
 const key=(a,b)=>a>b?b*nodeCount+a:a*nodeCount+b;
 function refresh(){
  if(nodeCount!==nodes.length||count!==beams.length){changedGeometry=dirty=true;nodeCount=nodes.length;count=beams.length;islands=new Int32Array(nodeCount);sim.materialIslandByNode=islands;}
  if(!dirty)return;dirty=false;
  for(let i=0;i<nodeCount;i++)islands[i]=i;
  const edges=changedGeometry?new Map():null;
  for(const b of beams){
   if(!relevant(b))continue;
   if(edges){const k=key(b.a,b.b),xs=edges.get(k);if(xs)xs.push(b);else edges.set(k,[b]);}
   if(!b.broken){const a=path(b.a),c=path(b.b);if(a!==c)islands[Math.max(a,c)]=Math.min(a,c);}
  }
  for(let i=0;i<nodeCount;i++)islands[i]=path(i);
  if(edges){for(const q of folds)q.materialEdges=[[q.a,q.b],[q.b,q.c],[q.b,q.w]].map(([a,b])=>edges.get(key(a,b))).filter(Boolean);changedGeometry=false;}
  for(const q of folds){
   if(q.broken)continue;const id=islands[q.b];
   if(islands[q.a]!==id||islands[q.c]!==id||islands[q.w]!==id){releaseFold(q,'material-island-separated');continue;}
   // Only an edge actually present at assembly can be required. Multiple
   // parallel elements still carry their sheet if any member remains.
   if(q.materialEdges.some(group=>group.every(b=>b.broken)))releaseFold(q,'support-strip-torn');
  }
  for(const q of sockets)if(!q.off){const id=islands[q.base[0].id];
   if(q.base.some(p=>islands[p.id]!==id))releaseSocket(q,'receiver-material-separated');}
 }
 return {refresh,reset(){dirty=true;},tear(b){if(relevant(b))dirty=true;}};
}
