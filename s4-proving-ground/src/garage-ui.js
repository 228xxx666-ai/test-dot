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
export function createGarageControls({canOpen,onSpawn}){
  const dialog=read('garage-sheet'),host=read('garage-options'),confirm=read('garage-spawn');
  const triggers=[...document.querySelectorAll('[data-garage-open]')];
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
      trigger.querySelector('[data-garage-summary]').textContent=label;
      const chip=trigger.querySelector('[data-garage-swatch]');chip.style.backgroundColor=hex(accepted.color);chip.title=paint;
      trigger.setAttribute('aria-label','Vehicle setup: '+label+', '+paint);
    }
  }
  function renderDraft(){
    dialog.style.setProperty('--garage-paint',hex(draft.color));dialog.dataset.drive=draft.drive;
    for(const [key] of fields){
      for(const r of refs[key].choices)r.checked=r.value===draft[key];
      const spec=find(key,draft[key]);
      refs[key].detail.textContent=spec.detail||spec.label;
    }
  }
  function open(trigger){
    if(dialog.open||!canOpen())return;
    opener=trigger;draft={...accepted};renderDraft();
    read('garage-action').textContent=trigger.id==='menu-garage'?'Respawn sedan':'Spawn sedan';
    dialog.showModal();dialog.querySelector('.garage-scroll').scrollTop=0;
    for(const b of triggers)b.setAttribute('aria-expanded',String(b===trigger));
    // Native modal focus trap keeps arrows, Tab and Space off the track.
    dialog.querySelector('input:checked')?.focus({preventScroll:true});
  }
  function close(restore=true){
    if(!dialog.open)return;
    const previous=opener;opener=null;dialog.close();for(const b of triggers)b.setAttribute('aria-expanded','false');
    if(restore)previous?.focus({preventScroll:true});
  }
  for(const b of triggers){b.setAttribute('aria-expanded','false');b.addEventListener('click',()=>open(b));}
  for(const id of ['garage-cancel','garage-close'])read(id).addEventListener('click',()=>close());
  dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
  confirm.addEventListener('click',()=>{
    if(!canOpen()||!dialog.open)return;
    const cfg=normalizeGarage(draft);close(false);
    accepted={...cfg};try{localStorage.setItem(PREF_KEY,JSON.stringify(accepted));}catch{/* Private browsing remains playable. */}
    renderSummary();onSpawn({...accepted});
  });
  renderSummary();
  return {get open(){return dialog.open;},get value(){return {...accepted};},close,
          setReady(ready){if(ready===wasReady)return;wasReady=ready;for(const b of triggers)b.disabled=!ready;confirm.disabled=!ready;}};
}
