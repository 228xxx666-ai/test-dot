/** S4 road bench. Same physical createVehicle/gear, no writes to the moving nodes.
 * Actual material table for R3; verified dry-only R2 reaches it through the old scalar
 * grip contract. Apparent discrete motion is separated from physical variations.
 * node tests/road-regression.mjs [--root DIR] [--baseline DIR] [--json] [--report]
 */
import {readFile,writeFile} from 'node:fs/promises';import {createHash} from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';import {resolve,join} from 'node:path';
const ROOT=fileURLToPath(new URL('../',import.meta.url)),DT=1/120,SUB=1/960,D2=180/Math.PI;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),avg=a=>a.reduce((s,n)=>s+n,0)/Math.max(1,a.length),rms=a=>Math.sqrt(avg(a.map(x=>x*x))),
 quant=(a,f)=>{const s=[...a].sort((a,b)=>a-b);return s[Math.floor((s.length-1)*f)]??0;},
 dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z,pos=p=>({x:p.x,y:p.y,z:p.z}),dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z),sub=(a,b)=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z}),
 lerp=(a,b,f)=>({x:a.x+f*(b.x-a.x),y:a.y+f*(b.y-a.y),z:a.z+f*(b.z-a.z)}),ang=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a)),
 pack=o=>JSON.parse(JSON.stringify(o,(k,v)=>typeof v==='number'&&!Number.isInteger(v)?+v.toFixed(7):v));
function com(c){let x=0,y=0,z=0,vx=0,vy=0,vz=0,sum=0;for(const n of c.sim.nodes){sum+=n.mass;x+=n.mass*n.x;y+=n.mass*n.y;z+=n.mass*n.z;vx+=n.mass*n.vx;vy+=n.mass*n.vy;vz+=n.mass*n.vz;}return{x:x/sum,y:y/sum,z:z/sum,vx:vx/sum,vy:vy/sum,vz:vz/sum,speed:Math.hypot(vx,vz)/sum,mass:sum};}
const world=(mat=null)=>{const u={x:0,y:1,z:0};let active=mat,samples=0;const counts={};return {height:()=>0,normal:()=>u,contact:()=>null,grip:()=>1,
 surface:(x,z)=>{const m=typeof active==='function'?active(x,z):active;if(m){counts[m.id||m.name||'?']=(counts[m.id||m.name||'?']||0)+1;samples++;}return m;},different(m){active=m;samples=0;for(const k of Object.keys(counts))delete counts[k];},calls:()=>({samples,counts:{...counts}})};};
function run(c,t,input,each){for(let i=0,N=Math.round(t/DT);i<N;i++){c.step(DT,typeof input==='function'?input(i):input);if(each)each(i);}}
function make(env,m){const w=world(m),c=env.make({world:w,x:0,z:0,y:.002,yaw:0});run(c,70/120,{brake:.68});run(c,.65,{brake:.68});return {c,w};}
function speed(c,v){for(let i=0;i<32/DT;i++){if(com(c).speed*3.6>=v)return;c.step(DT,{throttle:1});}throw Error('Powered run-up did not reach '+v+' km/h');}
function control(c,target,starting=.28){let integral=starting;return function(t=DT){const e=target/3.6-com(c).speed;integral=clamp(integral+.32*t*e,0,.98);return {throttle:clamp(integral+.36*e,0,1),brake:clamp(-.13-.20*e,0,.32)};};}
function arrival(c,target,settle=4){speed(c,target);const track=control(c,target);run(c,settle,()=>track());return track;}
function hp(trace,key,half=55){const ar=trace.map(s=>s[key]),sums=[0];for(const x of ar)sums.push(sums.at(-1)+x);const out=[];for(let i=half;i<ar.length-half;i++)out.push(ar[i]-(sums[i+half+1]-sums[i-half])/(2*half+1));return out;}
function inspect(c){const b=com(c),p=c.pose(),fr=c.gear.wheels[1],hs=c.sim.nodes[fr.hub];return {x:p.x,y:p.y,z:p.z,speed:b.speed*3.6,
 yaw:Math.atan2(-p.forward.x,-p.forward.z)*D2,pitch:Math.asin(clamp(p.forward.y,-1,1))*D2,roll:Math.atan2(p.right.y,p.up.y)*D2,
 frontHubY:hs.y,frLoad:fr.load,load:c.gear.wheels.reduce((f,w)=>f+w.load,0),weight:b.mass*9.81,gear:c.gear.gear};}
