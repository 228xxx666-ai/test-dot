/** Six local virtual contact fixtures. No calls to damage a pane directly.
 * These are instrumented in-game material checks, not claims about the strength
 * of any real glass. The position and response of each pane are read from the
 * same vehicle and Three.js meshes used in the playable build.
 */
import * as THREE from 'three';import {createVehicle} from '../src/vehicle.js';import {createSedan} from '../src/sedan.js';
import {createWorld,stationStart} from '../src/world.js';
import {writeFile,readFile} from 'node:fs/promises';import {createHash} from 'node:crypto';import {damageSVG} from './damage-svg-harness.mjs';import {resolve} from 'node:path';import {pathToFileURL} from 'node:url';
const widgetKeys={front:'glassFront',rear:'glassRear',FL:'glassFL',FR:'glassFR',RL:'glassRL',RR:'glassRR'};
const ids=['front','rear','FL','FR','RL','RR'],DT=1/120;
const P=(x=0,y=0,z=0)=>({x,y,z}),sub=(a,b)=>P(a.x-b.x,a.y-b.y,a.z-b.z),plus=(a,b,k=1)=>P(a.x+k*b.x,a.y+k*b.y,a.z+k*b.z),
 dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z,norm=a=>Math.hypot(a.x,a.y,a.z),unit=a=>{const s=norm(a);return P(a.x/s,a.y/s,a.z/s);},cross=(a,b)=>P(a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x),
 pack=o=>JSON.parse(JSON.stringify(o,(k,v)=>typeof v==='number'&&!Number.isInteger(v)?+v.toFixed(5):v));
function collisionWorld(){let probe=null,within=0,glassContacts=0,otherContacts=0;const votes={};return {height:()=>0,normal:()=>({x:0,y:1,z:0}),grip:()=>1,set(p){probe=p;},contact(x,y,z,r,node){if(!probe)return null;
 const dx=x-probe.x,dy=y-probe.y,dz=z-probe.z,R=probe.radius+r,d=Math.hypot(dx,dy,dz);if(d>=R)return null;within++;
 if(node?.tag==='glass-surface')glassContacts++;else if(node?.part){otherContacts++;votes[node.part]=(votes[node.part]||0)+1;}
 return {nx:d>1e-8?dx/d:1,ny:d>1e-8?dy/d:0,nz:d>1e-8?dz/d:0,depth:R-d,type:'round-fixture'};},counters:()=>({within,glassContacts,otherContacts,groups:Object.keys(votes)})};}
