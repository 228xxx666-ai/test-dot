// Standalone comparative physics-only timing, measured in the same process, alternating order.
// This is not a GPU/phone FPS measurement. Run: node tests/part-contact-bench.mjs
import {course,roofDrop,airborne} from './part-contact-rig.mjs';
const times={off:[],on:[]};let r;for(const enabled of [false,true,true,false,false,true,true,false]){
  r=course(enabled);times[enabled?'on':'off'].push(Math.round(r.costMs));}
const median=a=>{const s=[...a].sort((a,b)=>a-b);return (s[1]+s[2])/2;};
const a=roofDrop(true),b=roofDrop(false),c=airborne(9,true),d=airborne(9,false);
console.log(JSON.stringify({physicsMsPerEightSimulatedSeconds:times,addedPercent:+((median(times.on)/median(times.off)-1)*100).toFixed(1),
  roofDropHeightM:{on:a.height,off:b.height},flyingLamp:{on:{hoodVy:c.hoodVy,lampVy:c.lampVy},off:{hoodVy:d.hoodVy,lampVy:d.lampVy}}},null,2));