function clockSchedules(last){const out={};for(const [k,d] of [['60Hz',[1/60]],['90Hz',[1/90]],['144Hz',[1/144]],['irregular',[.010,.016,.018,.024,.012,.020,.014,.017,.022]]]){
  const a=[];let t=.0231,i=0;while(t<last-.001){a.push(t);t+=d[(i++)%d.length];}out[k]=a;}return out;}
function frameMetrics(samples,dense){const truth=(t)=>{const z=clamp(t/SUB,0,dense.length-1),i=Math.min(dense.length-2,Math.floor(z+1e-10));return lerp(dense[i],dense[i+1],clamp(z-i,0,1));};
 const result={};for(const [name,arr] of Object.entries(samples)){
  const one=(key,delay)=>{if(!arr.length||!arr[0][key])return null;const err=[],rel=[],jump=[];let repeat=0;
   for(let i=1;i<arr.length;i++){const a=arr[i-1],b=arr[i],delta=sub(b[key],a[key]),ref=sub(truth(b.t-delay),truth(a.t-delay)),d=dist(delta,ref),actual=Math.hypot(ref.x,ref.y,ref.z);
    err.push(d*1000);rel.push(actual>1e-6?100*d/actual:0);jump.push(1000*Math.hypot(delta.x,delta.y,delta.z));if(Math.hypot(delta.x,delta.y,delta.z)<1e-6&&actual>.008)repeat++;}
   return {frameCount:arr.length-1,rmsDisplacementErrorMm:rms(err),p95DisplacementErrorMm:quant(err,.95),rmsRelativeErrorPct:rms(rel),duplicateFrames:repeat,p95FrameTravelMm:quant(jump,.95)};};
  result[name]={held:one('held',0),linearReference:one('ideal',DT),production:one('actual',DT)};
 }return result;}
function straight(env,target){const {c}=make(env,env.M?.dry||null),track=arrival(c,target,4.8);const dur=1.65,N=Math.round(dur/DT),times=clockSchedules(N*DT),where=Object.fromEntries(Object.keys(times).map(k=>[k,0])),frames=Object.fromEntries(Object.keys(times).map(k=>[k,[]]));
 const trace=[inspect(c)],present=env.P?env.P(c):null;let prev=pos(c.pose());
 for(let k=1;k<=N;k++){const a=track();if(present)present.beforeStep();
  for(let j=0;j<8;j++){c.step(SUB,a);trace.push(inspect(c));}const latest=pos(c.pose()),t0=k*DT;
  for(const [name,ts] of Object.entries(times)){
   while(where[name]<ts.length&&ts[where[name]]<t0+DT-1e-11){const t=ts[where[name]++];if(t<t0-1e-10)continue;const mix=clamp((t-t0)/DT,0,1);let actual=null;
    if(present){present.sample(mix);const pp=typeof present.pose==='function'?present.pose():present.view.pose();actual=pos(pp);}
    frames[name].push({t,held:latest,ideal:lerp(prev,latest,mix),actual});
   }
  }prev=latest;
 }
 const one=(k,scale=1)=>{const a=hp(trace,k).map(t=>t*scale);return {rms:rms(a),p95Abs:quant(a.map(Math.abs),.95),peakToPeak:Math.max(...a)-Math.min(...a)};};const v=trace.map(q=>q.speed),g=trace.map(q=>q.gear),guard=c.sim.stats().guardHits;
 return {target,observedMeanKmh:avg(v),observedRangeKmh:[Math.min(...v),Math.max(...v)],gears:[...new Set(g)],physics:{comSpeedKmh:one('speed'),bodyHeightMm:one('y',1000),yawDeg:one('yaw'),rollDeg:one('roll'),pitchDeg:one('pitch'),frontHubHeightMm:one('frontHubY',1000),wheelGroundLoadPctWeight:one('load',100/trace[0].weight)},frames:frameMetrics(frames,trace),guards:guard,
  broken:c.sim.stats().broken,glassStatus:c.glass?.summary?.().stages||null,sourceHasPresentation:!!present};}
