import {GARAGE_OPTIONS,DEFAULT_GARAGE,normalizeGarage,garagePaintHex} from './garage-spec.js';
import './garage-ui.css';

const PREF_KEY='s4.garage.v1';
const read=id=>document.getElementById(id);
const fields=[['drive','Drivetrain'],['engine','Engine'],['tyres','Tyres'],['color','Paint']];
const find=(key,value)=>GARAGE_OPTIONS[key].find(o=>o.id===value);
const hex=id=>{const x=garagePaintHex(id);return typeof x==='number'?'#'+x.toString(16).padStart(6,'0'):x;};
const make=(tag,cls)=>Object.assign(document.createElement(tag),cls?{className:cls}:{});

export function readGaragePreference(){
  try{return normalizeGarage(JSON.parse(localStorage.getItem(PREF_KEY))??DEFAULT_GARAGE);}
  catch{return normalizeGarage(DEFAULT_GARAGE);}
}

// A draft is kept separate from the active/spawned vehicle. In particular,
// Escape, Android Back (dialog cancel), and merely opening the setup never
// reset physics or replace a stored configuration.
export function createGarageControls({canOpen,onOpen,getContext,onAccept,onPreference}){
  const dialog=read('garage-sheet'),host=read('garage-options'),confirm=read('garage-spawn');
  const triggers=[...document.querySelectorAll('[data-garage-open]')];
  const save=read('garage-save'),note=read('garage-note'),action=read('garage-action');
  let accepted=readGaragePreference(),draft={...accepted},opener=null,wasReady=null;
  const refs={};
  for(const [key,title] of fields){
    const group=make('fieldset','garage-field');group.dataset.garageField=key;
    const legend=make('legend');legend.textContent=title;
    const options=make('div',key==='color'?'garage-paints':'garage-tiles');options.style.setProperty('--count',GARAGE_OPTIONS[key].length);
    const detail=make('span','garage-detail');detail.id='garage-detail-'+key;
    group.setAttribute('aria-describedby',detail.id);
    const choices=[];
    for(const spec of GARAGE_OPTIONS[key]){
      const label=make('label','garage-option');label.title=spec.detail||spec.label;
      const radio=make('input');radio.type='radio';radio.name='garage-'+key;radio.value=spec.id;radio.setAttribute('aria-label',key==='color'?spec.detail:key==='drive'?spec.label+', '+spec.detail:spec.label);
      const face=make('span','garage-face');
      if(key==='color'){face.style.setProperty('--swatch',hex(spec.id));face.setAttribute('aria-hidden','true');}
      else {face.textContent=key==='drive'?spec.id.toUpperCase():spec.label;}
      label.append(radio,face);options.append(label);choices.push(radio);
      radio.addEventListener('change',()=>{if(radio.checked){draft[key]=radio.value;renderDraft();}});
    }
    group.append(legend,options,detail);host.append(group);refs[key]={detail,choices};
  }
  function renderSummary(){
    const label=[accepted.drive.toUpperCase(),find('engine',accepted.engine).label,find('tyres',accepted.tyres).label].join(' · ');
    const paint=find('color',accepted.color).label;
    for(const trigger of triggers){
      const summary=trigger.querySelector('[data-garage-summary]');if(summary)summary.textContent=label;
      const chip=trigger.querySelector('[data-garage-swatch]');if(chip){chip.style.backgroundColor=hex(accepted.color);chip.title=paint;}
      trigger.setAttribute('aria-label',(trigger.id==='welcome-garage'?'First car setup: ':'Next car setup: ')+label+', '+paint);
    }
    onPreference?.({...accepted});
  }
  function renderDraft(){
    dialog.style.setProperty('--garage-paint',hex(draft.color));dialog.dataset.drive=draft.drive;
    for(const [key] of fields){
      for(const r of refs[key].choices)r.checked=r.value===draft[key];
      const spec=find(key,draft[key]);
      refs[key].detail.textContent=spec.detail||spec.label;
    }
  }
  // The initial build, a parked draft, and a new vehicle at the spectator
  // are intentionally separate actions. Visiting setup never replaces a car.
  function context(){return getContext(opener);}
  function refresh(){
    if(!dialog.open)return;const ctx=context(),fromFlight=ctx.mode==='spawn';
    const title=ctx.mode==='start'?'Drive this sedan':fromFlight?'Spawn here':'Save setup';
    if(action.textContent!==title)action.textContent=title;
    save.hidden=!fromFlight;confirm.disabled=!wasReady||(fromFlight&&!ctx.allowed);
    const copy=ctx.mode==='start'?'This will be your first car.':fromFlight?(ctx.allowed?'Spawn this car on the ground below you, or save the setup for later.':ctx.reason+' You can still save the setup.'):'Only future cars will use this setup. Cars already on the map will not change.';
    if(note.textContent!==copy)note.textContent=copy;
  }
  function open(trigger){
    if(dialog.open||!canOpen(trigger))return;onOpen();
    opener=trigger;draft={...accepted};renderDraft();
    dialog.showModal();dialog.querySelector('.garage-scroll').scrollTop=0;refresh();
    for(const b of triggers)b.setAttribute('aria-expanded',String(b===trigger));
    dialog.querySelector('input:checked')?.focus({preventScroll:true});
  }
  function close(restore=true){
    if(!dialog.open)return;
    const previous=opener;opener=null;dialog.close();for(const b of triggers)b.setAttribute('aria-expanded','false');
    if(restore)previous?.focus({preventScroll:true});
  }
  function accept(saveOnly=false){
    if(!dialog.open||!wasReady)return;
    const ctx=context(),op=saveOnly?'save':ctx.mode;
    if(op==='spawn'&&!ctx.allowed){refresh();return;}
    accepted={...normalizeGarage(draft)};try{localStorage.setItem(PREF_KEY,JSON.stringify(accepted));}catch{/* Storage is optional. */}
    renderSummary();close(op==='save');
    onAccept({...accepted},op);
  }
  for(const b of triggers){b.setAttribute('aria-expanded','false');b.addEventListener('click',()=>open(b));}
  for(const id of ['garage-cancel','garage-close'])read(id).addEventListener('click',()=>close());
  dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
  confirm.addEventListener('click',()=>accept());save.addEventListener('click',()=>accept(true));
  renderSummary();
  return {get open(){return dialog.open;},get value(){return {...accepted};},openFrom:open,close,refresh,
    setReady(ready){if(ready!==wasReady){wasReady=ready;for(const b of triggers)b.disabled=!ready;}refresh();}};
}
