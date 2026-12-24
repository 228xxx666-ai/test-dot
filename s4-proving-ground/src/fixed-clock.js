// Fixed 120 Hz game ticks, each containing all eight 960 Hz material substeps.
// Budget only long catch-up bursts that actual measured CPU work says are costly.
// A slow display/GPU does not by itself change the rate. Rendering never gets
// a partial solver tick; neither dt nor contact frequency is adaptive.
export const CONTROL_RATE=120, CONTROL_DT=1/CONTROL_RATE;
const MAX_ADMISSION=.115,MAX_TICKS=15,MAX_DEBT=2;
const SLICE_MS=20,LONG_BURST_MS=36,TICK_MS=1000/CONTROL_RATE;
export function createFixedClock(now=()=>performance.now()){
 let fraction=0,debt=0;
 const metrics={due:0,run:0,queued:0,limited:false,limitedFrames:0,droppedTicks:0,admissionLostS:0};
 function reset(){
  // Starting/resuming/switching away from a foreground session must not replay old inputs.
  fraction=debt=0;metrics.run=metrics.due=metrics.queued=0;metrics.limited=false;
 }
 function advance(wallS,rate,run){
  metrics.run=metrics.due=0;metrics.limited=false;
  if(!(wallS>0&&Number.isFinite(wallS)&&rate>0&&Number.isFinite(rate)))return 0;
  // Keep the old 115 ms foreground admission bound. Report that truncation separately
  // from catch-up pressure. A long suspended tab is paused by the visibility handler.
  const admitted=Math.min(wallS,MAX_ADMISSION);
  metrics.admissionLostS+=(wallS-admitted)*rate;
  fraction+=admitted*rate;
  const fresh=Math.floor((fraction+1e-12)/CONTROL_DT);fraction=Math.max(0,fraction-fresh*CONTROL_DT);
  const due=debt+fresh;metrics.due=due;
  const allowed=Math.min(due,MAX_TICKS),large=allowed>=2,base=large?now():0;
  // A low-refresh device already waiting for graphics need not turn a useful
  // larger CPU slice into extra slow motion. Still bound a catch-up burst.
  const intervalMs=wallS*1000,slice=Math.min(40,Math.max(SLICE_MS,.25*intervalMs));
  let done=0;
  while(done<allowed){
   run(CONTROL_DT);done++;
   if(!large||done===allowed)continue;
   const spent=now()-base;
   // Absorb normal short GC/JIT spikes or a cheap 24/30-Hz display in full.
   // If we just spent a long slice and finishing the whole batch would be a
   // long main-thread task, yield only when physics itself is a bottleneck:
   // either it costs >= wall time per simulated tick, or it would consume
   // most of the actual display interval. Do not penalise a GPU-bound wait.
   if(spent<slice||done<2&&spent<LONG_BURST_MS)continue;
   const perTick=spent/done,projected=perTick*allowed;
   // The pre-existing foreground admission cap already limits very long stalls.
   // If the previous interval was overwhelmingly GPU/external work, do not
   // impose a second slowdown even on a relatively slow CPU.
   const share=perTick>=TICK_MS?.45:.65;
   if(projected<LONG_BURST_MS||projected<share*intervalMs)continue;
   metrics.limited=true;metrics.limitedFrames++;break;
  }
  // Recover at most two deferred *whole* ticks on a cheap later callback. Never
  // accumulate seconds of stale controls or put whole-tick debt into interpolation.
  // Time beyond the cap is not simulated; the real time ratio is shown in ?fps.
  const pending=due-done;debt=Math.min(MAX_DEBT,pending);
  metrics.run=done;metrics.queued=debt;metrics.droppedTicks+=pending-debt;return done;
 }
 return {advance,reset,metrics,get alpha(){return fraction/CONTROL_DT;}};
}
