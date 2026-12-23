import './r5-debug.css';
import {createDebugView} from './r5-debug-view.js';
import {checkBeam,geometryGauges,createMountGauges,beltGauge,distance,materialPoint,held,wheelRows,socketActive} from './r5-debug-data.js';
const modes={topology:'Все силовые пути',load:'Нагрузка силовых связей',plastic:'Остаточная деформация',contact:'Физические коллайдеры',mounts:'Крепления и опоры',broken:'Только разрывы и отказы',limits:'Аудит жёстких ограничений',geometry:'Геометрия каркаса'};
const legend={
 topology:'Синий: несущий кузов · зелёный: детали и шины · оранжевый: крепления · сиреневый: изгиб · красные концы: разрыв.',
 load:'Балки: красный + растяжение, синий − сжатие, серый ≈ 0; логарифмический цвет до 60 кН. Остальные: знак обобщённой силы, у опор — модуль. Число: «Щуп».',
 plastic:'Балки: синий при необратимом укорочении, красный при удлинении (насыщение ±22% L₀). Складки ±110 мм. Яркие красные концы: уже разорваны.',
 contact:'Синие сферы: узел–мир; бирюзовые рёбра: действующие самоколлизии; оранжевые точки/нормали: нагруженные пробы шин; серые контуры: мир.',
 mounts:'Оранжевый: передача силы; бледные лучи: узлы опорной ячейки; красный: выключенное соединение. Выберите опору в «Щупе».',
 broken:'Красные концы: разорваны балки, изгибы, рычаги или нити брекера; точки: отключённые опоры. Между осколками нет несущей линии. Повреждённый борт отмечен розовым.',
 limits:'Фиолетовый: без обычного критерия разрыва. Серый брекер имеет конечную прочность; розовые точки: только закреплённые узлы. Неподвижность ≠ фиксация.',
 geometry:'Цветные зоны: настоящие несущие элементы. Жёлтые хорды соединяют измеряемые точки; это линейки, а не физические связи.'};
