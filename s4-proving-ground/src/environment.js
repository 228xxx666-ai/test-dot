/** Sandbox settings independent of HUD layout. This is an art-directed solar
 * path, not an astronomical prediction for a particular site/date. Auto time
 * advances only while playing; gravity is an actual solver parameter. */
export const ENV_DEFAULT=Object.freeze({hour:13.5,fog:.14,gravity:1,auto:false});
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),unit=x=>clamp(x,0,1),smooth=(a,b,x)=>{const t=unit((x-a)/(b-a));return t*t*(3-2*t);};
export function skyAt(hour,fog){
 const a=(hour-6)*Math.PI/12,alt=Math.sin(a),x=-Math.cos(a)*.95-.17,z=.49+.22*Math.cos(a+.46);
 const n=1-smooth(-.23,.54,alt),deep=smooth(.19,.88,-alt),lit=1-n,flat=smooth(-.19,.42,alt)*(1-smooth(.20,.72,alt));
 const sy=alt<-.10?.19+.08*deep:Math.max(.06,alt*.90);
 return {sunX:alt<-.10?-x:x,sunY:sy,sunZ:alt<-.10?-z:z,altitude:alt,night:n,deep,warmth:Math.min(1,flat+n*(1-deep)),
   sunPower:2.65*lit+.27*n*(1-deep)+.14*deep,hemi:1.51*lit+.22*n*(1-deep)+.14*deep,
   fill:.43*lit+.11*n*(1-deep)+.055*deep,environment:.72*lit+.19*n*(1-deep)+.09*deep,
   fogDensity:clamp(fog,0,1)*(.024+.007*n)};
}
export function createEnvironment(){
 const state={...ENV_DEFAULT};let rev=1;
 function set(p={}){let change=false;for(const [k,l,h] of [['hour',0,24],['fog',0,1],['gravity',.1,2]]){
  if(typeof p[k]!=='number'||!Number.isFinite(p[k]))continue;const val=clamp(p[k],l,h),x=k==='hour'&&val===24?0:val;if(x!==state[k]){state[k]=x;change=true;}}
  if(typeof p.auto==='boolean'&&p.auto!==state.auto){state.auto=p.auto;change=true;}if(change)rev++;return state;}
 function step(sec){if(state.auto&&sec>0&&Number.isFinite(sec))set({hour:(state.hour+sec*24/180)%24});}
 function bump(){const dark=state.hour<6.4||state.hour>18.35;return set({hour:dark?13.5:19.4,auto:false});}
 return {state,step,set,bump,reset:()=>set(ENV_DEFAULT),get revision(){return rev;},get dusk(){return state.hour<6.4||state.hour>18.35;}};
}
