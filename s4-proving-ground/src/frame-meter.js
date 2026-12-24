// A local opt-in diagnostic for the device actually playing. No requests,
// storage, identifiers or upload; retains only the current one-second bucket.
export function createFrameMeter(paint){
 let wall=0,frames=0,physics=0,ticks=0,model=0,total=0;
 let last=null;
 function clear(){wall=frames=physics=ticks=model=total=0;}
 return {reset:clear,sample(ms,physicsMs,modelMs,n,scale,running){
  if(!running||ms<=0||!Number.isFinite(ms)){clear();return;}
  wall+=ms;frames++;physics+=physicsMs;model+=modelMs;ticks+=n;total+=n/120*1000;
  if(wall<1000)return;
  last={fps:1000*frames/wall,physicsMsPerTick:ticks?physics/ticks:0,modelMsPerFrame:model/frames,simSecondsPerWallSecond:total/wall,pixelScale:scale};
  paint?.(last);clear();
 },get value(){return last;}};
}
export function attachFrameMeter(){
 const badge=document.createElement('output');badge.id='s4-fps';badge.setAttribute('aria-live','off');badge.title='One-second local frame measurement · no data sent';
 Object.assign(badge.style,{position:'fixed',zIndex:'8',left:'50%',bottom:'max(6px, env(safe-area-inset-bottom))',transform:'translateX(-50%)',pointerEvents:'none',padding:'3px 8px',borderRadius:'4px',color:'#f4fbf7',background:'#18231edd',font:'600 10px/1.35 ui-monospace, monospace',whiteSpace:'nowrap'});
 badge.textContent='FPS · ready';document.body.appendChild(badge);
 return createFrameMeter(s=>{badge.textContent=s.fps.toFixed(1)+' FPS · '+Math.round(s.pixelScale*100)+'% scale · '+s.physicsMsPerTick.toFixed(1)+' ms/tick · sim '+s.simSecondsPerWallSecond.toFixed(2)+'×';});
}