function fixed(car,secs,input={}){for(let i=0,n=Math.round(secs/DT);i<n;i++)car.step(DT,input);}
const uv={front:[.21,.52],rear:[.79,.52],FL:[.50,.52],FR:[.50,.52],RL:[.50,.52],RR:[.50,.52]};
function meshInfo(s,id){const sh=s.group.getObjectByName('Optical pane '+id),mr=s.group.getObjectByName('Local fracture / '+id);if(!sh||!mr)return null;const p=mr.geometry.attributes.position;return{sheetVisible:sh.visible,markVisible:mr.visible,crackVertices:p?.count||0};}
export function strike(id,vn,{visual=false}={}){const world=collisionWorld(),c=createVehicle({world,x:0,y:.002,z:0,yaw:0});if(!c.glass)throw Error('Glazing must be integrated into production createVehicle');fixed(c,1.3,{brake:.68});
 const g=c.glass,[u,v]=uv[id],pt=g.point(id,u,v),qU=sub(g.point(id,u+.02,v),g.point(id,u-.02,v)),qV=sub(g.point(id,u,v+.02),g.point(id,u,v-.02));let n=unit(cross(qU,qV));const centre=c.pose();if(dot(n,sub(pt,P(centre.x,centre.y+.76,centre.z)))<0)n=plus(P(),n,-1);
 const move=unit(P(n.x,0,n.z)),normalFactor=dot(move,n);const speed=vn/normalFactor;
 // A specified lateral / fore-aft starting velocity is intentional ONLY in this isolated
 // glass impact test, akin to a test sled. The road/steering/crash tests use real power.
 // Centre the hard point on the moving sheet at the first 120-Hz sample.
 // Offsetting only along a slanted windshield normal would make a horizontally
 // moving test sled graze a different UV cell and would not measure the intended incidence.
 const R=.070,atHit=plus(pt,move,speed*DT);world.set({...plus(atHit,n,R+.014-.006),radius:R});c.sim.setVelocity(move.x*speed,0,move.z*speed);
 const scene=visual?new THREE.Scene():null,sedan=scene?createSedan(scene,c):null,initial=sedan?meshInfo(sedan,id):null;let stage1=null,stage2=null,highest=0,firstChanged=null;
 for(let i=0;i<115;i++){if(i===4)world.set(null);c.step(DT,{});const st=g.panes[id].stage;
  if(st>highest){highest=st;if(firstChanged===null)firstChanged=(i+1)*DT;if(sedan){sedan.update(DT);const state=meshInfo(sedan,id);if(st===1)stage1=state;if(st===2)stage2=state;}}
 }
 if(sedan)sedan.update(DT);const final=sedan?meshInfo(sedan,id):null,others=Object.fromEntries(ids.filter(k=>k!==id).map(k=>[k,g.panes[k].stage]));
 const events=g.events.map(e=>({pane:e.pane,type:e.type,u:e.u,v:e.v,reason:e.reason,msFromStart:1000*(e.time-1.3)})),pane=g.panes[id];
 const telem=c.telemetry(),map=visual?damageSVG()(telem):null,key=widgetKeys[id];
 const widget=map?{key,own:map[key],others:ids.filter(i=>i!==id).map(i=>map[widgetKeys[i]]),event:telem.statusEvents.some(m=>m.part===key)}:null;
 const rr={id,widget,material:pane.material,nominalNormalMps:vn,sledMps:speed,uv:[u,v],firstChangedS:firstChanged,stage:pane.stage,open:pane.open,others,events,contact:world.counters(),visual:sedan?{initial,stage1,stage2,final,allOtherSheetsVisible:ids.filter(x=>x!==id).every(x=>meshInfo(sedan,x).sheetVisible)}:null,
  clips:c.sim.stats().guardHits,otherBroken:c.sim.beams.filter(b=>b.broken&&b.part!==pane.hostName).length};
 c.reset({x:0,z:0,y:.002,yaw:0});if(sedan)sedan.update(DT);rr.resetIsClean=ids.every(k=>g.panes[k].stage===0&&!g.panes[k].open)&&g.events.length===0&&(!sedan||ids.every(k=>{const a=meshInfo(sedan,k);return a.sheetVisible&&!a.markVisible;}));if(sedan)sedan.dispose();return pack(rr);}
function negative(){const world=collisionWorld(),c=createVehicle({world,x:0,z:0,y:.002,yaw:0});fixed(c,1.3,{brake:.68});const p=c.sim.parts.frontBumper.nodes.map(i=>c.sim.nodes[i]).reduce((a,v)=>v.z<a.z?v:a);
 world.set({x:p.x,y:p.y,z:p.z-.17,radius:.075});c.sim.setVelocity(0,0,-3.3);fixed(c,.075);world.set(null);fixed(c,.25);return {contact:world.counters(),stages:c.glass.summary().stages,clips:c.sim.stats().guardHits};}
