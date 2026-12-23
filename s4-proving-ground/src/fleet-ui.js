/* Session garage: stable DOM nodes preserve keyboard focus and horizontal scroll.
   The simulation owns every vehicle, its configuration, and all measurements. */
import {GARAGE_OPTIONS} from './garage-spec.js';

const by=id=>document.getElementById(id);
const el=(tag,cls)=>Object.assign(document.createElement(tag),cls?{className:cls}:{});
const setText=(node,value)=>{const s=String(value);if(node.textContent!==s)node.textContent=s;};
const setAttr=(node,k,v)=>{const s=String(v);if(node.getAttribute(k)!==s)node.setAttribute(k,s);};
const label=(field,value)=>GARAGE_OPTIONS[field]?.find(o=>o.id===value)?.label??'—';
const ink=cfg=>GARAGE_OPTIONS.color.find(o=>o.id===cfg?.color)?.hex??'#84918c';
const finite=n=>typeof n==='number'&&Number.isFinite(n);
const fmt=(n,d=0)=>finite(n)?Number(n.toFixed(d)).toString():'—';
const withUnit=(n,unit,d=0)=>finite(n)?fmt(n,d)+unit:'—';
export const fleetName=id=>{
 const str=String(id??''),m=str.match(/(?:^|[^0-9])([0-9]+)$/);
 return m?'S4 / '+m[1].padStart(2,'0'):(str?'S4 / '+str:'S4 Sedan');
};
export const buildLabel=(c={})=>[label('drive',c.drive),label('engine',c.engine),label('tyres',c.tyres)].join(' · ');
function addButton(cls,title,action){
 const b=el('button',cls);b.type='button';b.textContent=title;b.dataset.fleetAction=action;return b;
}
const metrics=[
 ['Build',null],
 ['Drivetrain',v=>label('drive',v.config?.drive)],
 ['Engine',v=>label('engine',v.config?.engine)],
 ['Tyres',v=>label('tyres',v.config?.tyres)],
 ['Paint',v=>label('color',v.config?.color)],
 ['Mass',v=>withUnit(v.massKg,' kg')],
 ['On the map',null],
 ['Speed',v=>withUnit(v.speedKmh,' km/h',1)],
 ['Front crush',v=>withUnit(v.frontCrushCm,' cm',1)],
 ['Broken beams',v=>fmt(v.brokenBeams)],
 ['Beams affected',v=>finite(v.damagePct)&&v.damagePct>0&&v.damagePct<.1?'<0.1%':withUnit(v.damagePct,'%',1)],
 ['Detached parts',v=>fmt(v.detached)]
];
export function createFleetControls({getState,canOpen,onOpen,onDrive,onRemove,onFly}){
 const dlg=by('sandbox-fleet'),triggers=[by('fleet-btn'),by('menu-fleet')],list=by('fleet-roster'),empty=by('fleet-empty'),fly=by('fleet-fly');
 const tabs=['manage','compare'].map(n=>({name:n,tab:by('fleet-'+n+'-tab'),panel:by('fleet-'+n)}));
 const table=by('compare-table'),hint=by('compare-hint'),foot=by('fleet-foot-hint');
 const compared=[],cards=new Map();let topology=null,compareTopology=null,mode='manage',pending=null,opener=null;
 const cars=()=>Array.isArray(getState().fleet)?getState().fleet:[];
 const isDriven=(s,id)=>!s.spectator&&id===s.activeId;
 function fillTable(items){
  table.replaceChildren();compared.length=0;
  const cap=table.createCaption();cap.className='sr-only';cap.textContent='Side-by-side comparison of actual vehicle setups and measured condition.';
  if(!items.length){table.hidden=true;return;}table.hidden=false;
  const thead=table.createTHead(),head=thead.insertRow(),metric=el('th');metric.scope='col';metric.textContent='Vehicle';head.append(metric);
  for(const v of items){
   const th=el('th');th.scope='col';const sw=el('i','fleet-swatch');sw.style.setProperty('--swatch',ink(v.config));sw.setAttribute('aria-hidden','true');
   const name=el('span');name.textContent=fleetName(v.id);th.append(sw,name);head.append(th);
  }
  const body=table.createTBody();
  for(const [caption,read] of metrics){const row=body.insertRow(),th=el('th');th.scope='row';th.textContent=caption;row.append(th);
   if(!read){row.className='compare-section';th.colSpan=items.length+1;th.removeAttribute('scope');continue;}
   if(caption==='Beams affected')th.title='Share of beams that have bent permanently or broken.';
   const cells=items.map(v=>{const td=row.insertCell();td.textContent=read(v);return td;});compared.push({read,cells});
  }
 }
 function updateComparison(items){
  const shape=JSON.stringify(items.map(v=>[v.id,v.config?.color]));
  if(shape!==compareTopology){compareTopology=shape;fillTable(items);}
  for(const {read,cells} of compared)for(let i=0;i<items.length;i++)setText(cells[i],read(items[i]));
  setText(hint,!items.length?'No cars to compare. Place a car in free flight.':items.length===1?'One car on the map. Add another from free flight to compare their builds and damage.':'Build and condition, side by side. Swipe or scroll across for more cars.');
 }
 function makeRow(id){
  const row=el('article','fleet-car');row.dataset.carId=String(id);row.setAttribute('aria-label',fleetName(id));
  const top=el('div','fleet-car-main'),chip=el('div','fleet-car-chip'),icon=el('span');icon.textContent=fleetName(id).split('/').at(-1).trim();chip.append(icon);chip.setAttribute('aria-hidden','true');
  const copy=el('div','fleet-car-copy'),title=el('div','fleet-car-title'),name=el('b'),badge=el('small','fleet-car-badge'),sub=el('span','fleet-build'),cond=el('small','fleet-condition');name.textContent=fleetName(id);title.append(name,badge);copy.append(title,sub,cond);top.append(chip,copy);
  const buttons=el('div','fleet-row-actions'),drive=addButton('fleet-drive','Drive','drive'),remove=addButton('fleet-remove','Remove','remove');
  drive.setAttribute('aria-label','Drive '+fleetName(id));remove.setAttribute('aria-label','Remove '+fleetName(id));buttons.append(drive,remove);
  const prompt=el('div','fleet-confirm'),question=el('span'),keep=addButton('fleet-keep','Keep','keep'),del=addButton('fleet-delete','Remove car','confirm-remove');question.textContent='Remove '+fleetName(id)+' from the map?';prompt.append(question,keep,del);prompt.hidden=true;
  row.append(top,buttons,prompt);list.append(row);
  return {id,row,chip,badge,sub,cond,drive,remove,buttons,prompt,keep,del};
 }
 function resetConfirm(restore=false){
  if(pending===null)return;
  const card=cards.get(pending);pending=null;
  if(card){card.prompt.hidden=true;card.buttons.hidden=false;if(restore)card.remove.focus({preventScroll:true});}
 }
 function updateManage(items,s){
  const shape=JSON.stringify(items.map(v=>v.id));
  if(shape!==topology){
   topology=shape;const alive=new Set(items.map(v=>v.id));
   for(const [id,card] of cards)if(!alive.has(id)){if(id===pending)pending=null;card.row.remove();cards.delete(id);}
   for(const v of items)if(!cards.has(v.id))cards.set(v.id,makeRow(v.id));
  }
  empty.hidden=items.length>0;
  for(const v of items){const c=cards.get(v.id),active=isDriven(s,v.id);
   const hex=ink(v.config);if(c.chip.dataset.paint!==hex){c.chip.dataset.paint=hex;c.chip.style.setProperty('--swatch',hex);}
   setText(c.badge,active?'Driving':'On map');setAttr(c.row,'data-driving',active);
   setText(c.sub,buildLabel(v.config)+' · '+label('color',v.config?.color));
   setText(c.cond,withUnit(v.speedKmh,' km/h')+'  ·  '+withUnit(v.frontCrushCm,' cm',1)+' front crush');
   const disabled=active&&!s.paused;if(c.drive.disabled!==disabled)c.drive.disabled=disabled;
   setText(c.drive,disabled?'Driving':active?'Resume':'Drive');
  }
 }
 function update(){
  const s=getState(),items=cars(),limit=Number(s.fleetLimit),count=items.length;
  setText(by('fleet-count'),count);setAttr(triggers[0],'aria-label','Fleet: '+count+(count===1?' car':' cars'));
  if(!dlg.open)return;
  const cap=Number.isFinite(limit)&&limit>0;
  setText(by('fleet-capacity'),cap?count+' / '+limit+' cars':count+(count===1?' car':' cars'));
  setText(fly.querySelector('span'),s.spectator?'Back to flight':'Enter free flight');
  setText(foot,cap&&count>=limit?'Fleet full. Remove a car to make room.':'Place another car from free flight.');
  if(mode==='manage')updateManage(items,s);else updateComparison(items);
 }
 function select(which,focus=false){
  mode=which;resetConfirm();
  for(const t of tabs){const on=t.name===mode;t.panel.hidden=!on;t.tab.tabIndex=on?0:-1;setAttr(t.tab,'aria-selected',on);if(on&&focus)t.tab.focus({preventScroll:true});}
  update();
 }
 function open(trigger=triggers[0],to='manage'){
  if(dlg.open||!canOpen())return;onOpen();opener=trigger;dlg.showModal();select(to);
  for(const b of triggers)setAttr(b,'aria-expanded',b===trigger);
  tabs.find(t=>t.name===to)?.tab.focus({preventScroll:true});
 }
 function close(restore=true){
  if(!dlg.open)return;
  resetConfirm();const last=opener;opener=null;dlg.close();for(const b of triggers)setAttr(b,'aria-expanded',false);
  if(restore)last?.focus({preventScroll:true});
 }
 for(const b of triggers){setAttr(b,'aria-expanded',false);b.addEventListener('click',()=>open(b));}
 by('fleet-close').onclick=()=>close();
 dlg.addEventListener('cancel',e=>{e.preventDefault();if(pending!==null)resetConfirm(true);else close();});
 dlg.addEventListener('click',e=>{if(e.target!==dlg)return;const r=dlg.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close();});
 for(const t of tabs){t.tab.addEventListener('click',()=>select(t.name));t.tab.addEventListener('keydown',e=>{
  if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();select(e.key==='Home'?'manage':e.key==='End'?'compare':mode==='manage'?'compare':'manage',true);
 });}
 list.addEventListener('click',e=>{
  const btn=e.target.closest('button[data-fleet-action]'),row=btn?.closest('[data-car-id]');if(!row||!dlg.open)return;
  const car=cars().find(v=>String(v.id)===row.dataset.carId);if(!car)return;const id=car.id,card=cards.get(id);
  switch(btn.dataset.fleetAction){
   case 'drive':close(false);onDrive(id);break;
   case 'remove':resetConfirm();pending=id;card.buttons.hidden=true;card.prompt.hidden=false;card.keep.focus({preventScroll:true});break;
   case 'keep':resetConfirm(true);break;
   case 'confirm-remove':{
    if(pending!==id)return;const last=cars().length===1;resetConfirm();
    if(last)close(false);onRemove(id,last);if(!last&&dlg.open){update();tabs[0].tab.focus({preventScroll:true});}break;
   }
  }
 });
 fly.addEventListener('click',()=>{close(false);onFly();});
 return {update,open,close,get visible(){return dlg.open;}};
}