function slip(w){const n=w.center,v={x:n.vx,y:n.vy,z:n.vz};return Math.atan2(dot(v,w.right),Math.max(.15,Math.abs(dot(v,w.forward))))*D2;}
function corner(env,m,target,steer,matchAngle=true){let steerIntegral=0;const {c,w}=make(env,env.M?.dry||m),track=arrival(c,target,3);w.different(m);let lastAngle=Math.atan2(-c.pose().forward.x,-c.pose().forward.z),heading=0;const points=[];
 for(let i=0;i<3.6/DT;i++){const t=(i+1)*DT,input=track(),u=clamp(t/.64,0,1);const ramp=u*u*(3-2*u),desired=steer*.52*ramp,prior=(c.gear.wheels[0].steer+c.gear.wheels[1].steer)*.5;
  // Match ACTUAL front road-wheel angle across both steering controllers;
  // normalised keyboard/touch input is not a comparable physical steering angle.
  const err=desired-prior;steerIntegral=clamp(steerIntegral+DT*21*err,-.85,.85);
  input.steer=matchAngle?clamp(steer*ramp+steerIntegral+2.7*err,-1,1):steer*ramp;
  c.step(DT,input);const p=c.pose(),a=Math.atan2(-p.forward.x,-p.forward.z),dy=ang(lastAngle,a);lastAngle=a;heading+=dy;
  if(t>1.8){const q=com(c),W=c.gear.wheels,front=(W[0].steer+W[1].steer)*.5,v={x:q.vx,y:q.vy,z:q.vz};points.push({speed:q.speed,beta:Math.atan2(dot(v,p.right),Math.abs(dot(v,p.forward)))*D2,
   rearSlip:(slip(W[2])+slip(W[3]))*.5,frontSlip:(slip(W[0])+slip(W[1]))*.5,frontSteer:front,dy});}}
 const v=avg(points.map(p=>p.speed)),yaw=avg(points.map(p=>p.dy))/DT,front=avg(points.map(p=>p.frontSteer)),kinematic=v*Math.tan(front)/2.63;
 return {target,steer,matchAngle,commandedRoadAngleDeg:matchAngle?steer*.52*D2:null,meanSpeedKmh:3.6*v,frontSteerDeg:front*D2,headingDeg:heading*D2,meanYawRateDegS:yaw*D2,actualRadiusM:Math.abs(v/yaw),turningResponseRatio:Math.abs(yaw/kinematic),centripetalG:Math.abs(v*yaw/9.81),
  rearSlipMeanAbsDeg:avg(points.map(p=>Math.abs(p.rearSlip))),rearSlipP95AbsDeg:quant(points.map(p=>Math.abs(p.rearSlip)),.95),frontSlipMeanAbsDeg:avg(points.map(p=>Math.abs(p.frontSlip))),bodySlipMeanAbsDeg:avg(points.map(p=>Math.abs(p.beta))),
  materialCategories:Object.keys(w.calls().counts),glassStatus:c.glass?.summary?.().stages||null,guards:c.sim.stats().guardHits,broken:c.sim.stats().broken};}
function braking(env,m,split=0){const {c,w}=make(env,env.M?.dry||m);speed(c,40);w.different(m);const first=com(c),xMid=first.x;let prev=first,path=0,heading=0,old=Math.atan2(-c.pose().forward.x,-c.pose().forward.z),time=0,last=first;
 if(split)w.different((x)=>((x<xMid)===(split>0))?env.M.dry:env.M.grass);
 for(;time<14;time+=DT){c.step(DT,{brake:1});const q=com(c);path+=Math.hypot(q.x-prev.x,q.z-prev.z);const p=c.pose(),a=Math.atan2(-p.forward.x,-p.forward.z);heading+=ang(old,a);old=a;prev=last=q;if(q.speed*3.6<=1){time+=DT;break;}}
 return {entryKmh:first.speed*3.6,exitKmh:last.speed*3.6,distanceM:path,timeS:time,yawDeg:heading*D2,lateralM:last.x-first.x,materialCategories:Object.keys(w.calls().counts),glassStatus:c.glass?.summary?.().stages||null,guards:c.sim.stats().guardHits,broken:c.sim.stats().broken};}
