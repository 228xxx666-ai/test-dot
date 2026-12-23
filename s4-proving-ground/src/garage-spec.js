// Public spawn configuration shared by the garage, paint renderer and vehicle.
// SI units in physics tables. All calibrations are original fictional S4 trims.
export const DEFAULT_GARAGE=Object.freeze({drive:'fwd',engine:'touring',tyres:'road',color:'lagoon'});
const opts=(...entries)=>Object.freeze(entries.map(e=>Object.freeze(e)));
export const GARAGE_OPTIONS=Object.freeze({
  drive:opts({id:'fwd',label:'FWD',detail:'Front-wheel drive'},{id:'rwd',label:'RWD',detail:'Rear-wheel drive'},
    {id:'awd',label:'AWD',detail:'All-wheel drive · 45:55'}),
  engine:opts({id:'touring',label:'1.8 I4',detail:'Touring · 160 Nm'},
    {id:'sport',label:'2.4 I4',detail:'Sport · 220 Nm'},{id:'turbo',label:'2.0 Turbo',detail:'Turbo · 315 Nm'}),
  tyres:opts({id:'road',label:'Road',detail:'Matched road compound'},
    {id:'drift',label:'Drift',detail:'Grip front · freer rear'}),
  color:opts({id:'lagoon',label:'Lagoon',detail:'Lagoon blue',hex:'#356d98'},
    {id:'vermilion',label:'Vermilion',detail:'Vermilion red',hex:'#b44738'},
    {id:'moss',label:'Moss',detail:'Moss green',hex:'#517658'},
    {id:'pearl',label:'Pearl',detail:'Pearl white',hex:'#dbddd2'},
    {id:'graphite',label:'Graphite',detail:'Graphite grey',hex:'#494e54'},
    {id:'saffron',label:'Saffron',detail:'Saffron yellow',hex:'#d9a737'})
});
export function normalizeGarage(value={}){
  const out={};for(const key of Object.keys(DEFAULT_GARAGE)){
    const id=value?.[key];out[key]=GARAGE_OPTIONS[key].some(o=>o.id===id)?id:DEFAULT_GARAGE[key];
  }return Object.freeze(out);
}
export const garagePaintHex=id=>(GARAGE_OPTIONS.color.find(c=>c.id===id)||GARAGE_OPTIONS.color[0]).hex;

// Efficiencies represent the transmission and final drive; no fake traction multiplier.
// Open differentials divide each axle's torque equally. AWD uses both axles via a
// 45:55 splitter; an axle with a torn halfshaft disconnects (no wheel-level vectoring).
export const DRIVELINES=Object.freeze({
  fwd:{front:1,eff:.925},rwd:{front:0,eff:.912},awd:{front:.45,eff:.884}
});
export const ENGINES=Object.freeze({
  touring:{curve:[[0,0],[650,82],[900,104],[1800,138],[3200,157],[4250,160],[5000,153],[5800,134],[6500,89],[6800,0]],
    idle:920,inertia:.21,clutch:188,launchBand:1300,shiftLow:3550,shiftHigh:5500,down:1420,drag:1,limiter:6800,boost:0},
  sport:{curve:[[0,0],[680,102],[1000,142],[2000,181],[3200,201],[4500,220],[5500,215],[6300,190],[6950,145],[7250,0]],
    idle:940,inertia:.246,clutch:254,launchBand:1430,shiftLow:3700,shiftHigh:6350,down:1570,drag:1.13,limiter:7250,boost:0},
  turbo:{curve:[[0,0],[650,100],[1000,142],[1500,201],[2250,301],[2750,315],[4450,315],[5200,298],[5900,266],[6400,210],[6800,0]],
    idle:950,inertia:.229,clutch:365,launchBand:2200,shiftLow:3370,shiftHigh:5950,down:1510,drag:1.09,limiter:6800,boost:.34}
});
// The drift package retains a grippy front pair; a harder, higher-pressure
// rear pair progressively breaks away. Both still sample the actual surface
// under each tread point. These are presets, not measured commercial tyres.
const road=Object.freeze({pressure:225000,peak:1,slide:1,shear:1,rolling:1});
export const TYRES=Object.freeze({
  road:{front:road,rear:road},
  drift:{front:{pressure:224000,peak:1.045,slide:1.015,shear:1.045,rolling:1},
    rear:{pressure:255000,peak:.80,slide:.72,shear:.86,rolling:.94}}
});
