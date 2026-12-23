// Test-only browser instrumentation. Reads the selected source and writes a *separate* bundle.
// No change to solver inputs, render resolution, cadence or vehicle state. Never ship this bundle.
import {build} from 'esbuild';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve,join,basename,dirname} from 'node:path';
const params=process.argv.slice(2),pristine=params.includes('--pristine');
const [source,output,fixture=source]=params.filter(x=>x!=='--pristine');
if(pristine&&fixture!==source)throw Error('Pristine = full production source, not a control shell');
if(!source||!output)throw Error('node tests/r6-browser-profile-build.mjs <tested source root> <private output> [control-shell root]');
const src=resolve(source),shell=resolve(fixture),out=resolve(output);
if(src===out||out===join(src,'dist'))throw Error('Choose a separate benchmark output!');
await mkdir(out,{recursive:true});
const inject=String.raw`
const P=globalThis.__r6p={
 rows:[],phase:'garage',periods:{},stepCount:0,
 charge(k,dt){this.periods[k]=(this.periods[k]||0)+dt;},
 profile(o,name,k){const f=o[name];o[name]=function(...args){const t=performance.now();try{return f.apply(this,args);}finally{P.charge(k,performance.now()-t);if(k==='physics')P.stepCount++;}};},
 begin(){this.phase='clean';this.rows.length=0;this.epoch=performance.now();this.last=0;},
 mark(name){this.phase=name;},
 frame(fn,ms){const start=performance.now(),delta=this.last?start-this.last:0;this.last=start;this.periods={};this.stepCount=0;
   fn(ms);
   const js=performance.now()-start;
   if(!this.gfx||this.epoch==null)return;
   const r=this.gfx,c=this.car;if(!c)return;
   const s=c.sim,h=s.lastImpact, cp=c.pose(), a=r.info.render,m=r.info.memory;
   this.rows.push([+(start-this.epoch).toFixed(2),this.phase,+delta.toFixed(2),+js.toFixed(2),+(this.periods.physics||0).toFixed(2),+(this.periods.view||0).toFixed(2),+(this.periods.draw||0).toFixed(2),this.stepCount,+r.getPixelRatio().toFixed(3),a.calls,a.triangles,m.geometries,m.textures,performance.memory?.usedJSHeapSize||0,+c.clock.toFixed(3),h?.serial||0,+cp.x.toFixed(2),+cp.z.toFixed(2),+(c.gear.forwardSpeed||0).toFixed(2)]);
 },
 columns:['wallMs','phase','intervalMs','callbackMs','physicsMs','modelUpdateMs','renderSubmitMs','fixedTicks','dpr','calls','triangles','geometries','textures','usedJSHeapBytes','simTimeS','impactSerial','x','z','forwardMps']
};
const realRaf=window.requestAnimationFrame.bind(window);
const gameRaf=fn=>realRaf(ms=>P.frame(fn,ms));
`;
const hook={name:'observe-only',setup(c){
 // An optional frozen R5 UI/camera/driver shell isolates changes to the vehicle model or solver.
 // Its main entry and control modules stay byte-identical apart from the following observation calls.
 c.onLoad({filter:/[/\\]src[/\\](main|vehicle|sedan|ui|garage-ui)\.js$/},async a=>{
  const n=basename(a.path,'.js'),shellModule=['main','ui','garage-ui'].includes(n);
  const dir=shellModule?shell:src;
  let code=await readFile(join(dir,'src',n+'.js'),'utf8');
  if(n==='main'){
   code=inject+'\n'+code.replaceAll('requestAnimationFrame(frame)','gameRaf(frame)').replace('renderer.outputColorSpace=',"P.gfx=renderer;P.profile(renderer,'render','draw');renderer.outputColorSpace=");
  }else if(n==='vehicle'||n==='sedan'){
   const f=n==='vehicle'?'createVehicle':'createSedan';
   code=code.replace('export function '+f+'(', 'function untimed'+f+'(')+'\nexport function '+f+'(...args){const o=untimed'+f+'(...args),P=window.__r6p;'+(n==='vehicle'?"P.car=o;P.profile(o,'step','physics');":"P.profile(o,'update','view');")+'return o;}';
  }
  return {contents:code,loader:'js',resolveDir:join(src,'src')};
 });
}};
await build({entryPoints:[join(src,'src/main.js')],bundle:true,format:'esm',target:'es2020',minify:true,entryNames:'test',outdir:out,plugins:pristine?[]:[hook]});
let html=await readFile(join(shell,'index.html'),'utf8');
await writeFile(join(out,'index.html'),html.replace('/src/main.js','/test.js').replace('</head>','<link rel="stylesheet" href="/test.css"></head>'));
await writeFile(join(out,'favicon.svg'),await readFile(join(src,'favicon.svg')));