async function readEnv(dir){dir=resolve(dir);const load=async(n,opt=false)=>{const url=pathToFileURL(join(dir,'src',n+'.js'));if(opt){try{await readFile(url)}catch(e){if(e.code==='ENOENT')return null;throw e;}}return import(url);};
 const veh=await load('vehicle'),sur=await load('surfaces',true),pres=await load('presentation',true);const hashes={};for(const n of ['structure','running-gear','surfaces','presentation','vehicle','world']){try{hashes[n]=createHash('sha256').update(await readFile(join(dir,'src',n+'.js'))).digest('hex')}catch(e){if(e.code!=='ENOENT')throw e;}}
 return {make:veh.createVehicle,M:sur?.SURFACES,P:pres?.createPresentation,worldModule:await load('world'),hashes};}
export async function inspectRoad(dir=ROOT,select='all'){
 const E=await readEnv(dir),r={hashes:E.hashes,hasMaterials:!!E.M,hasPresentation:!!E.P};
 if(select==='all'||select==='straight')r.straight=[20,40,60].map(s=>straight(E,s));
 if(select==='all'||select==='grip'||select==='dry'){const ids=E.M&&select!=='dry'?['dry','wet','gravel','grass']:['dry'];r.surfaces={};for(const id of ids){const m=E.M?.[id]||null;if(E.M&&!m)throw Error('Missing ground model '+id);r.surfaces[id]={braking:braking(E,m),corner:corner(E,m,40,.14)};}
  r.dryMirror=corner(E,E.M?.dry||null,40,-.14);r.dryFast=corner(E,E.M?.dry||null,55,.11);r.rawInterfaceCorner=corner(E,E.M?.dry||null,40,.14,false);
  if(E.M&&select!=='dry')r.split=[braking(E,null,1),braking(E,null,-1)];
  if(E.M&&E.worldModule.FREE_LANES&&select!=='dry'){
   r.playableLanes={};for(const [i,lane] of E.worldModule.FREE_LANES.entries()){
    const w=E.worldModule.createWorld(),sp=E.worldModule.stationStart(2,1,i),at=w.surface.bind(w),seen={};w.surface=(x,z)=>{const s=at(x,z);seen[s.id]=(seen[s.id]||0)+1;return s;};
    const c=E.make({world:w,x:sp.x,z:sp.z,y:.002,yaw:sp.yaw||0});run(c,70/120,{brake:.68});run(c,.9,{throttle:.6});
    r.playableLanes[lane.id]={start:[sp.x,sp.z],contactMaterialIds:Object.keys(seen),queries:Object.values(seen).reduce((a,b)=>a+b,0),wheelMaterials:c.gear.wheels.map(w=>w.surface),geometricWheelMaterials:c.gear.wheels.map(w=>at(w.center.x,w.center.z).id),displayed:c.telemetry().surfaceId,guards:c.sim.stats().guardHits};
   }
  }
 }
 return pack(r);
}
export function roadChecks(r){const A=[],check=(name,ok)=>A.push({name,pass:!!ok});
 check('Скорости прямых заездов удержаны мотором, без разрушения автомобиля',r.straight.every(x=>Math.abs(x.observedMeanKmh-x.target)<2&&x.guards===0&&x.broken===0));
 check('Быстрые колебания скорости и высоты кузова малы, а RMS суммарной реакции шин <2% веса во всех трёх режимах',r.straight.every(x=>x.physics.comSpeedKmh.rms<.04&&x.physics.bodyHeightMm.rms<.25&&x.physics.wheelGroundLoadPctWeight.rms<2));
 check('Действительный интерполятор проходит 60/90/144 Гц и нерегулярную сетку без дубликатов, с ошибкой движения <1 мм RMS',r.straight.every(x=>['60Hz','90Hz','144Hz','irregular'].every(k=>{const s=x.frames[k].production;return s&&s.rmsDisplacementErrorMm<1&&s.duplicateFrames===0;})));
 check('На 90 и 144 Гц исправление уменьшает ошибку равномерности минимум в десять раз',r.straight.every(x=>['90Hz','144Hz'].every(k=>x.frames[k].production&&x.frames[k].production.rmsDisplacementErrorMm*10<x.frames[k].held.rmsDisplacementErrorMm)));
 const surf=r.surfaces,d=surf.dry.corner,f=r.dryFast;
 check('Сухой асфальт в умеренных дугах: средний задний угол скольжения <3° при 40 и <4° при 55 км/ч',d.rearSlipMeanAbsDeg<3&&f.rearSlipMeanAbsDeg<4&&Math.abs(d.frontSteerDeg-d.commandedRoadAngleDeg)<.12&&Math.abs(f.frontSteerDeg-f.commandedRoadAngleDeg)<.12);
 check('Результат не вызван поворотом только вправо: при зеркальном рулении радиус сопоставим и знак рыскания меняется',r.dryMirror.meanYawRateDegS*d.meanYawRateDegS<0&&Math.abs(r.dryMirror.actualRadiusM/d.actualRadiusM-1)<.12);
 const ids=['dry','wet','gravel','grass'];check('Все четыре материала испытаны на одном входе, взяты именно из реального решателя контакта',ids.every(id=>{const b=surf[id]?.braking;return b&&Math.abs(b.entryKmh-40)<.3&&b.exitKmh<=1&&b.materialCategories.length===1&&b.materialCategories[0]===id&&b.guards===0&&b.broken===0;}));
 check('Тормозной путь растёт от сухого к мокрому, гравию и траве, а не только меняется подпись',ids.every(id=>surf[id])&&ids.slice(1).every((id,i)=>surf[id].braking.distanceM>surf[ids[i]].braking.distanceM+.2));
 check('При тех же углах поворота сцепление травы и сухого асфальта даёт измеримо разный задний угол скольжения',surf.grass&&surf.grass.corner.rearSlipMeanAbsDeg>d.rearSlipMeanAbsDeg+.25&&Math.abs(surf.grass.corner.frontSteerDeg-d.frontSteerDeg)<.2);
 check('Разное сцепление под левыми и правыми колёсами даёт противоположное рыскание при перестановке сторон',r.split?.length===2&&r.split[0].yawDeg*r.split[1].yawDeg<0&&r.split.every(x=>Math.abs(x.yawDeg)>3&&x.materialCategories.length===2&&x.guards===0));
 check('Четыре стартовые полосы настоящего полигона совпадают с физическим покрытием колёс и телеметрией',ids.every(n=>{const l=r.playableLanes?.[n];return l&&l.queries>100&&l.wheelMaterials.every(k=>k===n)&&l.geometricWheelMaterials.every(k=>k===n)&&l.contactMaterialIds.length===1&&l.contactMaterialIds[0]===n&&l.displayed===n&&l.guards===0;}));
 check('Обычные повороты и разгоны не разбивают окна',r.straight.every(a=>a.glassStatus&&Object.values(a.glassStatus).every(x=>x===0))&&ids.every(n=>surf[n]?.corner.glassStatus&&Object.values(surf[n].corner.glassStatus).every(x=>x===0)));
 return A;}
