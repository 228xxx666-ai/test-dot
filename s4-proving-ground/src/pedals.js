/**
 * Driver interface only. Two pedals select real transmission inputs; this
 * module never applies forces, moves a wheel, changes yaw, or edits velocity.
 *
 * Forward pedal: brake when reversing, then select D and accelerate.
 * Second pedal: brake when driving forward, then select R and accelerate.
 * A continuous press works across the stop. There is intentionally a short
 * stationary hold so an ordinary tap of the brake does not select reverse.
 * With neither pedal, the current selector is left alone (no synthetic creep).
 * Gravity / tyre reactions still apply freely on slopes.
 */
const STOP_ENTER=.19;          // m/s (<0.7 km/h) before starting selector hold
const STOP_EXIT=.38;           // hysteresis for suspension bounce around zero
const ENGAGE_MAX=.125;        // 0.45 km/h: speed display reads zero at selection
const SELECT_DELAY=.26;        // simulated seconds held near standstill
const DEAD=.012;
const finite=(n,d=0)=>Number.isFinite(n)?n:d;
const limit=(n,min,max)=>Math.max(min,Math.min(max,n));
const pedal=n=>{const x=limit(finite(+n),0,1);return x>DEAD?x:0;};
export const pedalSpec=Object.freeze({stopEnter:STOP_ENTER,stopExit:STOP_EXIT,engageMax:ENGAGE_MAX,selectDelay:SELECT_DELAY});

/**
 * update(dt, raw, signedLongitudinalSpeedInMps, actualGear, groundSpeed?)
 * Returns a reused {throttle,brake,steer,handbrake,reverse} for vehicle.step.
 * If available, pass total horizontal groundSpeed to avoid swapping D/R
 * during an almost purely lateral slide. actualGear is the last engaged
 * gear reported by drivetrain: -1 is R, positive integers are D.
 */
export function createPedals(){
  const out={throttle:0,brake:0,steer:0,handbrake:0,reverse:false};
  let direction=1,pending=0,settled=false,held=0,approved=0;
  const api={mode:'coast',update,reset};
  function clear(){pending=approved=0;settled=false;held=0;}
  function reset(){
    direction=1;clear();api.mode='coast';
    Object.assign(out,{throttle:0,brake:0,steer:0,handbrake:0,reverse:false});
    return out;
  }
  function drive(desired,amount){
    direction=desired;out.reverse=desired<0;out.brake=0;out.throttle=amount;
    api.mode=desired<0?'reverse':'drive';return out;
  }
  function brake(amount,mode='brake'){
    out.throttle=0;out.brake=amount;api.mode=mode;return out;
  }
  function update(dt,raw={},signedSpeed=0,actualGear,groundSpeed){
    // A resumed background tab must not count a multi-second frame as a
    // completed stationary hold. Clamping time here affects only the selector.
    const delta=limit(finite(dt),0,.1),vf=finite(signedSpeed);
    const speed=Math.max(Math.abs(vf),Math.abs(finite(groundSpeed)));
    if(Number.isFinite(actualGear)&&actualGear!==0)direction=actualGear<0?-1:1;
    const a=pedal(raw.throttle),b=pedal(raw.brake);
    out.steer=limit(finite(+raw.steer),-1,1);out.handbrake=limit(finite(+raw.handbrake),0,1);
    out.reverse=direction<0;out.throttle=out.brake=0;
    if(!a&&!b){clear();api.mode='coast';return out;}
    if(a&&b){
      // Brake priority. Its analogue travel is taken from the pedal opposing
      // current motion (or current gear at rest), not from the trapped throttle.
      const moving=Math.abs(vf)>STOP_EXIT?(vf>0?1:-1):direction;
      clear();return brake(moving>0?b:a,speed>STOP_EXIT?'brake':'hold');
    }
    const desired=a?1:-1,amount=a||b;
    if(approved===desired){
      if(direction===desired)clear();
      else if(speed<=STOP_EXIT)return drive(desired,amount); // awaiting next fixed step
      else clear();
    }
    if(desired===direction&&desired*vf>=-STOP_ENTER&&
       (!pending||pending!==desired||desired*vf>STOP_EXIT)){
      clear();return drive(desired,amount);
    }
    if(pending!==desired){pending=desired;settled=false;held=0;}
    const canSettle=speed<=(settled?STOP_EXIT:STOP_ENTER);
    if(!canSettle){settled=false;held=0;return brake(amount);}
    settled=true;held+=delta;
    if(held+1e-10<SELECT_DELAY||speed>ENGAGE_MAX)return brake(amount,'hold');
    // Opposite direction is selected only at near-standstill. Gearbox still
    // owns its clutch engagement, gear-change interlock, torque and inertia.
    clear();approved=desired;
    return drive(desired,amount);
  }
  return api;
}
