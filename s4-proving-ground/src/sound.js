/** Original four-cylinder synth. Pitch follows the calculated engine speed. */
export function createSound(){
 let ctx,gain,tone,harm,air,filter,rumble,noiseBuf,muted=false;
 try{muted=localStorage.getItem('s4-lab-mute')==='yes';}catch{}
 function ready(){
  try{
   if(!ctx){ctx=new (window.AudioContext||window.webkitAudioContext)();gain=ctx.createGain();gain.gain.value=0;gain.connect(ctx.destination);
    filter=ctx.createBiquadFilter();filter.type='lowpass';filter.frequency.value=300;filter.Q.value=.7;filter.connect(gain);
    tone=ctx.createOscillator();tone.type='sawtooth';tone.frequency.value=40;const g1=ctx.createGain();g1.gain.value=.48;tone.connect(g1);g1.connect(filter);tone.start();
    harm=ctx.createOscillator();harm.type='triangle';harm.frequency.value=60;const g2=ctx.createGain();g2.gain.value=.26;harm.connect(g2);g2.connect(filter);harm.start();
    noiseBuf=ctx.createBuffer(1,ctx.sampleRate*1.25,ctx.sampleRate);const data=noiseBuf.getChannelData(0);let q=7324;
    for(let i=0;i<data.length;i++){q=(Math.imul(q,1664525)+1013904223)>>>0;data[i]=q/2147483648-1;}
    const road=ctx.createBufferSource();road.buffer=noiseBuf;road.loop=true;air=ctx.createBiquadFilter();air.type='bandpass';air.frequency.value=690;air.Q.value=.85;rumble=ctx.createGain();rumble.gain.value=0;road.connect(air);air.connect(rumble);rumble.connect(gain);road.start();
   }if(ctx.state==='suspended')ctx.resume().catch(()=>{});
  }catch{}
 }
 function update(rpm,throttle,kmh,active,slow){
   if(!ctx||!gain)return;const t=ctx.currentTime,rate=slow?.62:1,f=Math.max(16,Math.min(243,rpm/30))*rate;
   gain.gain.setTargetAtTime(muted||!active?0:.052+throttle*.032,t,.07);
   tone.frequency.setTargetAtTime(f,t,.038);harm.frequency.setTargetAtTime(f*(1.498+.004*throttle),t,.043);
   filter.frequency.setTargetAtTime(165+f*2.7+throttle*320,t,.075);rumble.gain.setTargetAtTime(Math.min(.27,Math.abs(kmh)*.0029),t,.13);
 }
 function hit(v){
  if(!ctx||muted||v<4||ctx.state!=='running')return;
  const t=ctx.currentTime,n=ctx.createBufferSource(),bp=ctx.createBiquadFilter(),amp=ctx.createGain();
  n.buffer=noiseBuf;bp.type='lowpass';bp.frequency.setValueAtTime(2100,t);bp.frequency.exponentialRampToValueAtTime(180,t+.27);
  amp.gain.setValueAtTime(Math.min(.23,.042+.008*v),t);amp.gain.exponentialRampToValueAtTime(.0001,t+.35);n.connect(bp);bp.connect(amp);amp.connect(ctx.destination);n.start();n.stop(t+.36);n.onended=()=>{n.disconnect();bp.disconnect();amp.disconnect();};
 }
 return {get muted(){return muted;},ready,update,hit,toggle(){ready();muted=!muted;try{localStorage.setItem('s4-lab-mute',muted?'yes':'no');}catch{}return muted;}};
}