const fmt=(x,k=2)=>Number.isFinite(x)?x.toLocaleString('ru-RU',{useGrouping:false,maximumFractionDigits:k}):'—';
function report(old,r,source){const out=[],add=(...s)=>out.push(...s);const k60=r.straight[2].frames['90Hz'];
 add('# Плавность хода и сцепление','',`Проверка отделяет два явления. Движение центра масс может быть ровным, даже если на экране один и тот же кадр шаговой физики повторяется, а следующий перескакивает вперёд. При ${fmt(r.straight[2].observedMeanKmh)} км/ч и 90 Гц среднеквадратичная **ошибка перемещения за один рисуемый кадр** составляет ${fmt(k60.held.rmsDisplacementErrorMm,1)} мм с удержанием последнего физического состояния и ${fmt(k60.production?.rmsDisplacementErrorMm,4)} мм с реальным интерполятором этой версии. Это геометрическая проверка, не обещание частоты кадров на каждом телефоне.`, '',
 '## Внутри физического расчёта','',
 'Для каждого опыта исправная машина сама разгоняется на ровном сухом участке. Медленный регулятор управляет только газом/тормозом. Около целевой скорости записываются точки с шагом 1/960 с в течение 1,65 с. Из каждого сигнала вычитается центрированное среднее за 111 подшагов (≈116 мс), чтобы не принять медленный разгон за дрожь. Столбцы ниже — RMS оставшейся быстрой компоненты; это не полный ход подвески и не погрешность скорости вообще.', '',
 '| Целевая скорость | Скорость центра масс, км/ч: R2 → сейчас | Высота кузова, мм: R2 → сейчас | Угол рыскания, °: R2 → сейчас | Суммарная реакция шин, % веса: R2 → сейчас |','|---:|---:|---:|---:|---:|');
 old.straight.forEach((v,i)=>{const a=v.physics,b=r.straight[i].physics;const f=(k,d)=>`${fmt(a[k].rms,d)} → ${fmt(b[k].rms,d)}`;add(`| ${v.target} | ${f('comSpeedKmh',4)} | ${f('bodyHeightMm',3)} | ${f('yawDeg',4)} | ${f('wheelGroundLoadPctWeight',2)} |`);});
 add('','## Образец физического шага на экране','',
 'Всем вариантам отрисовки передаётся **одна и та же** траектория. В контроле экран берёт последнее положение на сетке 120 Гц. В новой версии вызывается код игры `createPresentation().beforeStep()/sample(alpha)`. Сравнивается не абсолютное положение, а изменение положения между двумя соседними кадрами с физической траекторией в те же моменты; для интерполяции учтён неизбежный сдвиг на один шаг ≤8,34 мс. Сетки 60, 90, 144 Гц и повторяемые нерегулярные интервалы 10–24 мс проверяются отдельно. На ровных 60 Гц интервалы кратны шагу, поэтому старый дефект почти не заметен.', '',
 '| Скорость | Кадры | Ошибка перемещения, мм RMS: без → с интерполяцией | Полностью повторённые кадры: без → с |','|---:|---|---:|---:|');
 for(const a of r.straight)for(const [name,v] of Object.entries(a.frames)){add(`| ${a.target} | ${name==='irregular'?'неровные':name.replace('Hz',' Гц')} | ${fmt(v.held.rmsDisplacementErrorMm,3)} → ${fmt(v.production?.rmsDisplacementErrorMm,4)} | ${v.held.duplicateFrames} → ${v.production?.duplicateFrames??'—'} |`);}
 add('','## Сухой асфальт: тот же физический угол колёс','',
 'Цель — не получить меньший занос только уменьшением виртуального руля. Поэтому тест управляет педалями и поворачивает руль так, чтобы передние колёса на обеих версиях фактически заняли один угол. У задней оси измеряется угол между её скоростью относительно дороги и направлением качения задних колёс. Радиус получается из действительных скорости и рыскания, а не из предписанной траектории. Для проверки знака дуга в 40 км/ч повторяется с левым рулём.', '',
 '| Вариант | Фактическая скорость | Передние колёса | Задний угол скольжения | Радиус дуги |','|---|---:|---:|---:|---:|');
 for(const [a,b] of [[old.surfaces.dry.corner,r.surfaces.dry.corner],[old.dryFast,r.dryFast]])for(const [label,c] of [['R2',a],['Сейчас',b]])add(`| ${label} | ${fmt(c.meanSpeedKmh,1)} км/ч | ${fmt(c.frontSteerDeg)}° | ${fmt(c.rearSlipMeanAbsDeg)}° | ${fmt(c.actualRadiusM,1)} м |`);
 add('','## Материал под каждой шиной','',
 'Все машины естественно входят с сухой разгонной полосы примерно на 40 км/ч. На точке испытания под колёсами начинается выбранный однородный материал настоящей контактной модели. Полный рабочий тормоз удерживается до ≤1 км/ч; расстояние считается по траектории общего центра масс. В отдельной дуге регулятор поддерживает одинаковый целевой угол и скорость. Покрытия — наши опытные настройки. Принцип пространственной привязки и перехода от сцепления к скольжению описан в официальных [Ground Models](https://documentation.beamng.com/modding/levels/level_formats/groundmodels/), [Physics Materials](https://documentation.beamng.com/modding/materials/physics_materials/) и [Pressure Wheels](https://documentation.beamng.com/modding/vehicle/sections/wheels/); числа оттуда не переносились.','',
 '| Материал | Тормозной путь | Время | Средняя скорость на дуге | Задний угол скольжения | Радиус |','|---|---:|---:|---:|---:|---:|');
 for(const [id,title] of [['dry','Сухой асфальт'],['wet','Мокрый асфальт'],['gravel','Гравий'],['grass','Трава']]){const v=r.surfaces[id];add(`| ${title} | ${fmt(v.braking.distanceM)} м | ${fmt(v.braking.timeS)} с | ${fmt(v.corner.meanSpeedKmh,1)} км/ч | ${fmt(v.corner.rearSlipMeanAbsDeg)}° | ${fmt(v.corner.actualRadiusM,1)} м |`);}
 add('',`Продольная граница между полосами даёт более строгую проверку: под одной стороной сухой асфальт, под другой трава. После отпускания газа и полного торможения с тех же 40 км/ч поворот кузова составил ${fmt(r.split[0].yawDeg,1)}°; перестановка материалов дала ${fmt(r.split[1].yawDeg,1)}°. Это **игровой** результат без ABS/ESP, не прогноз поведения настоящего автомобиля. На игровом полигоне отдельно проверены стартовые положения всех четырёх полос: контактные точки колёс и показание материала совпали с выбранным участком.`,
 '','## Воспроизведение','', '```sh','node tests/road-regression.mjs --report','node --test tests/road-regression.test.mjs','```','',
 `Исходное сравнение с R2: ${source}. Для полностью независимого A/B запустите \`node tests/road-regression.mjs --baseline <каталог-проекта-R2> --report\`. SHA‑256 ходовой: R2 \`${old.hashes['running-gear']}\`; новая \`${r.hashes['running-gear']}\`. Рендер \`${r.hashes.presentation}\`.`, '',
 ...roadChecks(r).map(q=>(q.pass?'✓':'×')+' '+q.name), '',
 'Проверка не измеряет время до фотона на конкретном экране, качество мобильного GPU или физическую точность характеристик серийного седана. Отдельно: [локальные проверки стёкол](GLASS-TESTS.md), [деформация и отделение панелей](SHELL-TESTS.md).');
 return out.join('\n')+'\n';}
