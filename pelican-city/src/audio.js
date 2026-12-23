/** Brief original bell and postcard jingles; no media is transferred or recorded. */
export function createAudio(){
 let ctx=null,muted=false;
 try{muted=localStorage.getItem('pelican-port-muted')==='1';}catch{}
 function ready(){if(!ctx){try{ctx=new(window.AudioContext||window.webkitAudioContext)();}catch{return;}}if(ctx.state==='suspended')ctx.resume().catch(()=>{});}
 function tone(f,start,d,type,vol){
   if(muted||!ctx||ctx.state!=='running')return;
   const o=ctx.createOscillator(),g=ctx.createGain(),a=ctx.currentTime+start;
   o.type=type;o.frequency.value=f;g.gain.setValueAtTime(.0001,a);g.gain.exponentialRampToValueAtTime(vol,a+.012);g.gain.exponentialRampToValueAtTime(.0001,a+d);
   o.connect(g);g.connect(ctx.destination);o.start(a);o.stop(a+d+.02);
   o.onended=()=>{o.disconnect();g.disconnect();};
 }
 return {get muted(){return muted;},ready,toggle(){ready();muted=!muted;try{localStorage.setItem('pelican-port-muted',muted?'1':'0');}catch{}return muted;},
 bell(){ready();tone(1340,0,.54,'sine',.065);tone(2090,0,.32,'sine',.027);tone(1510,.11,.63,'sine',.067);},
 letter(done=false){ready();for(const [i,n] of (done?[659,784,988,1175]:[660,880,990]).entries())tone(n,i*.085,.23,'sine',.046);}};
}
