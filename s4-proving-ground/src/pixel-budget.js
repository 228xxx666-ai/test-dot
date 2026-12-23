// DPR is a GPU budget, not a frame-time budget. A slow solver, GC, an
// inactive browser tab or a parked CPU must never make the driver's view blur.
export function createPixelBudget(enabled=false) {
 let adaptive=enabled===true, scale=1, gpu=null, avg=0, n=0, gap=0;
 return {
  get scale(){return scale;},get gpuMs(){return gpu;},get adaptive(){return adaptive;},
  setAdaptive(on){adaptive=on===true;scale=1;gpu=null;avg=0;n=0;gap=0;},
  // Called at 1/8 frame cadence. Null means "no trustworthy GPU time".
  sample(ms,frameMs) {
   if(!adaptive||!Number.isFinite(ms)||ms<0||ms>600||!Number.isFinite(frameMs))return false;
   gpu=ms;avg=n===0?ms:avg*.74+ms*.26;n++;
   if(gap>0){gap--;return false;}if(n<9)return false;
   // Check both fill time and a missed frame budget. CPU-only slowdown
   // cannot cause a reduction. Ease back to the original DPR when affordable.
   const next=avg>29&&frameMs>33?Math.max(.65,scale-.10):avg<15?Math.min(1,scale+.05):scale;
   if(Math.abs(next-scale)<1e-6)return false;scale=next;gap=10;return true;
  }
 };
}
// At most one asynchronous GPU query can be outstanding, never read back a
// result synchronously. Disjoint timestamps and unsupported devices are inert.
export function createGpuTimer(renderer) {
 const gl=renderer.getContext();let ext=null,q=null,active=false,ticks=0;
 try{ext=gl.getExtension('EXT_disjoint_timer_query_webgl2');}catch{}
 const clear=()=>{if(q){gl.deleteQuery(q);q=null;}active=false;};
 return {
  start(){if(!ext||active)return null;let result=null;
   if(q){if(gl.getParameter(ext.GPU_DISJOINT_EXT)){clear();return null;}
    if(!gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE))return null;
    result=gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6;clear();}
   if(++ticks%8===0&&!gl.getParameter(ext.GPU_DISJOINT_EXT)){
    q=gl.createQuery();if(q){gl.beginQuery(ext.TIME_ELAPSED_EXT,q);active=true;}}
   return result;
  },
  end(){if(active){gl.endQuery(ext.TIME_ELAPSED_EXT);active=false;}},
  dispose(){if(active)gl.endQuery(ext.TIME_ELAPSED_EXT);clear();},
  get supported(){return !!ext;}
 };
}