if(!process.env.NODE_TEST_CONTEXT&&process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){const a=process.argv.slice(2),get=k=>a.includes(k)?a[a.indexOf(k)+1]:null,cur=await inspectRoad(get('--root')||ROOT,get('--only')||'all'),old=get('--baseline')?await inspectRoad(get('--baseline'),get('--only')||'all'):null;
 const checks=(!get('--only')&&cur.hasPresentation&&cur.hasMaterials)?roadChecks(cur):[];
 if(a.includes('--report')){if(!cur.straight||!cur.split)throw Error('Use full new vehicle when writing the road report');const ref=old||JSON.parse(await readFile(join(ROOT,'tests/fixtures/road-r2.json'),'utf8')).measurement;
  if(ref.hashes['running-gear']!=='63ea7e3ab0adaf299da8096b3c761f8bde71308c70df3c097af9e8c1b9ea20bf')throw Error('Expected released R2 gear for baseline');
  await writeFile(join(ROOT,'docs/ROAD-TESTS.md'),report(ref,cur,old?'пересчитан тем же стендом':'из сохранённого воспроизводимого снимка'));}
 console.log(JSON.stringify({current:cur,baseline:old,checks},null,a.includes('--json')?0:2));if(checks.some(q=>!q.pass))process.exitCode=1;}
