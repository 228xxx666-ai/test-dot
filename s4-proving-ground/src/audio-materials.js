/* Original generated PCM, no recordings or remote sound library. Firing events
   of a four-stroke inline four repeat every half crank turn. The exhaust and
   intake stems share those events, not two unrelated oscillator frequencies. */
const pi2=2*Math.PI, clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function rng(seed){let n=seed>>>0;return ()=>{n=(Math.imul(n,1664525)+1013904223)>>>0;return n/2147483648-1;};}
function level(samples,peak){let mean=0;for(const x of samples)mean+=x;mean/=samples.length;let m=1e-8;for(let i=0;i<samples.length;i++){samples[i]-=mean;m=Math.max(m,Math.abs(samples[i]));}const g=peak/m;for(let i=0;i<samples.length;i++)samples[i]*=g;return samples;}
export const ENGINE_BASE_RPM=1500;
export const firingFrequency=rpm=>Math.max(0,Number(rpm)||0)/30;
export function engineLoops(sr=24000){
 const count=16,f=firingFrequency(ENGINE_BASE_RPM),N=Math.round(count*sr/f),ex=new Float32Array(N),air=new Float32Array(N),gear=new Float32Array(N),r=rng(0x405314);
 const power=[1,.935,1.036,.972],positions=[];let brown=0,old=0;
 for(let j=0;j<count;j++)positions.push((j+.018*r())*N/count);
 // Place short pressure envelopes into a circular buffer so every waveform,
 // including the last exhaust event, continues over the sample seam.
 for(let j=0;j<count;j++){
  const start=Math.round(positions[j]),w=power[j%4]*(1+.026*r());
  for(let k=0;k<Math.round(.09*sr);k++){
   const t=k/sr,i=((start+k)%N+N)%N;
   const a=1-Math.exp(-t*1900),snap=w*a*(Math.exp(-t*230)-.44*Math.exp(-t*87));
   ex[i]+=snap+w*(.19*Math.sin(pi2*134*t-.25)*Math.exp(-t*122)+.07*Math.sin(pi2*296*t)*Math.exp(-t*215))*a;
   const rand=r();brown+=.18*(rand-brown);const edge=rand-old;old=rand;
   const mouth=(1-Math.exp(-t*740))*Math.exp(-t*153);
   air[i]+=w*mouth*(.59*Math.sin(pi2*205*t+.2)+.24*Math.sin(pi2*377*t)+.64*brown+.105*edge);
   const tick=(1-Math.exp(-t*1200))*Math.exp(-t*440);
   gear[i]+=(.34*Math.sin(pi2*608*t)+.11*Math.sin(pi2*904*t)+.20*edge)*tick;
  }
 }
 return {exhaust:level(ex,.88),intake:level(air,.82),mechanical:level(gear,.62),sampleRate:sr,events:count};
}
export function roadNoise(sr=24000){const n=Math.round(sr*1.1),a=new Float32Array(n),r=rng(71839);let p=0,q=0;for(let i=0;i<n;i++){const w=r();p=.942*p+.058*w;q=.715*q+.285*w;a[i]=.87*p+.47*q+.105*w;}return level(a,.90);}
// Thuds are pressure + damped sheet modes, plastic is a hollow snap, glazing
// is a short cluster of light resonances. Variation in spacing is seeded.
export function oneShot(kind='metal',seed=337,sr=24000){
 const r=rng(seed),cfg={metal:[.51,73,163,304],plastic:[.32,118,289,590],glass:[.37,1020,1967,3186],tear:[.25,174,525,1070],bump:[.19,64,117,188],shift:[.12,95,214,309]}[kind]||[.43,80,224,360];
 const N=Math.round(cfg[0]*sr),a=new Float32Array(N);let lp=0,prev=0;const ev=[];
 const n={metal:9,plastic:5,glass:11,tear:8,bump:2,shift:2}[kind]||5;
 for(let i=0;i<n;i++)ev.push([i?(.008+i*(cfg[0]*.036)+.006*(r()+1)):0,.55+.23*r()-i/n*.18]);
 for(let j=0;j<n;j++){
  const t0=Math.round(ev[j][0]*sr),amp=ev[j][1]*(j===0?1.32:1),jitter=1+.1*r();
  const end=Math.min(N-t0,Math.ceil(sr*Math.max(.055,cfg[0]*(j?.58:.90))));
  for(let k=0;k<end;k++){
   const t=k/sr,w=r();lp+=.19*(w-lp);const hi=w-prev;prev=w;const attack=Math.min(1,t*(kind==='bump'?155:1450));
   const bright=kind==='glass'?.23:kind==='tear'?.65:kind==='bump'?.018:kind==='metal'?.112:kind==='shift'?.094:.165;
   const sh=(.62*lp+bright*.68*hi)*Math.exp(-t*(kind==='glass'?69:kind==='tear'?112:67));
   const base=cfg[1]*jitter,speed=kind==='glass'?1:1.04-.16*Math.min(1,t*9),df=(kind==='glass'?20:kind==='metal'?24:38);
   const modes=Math.sin(pi2*base*t*speed)*Math.exp(-t*df)+.44*Math.sin(pi2*cfg[2]*jitter*t)*Math.exp(-t*(df+20))+.16*Math.sin(pi2*cfg[3]*t)*Math.exp(-t*(df+34));
   a[t0+k]+=attack*amp*((kind==='tear'?.27:kind==='glass'?.41:.52)*modes+sh);
  }
 }
 // An explicit quiet tail prevents a discontinuous click on voice end.
 for(let i=0;i<N;i++){const q=(N-1-i)/(.026*sr);a[i]*=clamp(q,0,1);}
 // A sheet-body impact is low and resonant; trim high white-noise splatter
 // differently from a hard lamp lens or the scrape of tearing fasteners.
 const hz={metal:2350,plastic:3250,bump:1250,shift:2350,tear:7200,glass:8700}[kind]||3900;
 const blend=1-Math.exp(-pi2*hz/sr);let filt=0;for(let i=0;i<N;i++){filt+=blend*(a[i]-filt);a[i]=filt;}
 let m=.01;for(const v of a)m=Math.max(m,Math.abs(v));for(let i=0;i<N;i++)a[i]*=.83/m;
 return a;
}
export function contactMaterial(name=''){if(/glass|lamp/i.test(name))return 'glass';if(/bumper|mirror/i.test(name))return 'plastic';if(/tyre|wheel/i.test(name))return 'bump';return 'metal';}
