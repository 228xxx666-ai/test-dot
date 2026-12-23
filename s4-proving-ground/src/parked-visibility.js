// R5 skins write their positions in world space, so last frame's sphere is
// unsafe while the car moves. At genuine physical sleep these buffers stop
// changing: build exact spheres once from the already-deformed vertex arrays.
// Three.js then culls EACH opaque mesh against the appropriate render camera,
// including the sun's shadow camera. Headlamps, glass/fragments, effects,
// skinned/instanced geometry and debug objects keep their own visibility.
export function createParkedVisibility(root){
 let enabled=false;const changed=[];
 return {set(parked){
  if(parked===enabled)return;enabled=parked;
  if(!parked){for(const o of changed)o.frustumCulled=false;changed.length=0;return;}
  const measured=new Set();
  root.traverse(o=>{
   if(!o.isMesh||o.isSkinnedMesh||o.isInstancedMesh||o.frustumCulled||!o.material?.isMeshStandardMaterial||o.material.transparent||o.material.displacementMap||o.morphTargetInfluences)return;
   const g=o.geometry;if(!g?.attributes.position?.count)return;
   if(!measured.has(g)){g.computeBoundingSphere();measured.add(g);}
   if(g.boundingSphere&&Number.isFinite(g.boundingSphere.radius)){o.frustumCulled=true;changed.push(o);}
  });
 }};
}
