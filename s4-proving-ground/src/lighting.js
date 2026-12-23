/**
 * Driver switches and the sedan's four independently powered lamp assemblies.
 * Brake and reverse switches read the *actual* service brake/gearbox, not the
 * key that happens to operate them. The 12 V lighting circuit is independent
 * of engine torque; there is no battery discharge or simulated wiring harness.
 */
const corners=['FL','FR','RL','RR'], modes=['off','parking','low','high'];
const BLINK_PERIOD=.70, DUTY=.50; // common flasher: 86 flashes per minute
const front=()=>({marker:false,beam:false,high:false,indicator:false});
const rear=()=>({marker:false,stop:false,reverse:false,indicator:false});
const housing=(sim,key)=>{
 const part=sim?.parts?.['lamp'+key],ids=part?.nodes||[],set=new Set(ids);
 const interior=(sim?.beams||[]).filter(b=>b.part==='lamp'+key&&b.kind==='panel'&&set.has(b.a)&&set.has(b.b));
 // Fifth physical node is the inboard rear of this assembly: wiring socket /
 // bulb carrier. A broken lens rail is not enough to cut either filament.
 const socket=ids[ids.length-1],socketLinks=interior.filter(b=>b.a===socket||b.b===socket);
 return {part,interior,socketLinks,failed:false};
};
export function createLighting(sim,gear,controls){
 const lamps={};for(const k of corners)lamps[k]=housing(sim,k);
 const state={mode:'off',turn:'off',hazard:false,phase:false,working:{FL:false,FR:false,RL:false,RR:false},
  brake:false,reverse:false,left:false,right:false,tail:false,low:false,high:false,plate:false,centerStop:false,
  on:{FL:front(),FR:front(),RL:rear(),RR:rear()}};
 let blinkTime=0,passedCam=false;
 const api={state,cycle,signal,hazards,step,repair,setMode};
 function isWorking(L){
  if(!L.part||L.part.detached||L.failed)return false;
  const links=L.interior;if(!links.length)return true;
  let broken=0,distorted=0;for(const b of links){
   if(b.broken){++broken;continue;}
   if(b.yielded&&Math.abs(b.plastic||b.rest-b.original)>.18*b.original)++distorted;
  }
  // An unplugged inboard carrier or a largely fractured/collapsed housing
  // disables only this corner. An unrelated bumper/door cannot extinguish it.
  L.failed=broken>0&&((L.socketLinks.length>0&&L.socketLinks.every(b=>b.broken))||
    broken>=Math.ceil(links.length*.6)||(broken>=2&&distorted>=3));
  return !L.failed;
 }
 function sync(){
  state.phase=(state.hazard||state.turn!=='off')&&blinkTime<BLINK_PERIOD*DUTY-1e-10;
  state.left=state.phase&&(state.hazard||state.turn==='left');
  state.right=state.phase&&(state.hazard||state.turn==='right');
  state.tail=state.mode!=='off';state.low=state.mode==='low'||state.mode==='high';state.high=state.mode==='high';
  // Switch has slight hysteresis at initial pedal travel; the parking brake
  // and simply selecting reverse are not service brake applications.
  const brake=Number(controls?.brake)||0;
  state.brake=brake>(state.brake?.015:.030);
  state.reverse=(gear?.gear??0)<0&&gear?.engineConnected!==false&&!sim?.parts?.engine?.detached;
  state.plate=state.tail&&!sim?.parts?.trunk?.detached; // plate lamp is on the physical deck lid
  state.centerStop=state.brake;                        // separate parcel-shelf lamp
  for(const k of corners){const ok=state.working[k]=isWorking(lamps[k]),o=state.on[k];
   o.marker=ok&&state.tail;o.indicator=ok&&(k[1]==='L'?state.left:state.right);
   if(k[0]==='F'){o.beam=ok&&state.low;o.high=ok&&state.high;}
   else{o.stop=ok&&state.brake;o.reverse=ok&&state.reverse;}
  }return state;
 }
 function setMode(value){if(modes.includes(value))state.mode=value;return sync();}
 function cycle(){return setMode(modes[(modes.indexOf(state.mode)+1)%modes.length]);}
 function signal(side){
  if(side!=='left'&&side!=='right'&&side!=='off')return state;
  state.turn=side===state.turn?'off':side;passedCam=false;
  // Hazards have priority. Moving the stalk underneath them records the desired
  // turn without breaking the synchronized four-corner flash.
  if(!state.hazard)blinkTime=0;return sync();
 }
 function hazards(){state.hazard=!state.hazard;blinkTime=0;passedCam=false;return sync();}
 function step(h=0){
  if(h>0&&Number.isFinite(h)){
   if(state.turn!=='off'&&!state.hazard){
    const into=(Number(gear?.steerRack)||0)*(state.turn==='right'?1:-1);
    // Mechanical cancel cam travels with the actual road-wheel rack.
    // Waiting parked, steering in the opposite direction, and a slight
    // lane-keeping correction cannot cancel an armed signal by themselves.
    if(into>.054)passedCam=true;
    else if(passedCam&&into<.015){state.turn='off';passedCam=false;}
   }
   if(state.hazard||state.turn!=='off'){
    blinkTime=(blinkTime+h)%BLINK_PERIOD;
    if(BLINK_PERIOD-blinkTime<1e-9)blinkTime=0;
   }else blinkTime=0;
  }return sync();
 }
 function repair(){
  for(const k of corners)lamps[k].failed=false;
  state.turn='off';state.hazard=false;state.brake=false;passedCam=false;blinkTime=0;
  // Do not turn the driver's headlights off when replacing the car at night.
  // An actually detached assembly must still be restored by structure.reset.
  return sync();
 }
 sync();return api;
}