const tabs={summary:'Сводка и контакт',energy:'Баланс энергии',mass:'Масса и инерция',wheels:'Четыре колеса',mechanics:'Механика после удара',mounts:'Смещение креплений',geometry:'Размеры конструкции',breaks:'Журнал разрывов',probe:'Щуп элемента'};
const families={beam:'Балка',node:'Узел',fold:'Изгиб',socket:'Опора',member:'Рычаг / стойка',belt:'Связь шины',bead:'Плечо шины',film:'Опора стекла'};
const zlabel={bumperReinforcement:'усилитель бампера',crashBox:'краш-бокс',rail:'лонжерон',subframe:'подрамник',firewall:'моторный щит',sill:'порог',floor:'пол',tunnel:'тоннель',pillar:'стойка',roof:'крыша',bootFloor:'пол багажника',rearRail:'задний лонжерон'};
const lossCodes={'local-tensile-tear':'разрыв при растяжении','local-compressive-fold':'предел смятия','ductile-exhaustion':'накопленное пластическое повреждение','same-fastener':'другое направление того же крепежа','local-cast-pedestal-neck':'перегиб шейки опоры','local-opening-limit':'предел раскрытия','local-cohesive-work':'исчерпана работа отрыва','part-fasteners-released':'крепления детали отпущены','support-leg-fractured':'оторвано направление опоры','degenerate-fold-area':'выродилась опорная площадь','arm buckling':'залом рычага','joint pullout':'вырван шарнир','cord rupture':'разрыв нити брекера','cord fatigue':'накопленное повреждение брекера'};
const loss=k=>k?(lossCodes[k]||k):'н/д';
const unit=(n,d=0)=>Number.isFinite(n)?Number(n).toFixed(d).replace(/^-0(?:\.0+)?$/,(s)=>s.slice(1)):'н/д';
const pct=n=>Number.isFinite(n)?unit(n*100,1)+'%':'н/д',mm=n=>unit(Number.isFinite(n)?n*1000:NaN,1),mult=(n,k)=>Number.isFinite(n)?n*k:null;
const el=(s,cl,t)=>{const a=document.createElement(s);if(cl)a.className=cl;if(t!=null)a.textContent=t;return a;};
function option(n,s){const o=el('option',null,s);o.value=n;return o;}
function choice(id,label,items){const s=el('select');s.id=id;s.setAttribute('aria-label',label);for(const [v,t] of Object.entries(items))s.append(option(v,t));return s;}
export function createPhysicsDebug(scene,car,model){
 const {sim,gear}=car,view=createDebugView(scene,car),mountGauges=createMountGauges(sim),N=sim.nodes,B=sim.beams,F=sim.folds,Q=sim.sockets;
 const debug=el('section','s4-inspector');debug.id='s4-debug';debug.setAttribute('aria-label','Диагностика физической модели');debug.lang='ru';debug.hidden=true;
 const head=el('button','s4d-head'),cap=el('span'),lamp=el('i'),label=el('b',null,'Физика'),status=el('small',null,'КАРКАС'),chev=el('span','s4d-chev');
 head.id='s4d-expand';head.type='button';head.setAttribute('aria-controls','s4d-content');cap.append(lamp,label,status);head.append(cap,chev);
 const content=el('div','s4d-content');content.id='s4d-content';const controls=el('div','s4d-controls');
 const modeBox=choice('s4d-mode','Что показать',modes),scopeBox=choice('s4d-scope','Область физического каркаса',{all:'Весь автомобиль'});
 const parts=el('optgroup');parts.label='Деталь';for(const p of Object.keys(sim.parts))parts.append(option(p,p));scopeBox.append(parts);
 const zones=el('optgroup');zones.label='Несущая зона';for(const z of new Set(B.filter(b=>b.part==='chassis'&&b.zone).map(b=>b.zone)))zones.append(option('zone:'+z,zlabel[z]||z));if(zones.children.length)scopeBox.append(zones);
 const cycle=el('button','s4d-cycle','›');cycle.type='button';cycle.id='s4d-cycle';cycle.title='Следующий слой';cycle.setAttribute('aria-label','Следующий слой');const mq=el('div','s4d-mode-ctl');mq.append(modeBox,cycle);
 const wrap=(title,x)=>{const l=el('label');l.append(el('span',null,title),x);return l;};controls.append(wrap('СЛОЙ',mq),wrap('ОБЛАСТЬ',scopeBox));
 const key=el('div','s4d-key'),legendBox=el('details','s4d-legend');legendBox.open=!matchMedia('(pointer:coarse)').matches;legendBox.append(el('summary',null,'Обозначения'),key);
 const save=el('button','s4d-export','Сохранить полный снимок JSON');save.type='button';save.id='s4d-export';const tabBox=choice('s4d-tab','Что измерить',tabs),data=el('pre','s4d-data');data.id='s4d-data';data.setAttribute('aria-live','off');
 const probeBar=el('div','s4d-probe'),fam=choice('s4d-family','Тип элемента',families),back=el('button',null,'−'),next=el('button',null,'+'),num=el('input');
 for(const [b,t] of [[back,'Предыдущий элемент'],[next,'Следующий элемент']]){b.type='button';b.setAttribute('aria-label',t);}
 back.id='s4d-prev';next.id='s4d-next';num.id='s4d-id';num.type='number';num.inputMode='numeric';num.min=0;num.step=1;num.setAttribute('aria-label','Глобальный номер элемента (с нуля)');
 probeBar.append(fam,back,num,next);content.append(controls,legendBox,wrap('ТЕЛЕМЕТРИЯ',tabBox),probeBar,data,save);debug.append(head,content);document.getElementById('hud').append(debug);
 const readHook=new URLSearchParams(location.search).has('inspect');
 let active=false,expanded=!matchMedia('(pointer:coarse)').matches,lastRead=-Infinity,pick=null,snap=null;
 const entries={beam:B,node:N,fold:F,socket:Q,member:[],belt:[],bead:[],film:[]};for(const w of gear.wheels){const mem=Array.isArray(w.members)?w.members:Object.values(w.members||{});
  for(const q of mem)entries.member.push({w,q});for(const l of w.links)entries.belt.push({w,l});for(const st of w.states)entries.bead.push({w,st});}
 for(const pane of Object.values(car.glass?.panes||{}))for(const q of pane.modes)entries.film.push({part:pane.hostName,pane,q});
 function fits(scope,p,i,fam){if(scope==='all')return true;if(scope.startsWith('zone:')){const z=scope.slice(5);if(fam==='beam')return p.zone===z;
   if(fam==='node')return B.some(b=>b.zone===z&&(b.a===i||b.b===i));if(fam==='fold')return B.some(b=>b.zone===z&&(b.a===p.b||b.b===p.b));return false;}
  return p.part===scope||p.w&&['wheel_'+p.w.key,'tyre_'+p.w.key].includes(scope);}
 let ids=[];
 function listKinds(){const f=fam.value,arr=entries[f];ids=[];for(let i=0;i<arr.length;i++)if(fits(scopeBox.value,arr[i],i,f))ids.push(i);
  const id=ids.includes(+num.value)?+num.value:ids[0];num.value=id??'';num.disabled=next.disabled=back.disabled=!ids.length;num.max=Math.max(0,arr.length-1);
  pick=tabBox.value==='probe'&&id!=null?{family:f,id}:null;}
 function selected(){if(!pick)return null;const t=entries[pick.family][pick.id];if(!t)return null;
  if(pick.family==='beam')return checkBeam(t,sim);
  if(pick.family==='node')return {id:t.id,part:t.part,tag:t.tag,massKg:t.mass,fixed:held(t),x:t.x,y:t.y,z:t.z,vx:t.vx,vy:t.vy,vz:t.vz,radius:t.radius,contact:t.contact};
  if(pick.family==='fold')return {id:pick.id,part:t.part,points:[t.a,t.b,t.c,t.w],forceN:t.forceN??null,setM:t.plastic,elasticM:t.last-t.rest,broken:t.broken,loss:t.breakReason||null};
  if(pick.family==='socket'){const a=materialPoint(t);return {id:pick.id,part:t.part,role:t.role,node:t.node.id,base:t.base.map(n=>n.id),forceN:socketActive(t,sim)?t.forceN??null:0,dx:t.node.x-a.x,dy:t.node.y-a.y,dz:t.node.z-a.z,travelM:distance(t.node,a),workJ:t.work,loss:t.breakReason||null,failedAt:t.breakStep??null,active:socketActive(t,sim)};}
  if(pick.family==='member'){const {w,q}=t;return {id:pick.id,part:w.key,role:q.name,node:w.hub,anchor:q.anchor,forceN:q.force??q.forceN??null,setM:q.plastic,damage:q.damage,broken:q.broken,loss:q.reason,failedAt:q.failureAtS};}
  if(pick.family==='bead'){const {w,st}=t;return {id:pick.id,part:w.key,node:st.n.id,hub:w.hub,radialN:st.radialN??null,tangentN:st.tangentN??null,lateralN:st.lateralN??null,cordSetM:st.cordSet??0,torn:!!st.beadTorn};}
  if(pick.family==='film'){const {pane,q}=t,on=!(pane.open||pane.stage>=2&&pane.material==='tempered');return {id:pick.id,part:pane.hostName,nodes:[q.p,q.a,q.b,q.c].map(n=>n.id),forceN:on?q.forceN??null:0,deflectionM:on?q.d??null:null,active:on};}
  const {w,l}=t;return {id:pick.id,part:w.key,...beltGauge(l)};}
 function read(){const e=car.physicsEnergy?.()??sim.energy?.read?.()??null,hit=sim.lastImpact,contact=car.contacts.stats(),geometry=geometryGauges(car).map(({a,b,...x})=>x);
  const mounts=mountGauges(),wheels=wheelRows(gear),events=[];let totalBreaks=0;
  for(let i=0;i<B.length;i++)if(B[i].broken){const b=B[i];totalBreaks++;if(fits(scopeBox.value,b,i,'beam'))events.push({family:'beam',id:i,part:b.part,zone:b.zone||b.kind,reason:b.breakReason||null,step:b.breakStep??null,forceN:b.breakForceN??null});}
  const beamEvents=events.length;for(const [family,items] of [['fold',F],['socket',Q]])for(let i=0;i<items.length;i++){const q=items[i];if((q.broken||q.off)&&fits(scopeBox.value,q,i,family))events.push({family,id:i,part:q.part,zone:q.role||null,reason:q.breakReason||null,step:q.breakStep??null,forceN:q.breakForceN??null});}
  for(let i=0;i<entries.member.length;i++){const t=entries.member[i];if(t.q.broken&&fits(scopeBox.value,t,i,'member'))events.push({family:'member',id:i,part:'wheel_'+t.w.key,zone:t.q.name,reason:t.q.reason||null,step:Number.isFinite(t.q.failureAtS)?Math.round(t.q.failureAtS*sim.hz):null,forceN:t.q.failureForceN??null});}
  for(let i=0;i<entries.belt.length;i++){const t=entries.belt[i];if(t.l.broken&&fits(scopeBox.value,t,i,'belt'))events.push({family:'belt',id:i,part:'tyre_'+t.w.key,zone:null,reason:t.l.breakReason??null,step:t.l.breakStep??null,forceN:t.l.breakForceN??null});}
  events.sort((a,b)=>(b.step??-1)-(a.step??-1)||b.id-a.id);return {clock:car.clock,step:sim.stepIndex,energy:e,contact,hit:hit.serial?{...hit}:null,geometry,mounts,wheels,mass:gear.massProperties?.(totalBreaks)??null,mechanical:gear.mechanical?{...gear.mechanical}:null,selected:selected(),totalBreaks,beamEvents,events};}
 function print(){if(!snap)return;const s=view.stats,e=snap.energy,h=snap.hit,t=tabBox.value,lines=[];const add=x=>lines.push(x);
  if(t==='summary'){
   add(`Шаг ${snap.step} · t ${unit(snap.clock,2)} с`);add(`Массы ${s.nodes}/${s.totalNodes} · закреплено ${s.pinned}`);add(`Балки ${s.beams}/${s.totalBeams} · порвано ${s.breaks}`);
   if(s.mode==='broken'){add(`Изгибы: ${s.brokenFolds} · опоры выключены: ${s.inactiveSockets}`);add(`Рычаги / стойки: ${s.brokenMembers} · разрывы брекера ${s.brokenBelts} · повреждённый борт ${s.tornBeads}`);}
   else if(s.mode==='limits'){add(`Односторонние упоры: ${s.conditionalSeats} (разгружено ${s.idleSeats})`);add(`Неограниченные балки (кроме упоров): ${s.unlimitedOther}`);add(`Нити брекера: конечная прочность ${s.finiteBelts}/${s.belts} · без критерия ${s.belts-s.finiteBelts}`);add(`Пути плеч шины: ${s.beadPaths} · разрывы брекера ${s.brokenBelts} · повреждённый борт ${s.tornBeads}`);}
   else if(s.mode==='contact'){add(`Самоколлизии: ${s.contactFaces} граней, ${s.inactiveFaces} выключено`);add(`Сферы кузова ${s.worldSpheres} · протектора ${s.treadSpheres} · ободы ${s.rimEllipsoids}`);add(`Арки: ${s.archTests} проб · ${s.activeArchPairs} активных пар`);add(`Пробы стёкол ${s.glassSamples} · нагруженных шин ${s.roadSamples}`);add(`Мир: ${s.worldBoxes} боксов, ${s.poles} столб, ${s.rigHeads} головки`);}
   else {add(`Изгибы ${s.folds} · опоры ${s.sockets} · подвеска ${s.suspensionPaths}`);add(`Ленты ${s.belts} · пути от ступиц ${s.beadPaths}`);}
   add(h?`Последний удар: ${h.part} · ${unit(h.impulse,1)} Н·с`:'Удар выше порога записи: ещё не было');add(`Самоконтакт: ${snap.contact.impulses} имп., Σ ${unit(snap.contact.normalImpulseNs,1)} Н·с`);
  }else if(t==='energy'){
   if(!e)add('Данные баланса недоступны.');else{add(`Узлы: ${unit(e.massKg)} кг · отсчёт с шага ${e.referenceStep??'н/д'}`);if(e.accountingValid===false)add('Баланс недостоверен: был численный сброс.');
    for(const [title,k] of [['Кинетика узлов','kineticJ'],['  поступательная','bulkTranslationJ'],['  вращение','bulkRotationJ'],['  внутреннее движение','internalMotionJ'],['Вращение ободов¹','wheelSpinJ'],['Упругая: связи + опоры','elasticJ'],['Работа пластики, Σ','plasticJ'],['Разрушение, Σ','fractureJ'],['Демпфирование, Σ','beamDampingJ'],['Нормальный контакт, Σ','contactNormalLossJ'],['Трение контакта, Σ','contactFrictionLossJ'],['Самоконтакт, Σ','selfContactLossJ'],['Внешняя работа, Σ','externalWorkJ'],['Невязка баланса²','balanceResidualJ']])add(`${title}: ${unit(mult(e[k],.001),2)} кДж`);
    add(`Мир → узлы, Σ |Jn|: ${unit(e.contactImpulseNs,1)} Н·с`);if(e.contactImpulseVectorNs){const j=e.contactImpulseVectorNs;add(`Jxyz контакта: ${unit(j.x)} / ${unit(j.y)} / ${unit(j.z)} Н·с`);}add('¹ Вне баланса узлов. ² Не названа поглощением.');}
  }else if(t==='mass'){const m=snap.mass;if(!m)add('Данные связной массы недоступны.');else{add(`Масса всех узлов ${unit(m.inventoryKg,1)} кг`);add(`Связно с центральной точкой пола ${unit(m.connectedKg,1)} кг / ${m.connectedNodes} узлов`);add(`Отделилось ${unit(m.disconnectedKg,1)} кг`);const c=m.centerBodyM,I=m.tensorBodyKgM2;add(`ЦМ связной части в осях кузова XYZ: ${unit(c.x,3)} / ${unit(c.y,3)} / ${unit(c.z,3)} м`);add(`Ixx/Iyy/Izz: ${unit(I.xx,1)} / ${unit(I.yy,1)} / ${unit(I.zz,1)} кг·м²`);add(`Ixy/Ixz/Iyz: ${unit(I.xy,1)} / ${unit(I.xz,1)} / ${unit(I.yz,1)} кг·м²`);add('Тензор относительно ЦМ связной части; инерция ободов включена.');}
  }else if(t==='wheels'){for(const w of snap.wheels){add(`${w.id} · ${w.attached?'на подвеске':'отрыв'} · ${w.grounded?w.surface:'нет контакта'}`);add(`  N дороги ${unit(w.roadLoadN)} Н · скольжение ${unit(w.slipMps,2)} м/с`);add(`  κ ${pct(w.slipRatio)} · α ${unit(w.angleDeg,1)}° · сцепление ${pct(w.usage)} · ход ${mm(w.travelM)} мм`);add(`  Разрывы брекера ${w.brokenCordCount??'н/д'} · борт ${w.tornShoulders} · прокол ${w.punctured?'да':'нет'}`);add(`  Fx/Fy ${unit(w.fxN)} / ${unit(w.fyN)} Н · стаб. ${unit(w.antirollN)} Н · арка ${unit(w.archNormalN)} Н`);}}
  else if(t==='mechanics'){const m=snap.mechanical;if(!m)add('Данные силового агрегата недоступны.');else{add(`ДВС ${pct(m.engine)} · КП ${pct(m.gearbox)} · радиатор ${pct(m.radiator)}`);add(`ОЖ ${unit(m.coolantL,2)} л · ${unit(m.temperatureC,1)} °C`);}
   for(const w of snap.wheels){const z=w.mechanical;if(!z){add(`${w.id}: н/д`);continue;}add(`${w.id} · тормоз ${pct(z.brake)} · привод ${pct(z.shaft)}`);add(`  Схождение ${unit(mult(z.toeRad,180/Math.PI),2)}° · развал ${unit(mult(z.camberRad,180/Math.PI),2)}°`);add(`  Арка ${unit(z.archNormalN)} Н / ${unit(z.archTorqueNm,1)} Н·м`);}}
  else if(t==='geometry'){for(const g of snap.geometry){add(`${g.name}: ${unit(g.currentM,3)} м`);add(`  Δ от заводской ${mm(g.deltaM)} мм`);}}
  else if(t==='mounts'){const arr=snap.mounts.filter(g=>scopeBox.value==='all'||g.part===scopeBox.value).sort((a,b)=>(b.displacementM??-1)-(a.displacementM??-1));
   add('Смещение и поворот по узлам опор*');for(const g of arr)add(`${g.part}→${g.receiver}: ${mm(g.displacementM)} мм · ${unit(g.rotationDeg,1)}° · ${g.surviving}/${g.total}`);if(!arr.length)add('Для области нет группы креплений.');add('* Относительно местных точек ответной детали; вырожденный базис = н/д.');}
  else if(t==='breaks'){add(`Балки: ${snap.beamEvents} в области / ${snap.totalBreaks} всего. Прочие отказы в области: ${snap.events.length-snap.beamEvents}`);if(!snap.events.length)add('Ни одной записи.');for(const q of snap.events.slice(0,18)){add(`${families[q.family]} #${q.id} ${q.part} · шаг ${q.step??'н/д'}`);add(`  ${loss(q.reason)} · ${unit(mult(q.forceN,.001),2)} кН`);}if(snap.events.length>18)add('Последние 18 по шагу. Любой ID: «Щуп». Все данные: снимок JSON.');}
  else if(t==='probe'){const p=snap.selected;if(!p)add('Таких элементов в выбранной области нет.');else{add(`${families[pick.family]} #${p.id} · ${p.part}`);
   if(pick.family==='beam'){add(`${p.zone??p.kind} · ${typeof p.material==='string'?p.material:'материал н/д'} · узлы ${p.a} → ${p.b}`);add(`L₀ ${unit(p.L0,3)} / Lп ${unit(p.Lp,3)} / L ${unit(p.L,3)} м`);add(`F ${p.measured?'осевая':'упругая (оценка)'}: ${unit(mult(p.forceN,.001),3)} кН`);add(`εупр ${pct(p.elasticStrain)} · ΔLп ${mm(p.setM)} мм`);add(`Текучесть +${pct(p.yieldStrain)} / −${pct(p.yieldCompression)} · ${p.oneWay?'односторонний упор':'разрыв +'+pct(p.breakStrain)+' / −'+pct(p.breakCompression)}`);add(p.broken?`Разрыв: ${loss(p.loss)}; шаг ${p.breakStep??'н/д'}; ${unit(mult(p.breakForceN,.001),2)} кН`:p.on?'Связь действует':'Опора разгружена');}
   else if(pick.family==='node'){add(`Масса ${unit(p.massKg,2)} кг · фиксация ${p.fixed?'да':'нет'}`);add(`XYZ: ${unit(p.x,2)} / ${unit(p.y,2)} / ${unit(p.z,2)} м`);add(`v: ${unit(p.vx,2)} / ${unit(p.vy,2)} / ${unit(p.vz,2)} м/с`);add(`Тег: ${p.tag||'нет'} · сфера мира ${p.contact?mm(p.radius)+' мм':'отключена'}`);}
   else if(pick.family==='socket'){add(`${p.role} · узел ${p.node} · ячейка ${p.base.join('/')}`);add(`F ${unit(mult(p.forceN,.001),3)} кН · ход ${mm(p.travelM)} мм`);add(`ΔXYZ: ${mm(p.dx)} / ${mm(p.dy)} / ${mm(p.dz)} мм`);add(`Работа отрыва ${unit(p.workJ,2)} Дж · ${p.active?'удерживает':'выключена: '+(loss(p.loss))}`);}
   else if(pick.family==='fold'){add(`Точки ${p.points.join('/')} · F ${unit(mult(p.forceN,.001),3)} кН`);add(`Упругий ход ${mm(p.elasticM)} мм · остаток ${mm(p.setM)} мм`);add(p.broken?`Разрыв: ${loss(p.loss)}`:'Действует');}
   else if(pick.family==='member'){add(`${p.role} · узлы ${p.node}/${p.anchor}`);add(`F ${unit(mult(p.forceN,.001),3)} кН · ΔLп ${mm(p.setM)} мм`);add(`${p.broken?'Разрыв: '+(loss(p.loss)):'Действует'} · повреждение ${pct(p.damage)}`);}
   else if(pick.family==='bead'){add(`Узлы ${p.hub}/${p.node} · Fрад/Fкас/Fбок ${unit(p.radialN)} / ${unit(p.tangentN)} / ${unit(p.lateralN)} Н`);add(`Остаток корда: ${mm(p.cordSetM)} мм · ${p.torn?'корд повреждён':'корд цел'}`);}
   else if(pick.family==='film'){add(`Точки ${p.nodes.join('/')} · F ${unit(p.forceN)} Н`);add(`Прогиб ${mm(p.deflectionM)} мм · ${p.active?'действует':'выключена'}`);}
   else {add(`Узлы ${p.nodes.join('/')} · L ${unit(p.lengthM,3)} / L₀ ${unit(p.designM,3)} м`);add(`Lп ${unit(p.restM,3)} м · остаток ${mm(p.setM)} мм · F ${unit(p.forceN)} Н`);add(`ε ${pct(p.strain)} · пики +${pct(p.peakTension)} / −${pct(p.peakCompression)} · накоплено ${pct(p.damage)}`);add(p.finite?(p.broken?'Разрыв: '+loss(p.reason):'Нить брекера действует; прочность конечна.'):'Отдельный критерий разрыва недоступен.');}}}
  const txt=lines.join('\n');if(data.textContent!==txt)data.textContent=txt;
 }
 function refresh(ms=performance.now(),force=false){if(!active)return;view.update(modeBox.value,scopeBox.value,pick);if(force||(expanded||readHook)&&ms-lastRead>=230){snap=read();lastRead=ms;if(expanded)print();}}
 function panel(){head.setAttribute('aria-expanded',String(expanded));chev.textContent=expanded?'Свернуть ▴':'Панель ▾';content.hidden=!expanded;debug.dataset.open=String(expanded);probeBar.hidden=tabBox.value!=='probe';key.textContent=legend[modeBox.value];}
 function changed(){listKinds();panel();refresh(performance.now(),true);}
 save.onclick=()=>{if(!active)return;const sample=read();const raw={format:'S4/R5 physics snapshot 1',units:'SI; angles marked Deg in degrees, all other angles in radians',
   reference:'World XYZ, Y up. Export reads the solver; no renderer transforms or preset speeds.',...sample,
   nodes:N.map(n=>({id:n.id,part:n.part,tag:n.tag,xyz:[n.x,n.y,n.z],rest:[n.rx,n.ry,n.rz],velocity:[n.vx,n.vy,n.vz],massKg:n.mass,fixed:held(n),radiusM:n.contact?n.radius:null,tyreObstacleRadiusM:n.tyreObstacleContact?n.tyreRadius:null})),
   beams:B.map((b,i)=>checkBeam(b,sim,i)),folds:F.map((q,id)=>({id,part:q.part,nodes:[q.a,q.b,q.c,q.w],elasticM:q.last-q.rest,setM:q.plastic,forceN:q.forceN??null,broken:q.broken,reason:q.breakReason??null,breakStep:q.breakStep??null})),
   sockets:Q.map((q,id)=>{const a=materialPoint(q);return {id,part:q.part,role:q.role,node:q.node.id,base:q.base.map(n=>n.id),weights:[...q.w],offsetM:[q.node.x-a.x,q.node.y-a.y,q.node.z-a.z],forceN:socketActive(q,sim)?q.forceN??null:0,active:socketActive(q,sim),reason:q.breakReason??null,breakStep:q.breakStep??null};}),
   suspension:entries.member.map(({q,w},id)=>({id,wheel:w.key,name:q.name,anchor:q.anchor,hub:w.hub,forceN:q.force,plasticM:q.plastic,broken:q.broken,reason:q.reason??null,failureAtS:q.failureAtS??null})),
   tyreBelts:entries.belt.map(({w,l},id)=>({id,wheel:w.key,...beltGauge(l)})),tyreShoulders:entries.bead.map(({w,st},id)=>({id,wheel:w.key,hub:w.hub,node:st.n.id,radialN:st.radialN??null,tangentN:st.tangentN??null,lateralN:st.lateralN??null,cordSetM:st.cordSet??0,cordTorn:!!st.beadTorn})),glazingModes:entries.film.map(({pane,q},id)=>({id,pane:pane.id,nodes:[q.p,q.a,q.b,q.c].map(n=>n.id),forceN:pane.open||pane.stage>=2&&pane.material==='tempered'?0:q.forceN??null})),
   rawNote:'Energy totals start at referenceStep; balanceResidualJ is signed unexplained work, not plastic energy. Null = unavailable. Section chords are not chassis constraints.'};
   const link=document.createElement('a'),url=URL.createObjectURL(new Blob([JSON.stringify(raw)],{type:'application/json'}));link.href=url;link.download=`s4-physics-step-${sim.stepIndex}.json`;link.click();setTimeout(()=>URL.revokeObjectURL(url),4000);};
 cycle.onclick=()=>{modeBox.selectedIndex=(modeBox.selectedIndex+1)%modeBox.options.length;changed();};
 head.onclick=()=>{expanded=!expanded;panel();if(expanded)refresh(performance.now(),true);};
 for(const x of [modeBox,scopeBox,tabBox,fam])x.addEventListener('change',()=>{changed();x.blur();});
 back.onclick=()=>{if(ids.length){num.value=ids[(ids.indexOf(+num.value)+ids.length-1)%ids.length];changed();}};
 next.onclick=()=>{if(ids.length){num.value=ids[(ids.indexOf(+num.value)+1)%ids.length];changed();}};
 num.onchange=changed;debug.addEventListener('keydown',evt=>{if(evt.target===num||evt.target.tagName==='SELECT'){evt.stopPropagation();if(evt.key==='Enter'){evt.target.blur();changed();}}});
 let disposed=false;panel();listKinds();return {dispose(){if(disposed)return;disposed=true;if(active){sim.energy?.stop?.();delete document.documentElement.dataset.physicsDebug;active=false;}view.dispose();debug.remove();snap=null;},set(on){if(!!on===active)return;active=!!on;if(active){car.physicsEnergyBaseline?.();document.documentElement.dataset.physicsDebug='on';}else{sim.energy?.stop?.();delete document.documentElement.dataset.physicsDebug;}
   debug.hidden=!active;view.set(active);if(active)refresh(performance.now(),true);},refresh,get active(){return active;},inspect(){if(!active)return {active:false,solidHidden:!model.group.visible};
  return {active:true,solidHidden:!model.group.visible,expanded,tab:tabBox.value,pick:pick&&{...pick},view:{...view.stats},sample:structuredClone(snap)};}};
}