function playableStation(index){
 const w=createWorld(),c=createVehicle({world:w,...stationStart(3,1,0,index),y:.002});
 for(let k=0;k<70;k++)c.step(DT,{brake:.68});let contact=false,entryKmh=null,after=0;
 for(let k=0;k<1550&&after<55;k++){
  const vel=c.pose().velocity;c.step(DT,{throttle:contact?0:1});
  if(!contact&&c.glass.serial){contact=true;entryKmh=3.6*Math.hypot(vel.x,vel.z);}if(contact)after++;}
 return pack({stages:c.glass.summary().stages,entryKmh,swingRetracted:w.rigs[index].retracted,
  impulseNs:w.rigs[index].impulse,events:c.glass.events.map(e=>e.pane+':'+e.type),clips:c.sim.stats().guardHits});
}
export function inspectGlass(){const weak=ids.map(id=>strike(id,id==='front'?3.45:3.1)),strong=ids.map(id=>strike(id,6.6,{visual:true})),neg=negative(),playable=[playableStation(0),playableStation(1)];const criteria=[];
 const check=(name,ok)=>criteria.push({name,pass:!!ok});check('Слабый локальный контакт оставил отдельные трещины без удаления стекла',weak.every(x=>x.stage===1&&!x.open&&x.contact.glassContacts>0&&Object.values(x.others).every(st=>st===0)));
 check('На всех шести сильных испытаниях изменилось нужное стекло, не соседние пять',strong.every(x=>x.contact.glassContacts>0&&x.stage>=2&&Object.values(x.others).every(v=>v===0)));
 check('Место первой трещины следует месту локального контакта',strong.every(x=>{const e=x.events.find(y=>y.pane===x.id&&y.type==='crack');return e&&Math.hypot(e.u-x.uv[0],e.v-x.uv[1])<.17;}));
 const fr=strong[0];check('Ламинированное лобовое покрывается трещинами, но не открывает проём',fr.stage===2&&!fr.open&&fr.visual.final.sheetVisible&&fr.visual.final.markVisible&&fr.visual.final.crackVertices>12);
 check('Закалённые стёкла гранулируются по своему событию; у всех пяти возникает физически отмеченный открытый проём',strong.slice(1).every(x=>x.events.some(e=>e.pane===x.id&&e.type==='shatter'))&&strong.slice(1).every(x=>x.stage===3&&x.open&&!x.visual.final.sheetVisible));
 check('Уцелевшие пять оптических поверхностей отображаются; ремонт восстанавливает все шесть',strong.every(x=>x.visual.allOtherSheetsVisible&&x.resetIsClean));
 check('В игровом SVG повреждается та же зона окна и появляется адресное уведомление; соседние пять обозначены целыми',strong.every(x=>x.widget?.event&&x.widget.own?.state===(x.open?'missing':'damaged')&&x.widget.others.every(q=>q?.state==='intact')));
 check('Контрольный локальный удар ниже стекольной линии задевает кузов, но ни одно стекло не трескается',neg.contact.otherContacts>0&&Object.values(neg.stages).every(i=>i===0));
 check('Нет срабатываний численного ограничителя или случайной поломки других частей в локальных оконных опытах',strong.every(x=>x.clips===0&&x.otherBroken===0)&&neg.clips===0);
 check('Штатный полигон и полный газ без задания скорости дают трещину в лобовом и отдельно открывают правый передний проём',playable.every((q,i)=>q.clips===0&&q.swingRetracted&&q.impulseNs>0&&q.entryKmh>0&&Object.entries(q.stages).every(([k,s])=>k===(i?'FR':'front')?s===(i?3:1):s===0)));
 return {weak,strong,negative:neg,playable,checks:criteria};}

