/**
 * Locally tuned demonstration surfaces; not measured tyre data, and not
 * copied from any game's groundmodels.json. m/s for Stribeck transition,
 * metres for relaxation length in running-gear. Sources of the principle:
 * https://documentation.beamng.com/modding/levels/level_formats/groundmodels/
 * https://documentation.beamng.com/modding/vehicle/sections/wheels/
 * Dry/wet are distinct hard contact laws. Gravel and grass add rolling loss
 * and shear compliance; no deformable soil or hydrodynamic aquaplaning solver.
 */
const make=(id,label,muStatic,muSlide,stribeck,stribeckExp,rolling,roughness,shear)=>
  Object.freeze({id,label,muStatic,muSlide,stribeck,stribeckExp,rolling,roughness,shear});
export const SURFACES=Object.freeze({
  dry:make('dry','Dry asphalt',1.07,.84,2.1,1.8,.009,.025,1.0),
  wet:make('wet','Wet asphalt',.79,.565,1.36,1.65,.011,.035,.80),
  gravel:make('gravel','Gravel',.675,.505,.96,1.45,.031,.61,.56),
  grass:make('grass','Grass',.47,.315,.74,1.35,.043,.80,.42)
});
export function surfaceOf(world,x,z){
  const found=world?.surface?.(x,z);return found?.muStatic>0?found:typeof found==='string'?(SURFACES[found]||SURFACES.dry):SURFACES.dry;
}
