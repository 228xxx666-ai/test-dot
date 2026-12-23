import {engineLoops,roadNoise,oneShot,contactMaterial,ENGINE_BASE_RPM,firingFrequency} from './audio-materials.js';
const clamp=(v,l,h)=>Math.max(l,Math.min(h,Number.isFinite(v)?v:l)),mix=(a,b,t)=>a+(b-a)*t;
const SR=24000;
/** Gesture-unlocked Web Audio. All stems, including crash one-shots, pass
   through the same mute/pause/visibility gate. No microphone or fetch. */
export function createSound(){
 let ctx,master,mixBus,compressor,cabin,meter,td,freq,mute=false,active=false,unsupported=false,lastGear=0,lastBody=0,lastTime=0,sequence=0,variant=0;
 let glassSerial=0,prevLoads=[],prevH=[],engineHz=0,driveLoad=0,slipMps=0,lastGearAt=-10,lastBumpAt=-10,slowRate=1;
 const voices={},counts={metal:0,plastic:0,glass:0,tear:0,bump:0,shift:0};const cache=new Map(),ends=[],lastEvents={};
 try{mute=localStorage.getItem('s4-lab-mute')==='yes';}catch{}
 function param(p,v,t=.045){if(p&&ctx)p.setTargetAtTime(v,ctx.currentTime,Math.max(.004,t));}
 function vol(v,x,t=.055){if(v)param(v.g.gain,clamp(x,0,1),t);}
 function makeBuf(arr){const b=ctx.createBuffer(1,arr.length,SR);b.copyToChannel(arr,0);return b;}
 function filter(node,type,f,Q=.7){const b=ctx.createBiquadFilter();b.type=type;b.frequency.value=f;b.Q.value=Q;node.connect(b);return b;}
 function stem(buf,type,f,Q,pan=0){const s=ctx.createBufferSource(),g=ctx.createGain();s.buffer=buf;s.loop=true;const filt=filter(s,type,f,Q);filt.connect(g);g.gain.value=0;
   const po=ctx.createStereoPanner?.();if(po){po.pan.value=pan;g.connect(po);po.connect(mixBus);}else g.connect(mixBus);s.start();return {s,g,f:filt};}
 function osc(hz,type='sine'){const s=ctx.createOscillator(),g=ctx.createGain();s.type=type;s.frequency.value=hz;g.gain.value=0;s.connect(g);g.connect(mixBus);s.start();return {s,g};}
 function gate(){if(master)param(master.gain,active&&!mute?.67:0,.018);}
 function ready(){
  if(unsupported)return;try{
   if(!ctx){const AC=globalThis.AudioContext||globalThis.webkitAudioContext;if(!AC){unsupported=true;return;}ctx=new AC({latencyHint:'interactive'});
    mixBus=ctx.createGain();mixBus.gain.value=.93;cabin=filter(mixBus,'lowpass',6800,.63);
    compressor=ctx.createDynamicsCompressor();compressor.threshold.value=-12;compressor.knee.value=12;compressor.ratio.value=3.0;compressor.attack.value=.005;compressor.release.value=.18;cabin.connect(compressor);
    master=ctx.createGain();master.gain.value=0;compressor.connect(master);meter=ctx.createAnalyser();meter.fftSize=1024;meter.smoothingTimeConstant=.28;master.connect(meter);meter.connect(ctx.destination);td=new Float32Array(meter.fftSize);freq=new Uint8Array(meter.frequencyBinCount);
    const loops=engineLoops(SR),noise=makeBuf(roadNoise(SR));
    voices.ex=stem(makeBuf(loops.exhaust),'lowpass',1250,.64,-.10);voices.intake=stem(makeBuf(loops.intake),'bandpass',540,.73,.11);voices.valve=stem(makeBuf(loops.mechanical),'highpass',220,.55,.09);
    voices.road=stem(noise,'bandpass',385,.70);voices.wind=stem(noise,'highpass',1180,.56,-.03);voices.wind.s.loopStart=.07;
    voices.skrL=stem(noise,'bandpass',1000,3.8,-.52);voices.skrR=stem(noise,'bandpass',1110,4,.52);voices.skrR.s.loopStart=.1;
    voices.fric=osc(850,'sine');voices.trans=osc(175,'triangle');gate();
   }if(ctx.state!=='running')ctx.resume()?.catch?.(()=>{});
  }catch{unsupported=true;}
 }
 function setActive(v){active=!!v;gate();}
 function play(kind,level,pan=0){
   if(!ctx||ctx.state!=='running'||mute||!active||level<=.014)return false;
   const t=ctx.currentTime,minGap=kind==='tear'?.13:kind==='bump'?.22:kind==='shift'?.17:.06;
   if(t-(lastEvents[kind]??-10)<minGap)return false;lastEvents[kind]=t;
   while(ends.length&&ends[0]<=t)ends.shift();if(ends.length>=7)return false;
   const choice=(variant++)%3,key=kind+choice;if(!cache.has(key))cache.set(key,makeBuf(oneShot(kind,149+choice*1049,SR)));
   const s=ctx.createBufferSource(),g=ctx.createGain(),p=ctx.createStereoPanner?.();s.buffer=cache.get(key);s.playbackRate.value=(.93+choice*.061)*slowRate;g.gain.value=clamp(level,0,.85);s.connect(g);
   if(p){p.pan.value=clamp(pan,-.82,.82);g.connect(p);p.connect(mixBus);}else g.connect(mixBus);
   s.onended=()=>{s.disconnect();g.disconnect();p?.disconnect();};s.start();ends.push(t+s.buffer.duration/s.playbackRate.value);ends.sort((a,b)=>a-b);counts[kind]++;sequence++;return true;
 }
 function hit(h,relative=0){if(!h||h.speed<2.8)return;const x=clamp((h.speed-1.6)/14,0,1),imp=clamp((h.impulse||0)/95,0,1),kind=contactMaterial(h.part);
   play(kind,.10+.45*x+.13*imp,relative);if(kind!=='metal'&&h.speed>8)play('metal',.16+.30*x,relative*.55);
 }
 function update(tel,command,car,on,slow,view){
   if(active!==!!on)setActive(on);if(!ctx||unsupported||!tel)return;const ts=ctx.currentTime;
   slowRate=slow?.57:1;const rpm=clamp(tel.rpm,0,7400), kmh=clamp(tel.kmh,0,290), signGear=tel.gear||1,throttle=clamp(command?.throttle,0,1),available=car.gear.engineConnected!==false;
   const loadTarget=(available?clamp(.65*throttle+.35*Math.abs(tel.engineTorque||0)/160,0,1):0);
   const dt=clamp(ts-lastTime,.01,.25);lastTime=ts;driveLoad=mix(driveLoad,loadTarget,1-Math.exp(-dt*12));engineHz=available?firingFrequency(rpm):0;
   const a=driveLoad,rate=Math.max(.2,rpm/ENGINE_BASE_RPM)*slowRate,rr=clamp(rpm/6100,0,1),volume=available?1:0;
   for(const v of [voices.ex,voices.intake,voices.valve])param(v.s.playbackRate,rate,.036);
   vol(voices.ex,volume*(.115+.155*a+.036*rr));param(voices.ex.f.frequency,370+570*a+640*rr,.055);
   vol(voices.intake,volume*(.014+.154*a));param(voices.intake.f.frequency,360+280*rr+290*a,.068);
   vol(voices.valve,volume*(.011+.033*rr+.009*a));
   const wheels=car.gear.wheels||[],sig=[0,0],normal=1350*9.81/4;let live=0,slipSum=0,shock=0,shockSide=0;
   for(let i=0;i<wheels.length;i++){const w=wheels[i],load=Math.max(0,w.load||0),comp=w.compression||0;
    const slip=clamp(w.slip||0,0,30),weight=clamp(load/normal,0,1.4);live+=weight;slipSum+=slip*weight;
    const slipStart=.67+Math.min(.92,kmh*.016);sig[w.side<0?0:1]+=(typeof w.skid==='number'?clamp(w.skid,0,1):clamp((slip-slipStart)/4.4,0,1))*weight*.55;
    if(prevLoads[i]!==undefined&&dt<.20){const impulse=(load-prevLoads[i])/normal;const stroke=(comp-prevH[i])/dt;
     if(impulse>1.17&&stroke>.15&&load/normal>1.65&&impulse>shock){shock=impulse;shockSide=w.side*.48;}}
    prevLoads[i]=load;prevH[i]=comp;
   }
   slipMps=live>0?slipSum/live:0;const roll=clamp(kmh/91,0,1),scrub=Math.max(sig[0],sig[1]),solid=clamp(live/2.5,0,1);
   const gid=tel.surfaceId,aggregate=gid==='gravel'?1.52:gid==='grass'?1.12:gid==='wet'?.89:1;
   vol(voices.road,Math.pow(roll,.72)*.165*solid*aggregate);param(voices.road.f.frequency,(188+roll*530)*(gid==='gravel'?1.53:gid==='wet'?2.15:gid==='grass'?.72:1),.11);param(voices.road.s.playbackRate,(.68+roll*.70)*slowRate,.10);
   vol(voices.wind,roll*roll*.040);param(voices.wind.f.frequency,760+520*roll,.17);
   vol(voices.skrL,clamp(sig[0],0,1)*.142);vol(voices.skrR,clamp(sig[1],0,1)*.142);param(voices.skrL.f.frequency,(780+roll*410+sig[0]*140)*slowRate);param(voices.skrR.f.frequency,(820+roll*385+sig[1]*128)*slowRate);
   param(voices.fric.s.frequency,(695+135*roll+114*scrub)*slowRate,.075);vol(voices.fric,Math.pow(clamp(scrub,0,1),1.85)*.028);
   const whine=signGear<0&&kmh>1?clamp(kmh/29,0,1):0;param(voices.trans.s.frequency,(90+wheelSpeed(wheels)*7.3)*slowRate,.055);vol(voices.trans,whine*.044);
   if(lastGear&&lastGear!==signGear&&ts-lastGearAt>.25&&kmh>9&&signGear>0){play('shift',.042+.034*a);lastGearAt=ts;}lastGear=signGear;
   if(shock>0&&ts-lastBumpAt>.27&&kmh>7){if(play('bump',clamp((shock-.6)*.07,.032,.24),shockSide))lastBumpAt=ts;}
   const broken=tel.broken||0;if(broken>lastBody){const newly=broken-lastBody;play('tear',clamp(.10+.019*Math.min(newly,14),0,.38));}lastBody=broken;
   if(car.glass?.serial>glassSerial){for(const e of car.glass.events){if(e.serial<=glassSerial||e.type==='clear')continue;const gain=e.type==='shatter'?.38:.095;
     play('glass',gain+e.power*.13,e.pane.endsWith('L')?-.46:e.pane.endsWith('R')?.46:0);}glassSerial=car.glass.serial;}
   param(cabin.frequency,view==='cockpit'?(tel.glass?.open?3250:2350):view==='hood'?3550:6100+roll*1000,.13);
 }
 function wheelSpeed(w){if(!w?.length)return 0;return clamp(w.reduce((a,b)=>a+Math.abs(b.omega||0),0)/w.length,0,185);}
 function reset(car=null,broken=0){glassSerial=car?.glass?.serial||0;prevLoads=[];prevH=[];lastBody=broken;lastGear=car?.gear?.gear||0;driveLoad=0;slipMps=0;lastGearAt=lastBumpAt=-10;}
 function inspect(){let rms=0,peak=0,upper=0;if(meter){meter.getFloatTimeDomainData(td);for(const n of td){rms+=n*n;peak=Math.max(peak,Math.abs(n));}rms=Math.sqrt(rms/td.length);meter.getByteFrequencyData(freq);for(let i=10;i<Math.min(70,freq.length);i++)upper+=freq[i];}
  return {state:ctx?.state||(unsupported?'unavailable':'locked'),active,muted:mute,engineHz,load:driveLoad,contactSlip:slipMps,rms,peak,upper,events:{...counts},sequence};}
 return {get muted(){return mute;},ready,setActive,update,hit,inspect,reset,toggle(){mute=!mute;ready();gate();try{localStorage.setItem('s4-lab-mute',mute?'yes':'no');}catch{}}};
}