const f=(n,d=1)=>Number(n).toLocaleString('ru-RU',{useGrouping:false,maximumFractionDigits:d});
async function writeReport(r){const pages=['glass','glass-rig','glass-view','structure','vehicle','damage-map','instruments'],hashes=await Promise.all(pages.map(async k=>[k,createHash('sha256').update(await readFile(new URL('../src/'+k+'.js',import.meta.url))).digest('hex')]));
 const names={front:'Лобовое',rear:'Заднее',FL:'Дверь спереди слева',FR:'Дверь спереди справа',RL:'Дверь сзади слева',RR:'Дверь сзади справа'};
 const lines=['# Повреждение шести стёкол','','В шести независимых машинах стенд касается по одному выбранному окну небольшим неподвижным округлым выступом, а не вызывает команду «разбить». Это упрощённый материал вымышленного седана, не опыт над автомобильным стеклом и не справочник его прочности. Удар в кузов ниже окон служит отдельно отрицательным контролем.','','## Локальный контакт → видимая поверхность','',
 'В начале машина стоит на тормозе 1,3 с. **Только в опытах ниже** ей задаётся единая начальная горизонтальная скорость, как тестовой тележке; направление определяется наклоном выбранного стекла. Точка препятствия ставится напротив выбранного места и убирается после четырёх шагов 1/120 с. Далее машина и стекло свободно реагируют. Стенд не меняет локальные скорости окна и не передаёт в модель урон или порог скорости. В дорожном и общем краш-тесте машина, наоборот, разгоняется собственным мотором.','','На слабом режиме все шесть сохранили окно на месте с локальной трещиной. На сильном переднее ламинированное осталось в проёме с сеткой трещин, а пять закалённых окон после грануляции освободили проём. Проверяются настоящие объекты Three.js: видимость оптической поверхности и наличие ненулевого буфера линий трещин, а не только число из телеметрии.','','| Проверяемое окно | Координата контакта (u; v) | Первая трещина (u; v) | События сильного опыта | Что видно после | Прочие 5 окон |','|---|---|---|---|---|---|'];
 for(const a of r.strong){const e=a.events.find(q=>q.type==='crack'&&q.pane===a.id),st=a.events.filter(q=>q.pane===a.id).map(q=>q.type).filter((x,i,l)=>i===0||x!==l[i-1]);lines.push('| '+[names[a.id],a.uv.map(x=>f(x,2)).join('; '),e?[f(e.u,2),f(e.v,2)].join('; '):'—',st.join(' → '),a.visual.final.sheetVisible?'Стекло на месте; вершин линий: '+a.visual.final.crackVertices:'Проём открыт; поверхность скрыта',Object.values(a.others).every(x=>x===0)?'Целы':'Изменились'].join(' | ')+' |');}
 lines.push('','На уровне игрового виджета проверяются те же данные: фактическое SVG-обозначение повреждено/пусто лишь для указанных окон, уцелевшие подписаны целыми. Это проверка содержимого схемы, не её компоновки на телефоне. Сброс автомобиля очищает события, возвращает поверхности и убирает прежние трещины. В отдельном контакте с нижней частью передка кузов дал '+r.negative.contact.otherContacts+' контактных отсчётов, оконные поверхности — '+r.negative.contact.glassContacts+'; целы все шесть. Повторные отсчёты одного контакта не означают отдельные удары.','',
 'Отдельно проверены две штатные площадки Glazing с позиции игрока: исходная машина сама разгоняется полным газом до воздействия подвижной головки. На первой при '+f(r.playable[0].entryKmh,1)+' км/ч треснуло только лобовое, на второй при '+f(r.playable[1].entryKmh,1)+' км/ч открылся только правый передний проём. В обоих случаях головка отошла от машины вследствие настоящего контактного импульса. Это скорости автомобиля в момент наблюдаемого события, а не универсальные пороги срабатывания окон.','',
 '## Как воспроизвести','','```sh','node tests/glass-regression.mjs --report','node --test tests/glass-regression.test.mjs tests/metal-map.test.mjs','```','',...r.checks.map(q=>(q.pass?'✓':'×')+' '+q.name),'','Проверенные файлы:','',...hashes.map(([k,h])=>'- `src/'+k+'.js`: `'+h+'`'),'',
 'Упрощения: нагрузка и потеря формы измеряются на разреженной сетке окна/его крепления, а не вычисляются как рост микротрещин. Геометрия линий и ограниченное число визуальных осколков — представление локального события, не контактная механика каждой стеклянной крупинки. Внешний принцип различия ламинированной паутины и разрушения бокового окна описан в [официальной документации BeamNG](https://documentation.beamng.com/modding/vehicle/vehicle-art/texturing/glass-damage-textures/); данные и рисунки оттуда не копировались. См. также: [движение и покрытия](ROAD-TESTS.md), [деформация металла](SHELL-TESTS.md).');
 await writeFile(new URL('../docs/GLASS-TESTS.md',import.meta.url),lines.join('\n')+'\n');}
if(!process.env.NODE_TEST_CONTEXT&&process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){const r=inspectGlass();if(process.argv.includes('--report'))await writeReport(r);console.log(JSON.stringify(r,null,process.argv.includes('--json')?0:2));if(r.checks.some(c=>!c.pass))process.exitCode=1;}
