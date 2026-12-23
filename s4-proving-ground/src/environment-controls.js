/** A view of the sandbox state. The terrain, atmosphere and gravity are
 * owned by the simulation. Opening/closing this panel never resumes time. */
import './environment-controls.css';
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const minutesOf=h=>((Math.round(h*60)%1440)+1440)%1440;
export function clockText(h){const m=minutesOf(h);return String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');}
const presets=[
 ['Dawn',6.25,'<path d="M2 12h16 M6 10a4 4 0 0 1 8 0 M10 2v3 M3.7 5.3l1.8 1.4 M16.3 5.3l-1.8 1.4"/>'],
 ['Day',13.5,'<circle cx="10" cy="8" r="3.3"/><path d="M10 1v2 M10 13v2 M3 8h2 M15 8h2 M5.1 3.1l1.2 1.2 M13.7 11.7l1.2 1.2 M5.1 12.9l1.2-1.2 M13.7 4.3l1.2-1.2"/>'],
 ['Dusk',19.4,'<path d="M2 11h16 M6 9a4 4 0 0 1 8 0 M4 14h12 M10 1v3 M4.1 4.4l1.4 1.3 M15.9 4.4l-1.4 1.3"/>'],
 ['Night',0,'<path d="M13.8 12.8A6 6 0 0 1 7.6 3.1a5.9 5.9 0 1 0 6.2 9.7Z"/><path d="M15.4 2.4v2.2 M14.3 3.5h2.2"/>']
];
const range=(key,title,start,end,step,extra='')=>'<div class="env-field '+extra+'"><div class="env-headline"><label for="env-'+key+'">'+title+'</label><output id="env-'+key+'-value" for="env-'+key+'"></output></div><input id="env-'+key+'" type="range" min="'+start+'" max="'+end+'" step="'+step+'"></div>';
export function createEnvironmentControls(actions={}){
 const host=document.getElementById('environment-panel'),trigger=document.getElementById('environment-btn');
 if(!host||!trigger)throw Error('Missing Environment UI host or Pause menu button');
 const sheet=document.getElementById('pause-sheet');let opened=false,savedInert=false;
 let value={hour:13.5,fog:0,gravity:1,auto:false,adaptive:false},atEnd=false;
 host.setAttribute('role','dialog');host.setAttribute('aria-modal','true');host.setAttribute('aria-labelledby','env-title');
 trigger.setAttribute('aria-haspopup','dialog');trigger.setAttribute('aria-controls',host.id);trigger.setAttribute('aria-expanded','false');
 host.innerHTML='<header class="env-head"><h2 id="env-title">Environment</h2><button class="env-back" id="env-back" type="button"><svg aria-hidden="true" viewBox="0 0 15 15"><path d="m8 3-4.5 4.5L8 12M4 7.5h8"/></svg>Back</button></header>'+
 '<div class="env-body">'+range('time','Time of day',0,24,.05,'env-time')+
 '<div class="env-presets" role="group" aria-label="Time presets">'+presets.map(([n,h,icon])=>'<button type="button" data-env-preset="'+n.toLowerCase()+'" aria-label="'+n+'" aria-pressed="false"><svg viewBox="0 0 20 16" aria-hidden="true">'+icon+'</svg>'+n+'</button>').join('')+'</div>'+
 '<label class="env-clock" for="env-auto"><span>Run clock</span><span class="env-rate">3 min / day</span><input id="env-auto" type="checkbox" role="switch"></label>'+
 range('fog','Fog',0,1,.01)+range('gravity','Gravity',.1,2,.05)+
 '<label class="env-clock" for="env-adaptive"><span>Adaptive resolution</span><span class="env-rate">GPU only</span><input id="env-adaptive" type="checkbox" role="switch"></label>'+
 '<button class="env-defaults" id="env-reset" type="button">Reset to defaults</button></div>';
 const find=k=>host.querySelector('#env-'+k),hour=find('time'),fog=find('fog'),gravity=find('gravity'),auto=find('auto'),adaptive=find('adaptive'),back=find('back'),reset=find('reset');
 const P=[...host.querySelectorAll('[data-env-preset]')],outputs={time:find('time-value'),fog:find('fog-value'),gravity:find('gravity-value')};
 function out(o,content){if(o.textContent!==content)o.textContent=content;}
 function input(el,v,display){if(Math.abs(+el.value-v)>.0005)el.value=String(v);let pct=(v-(+el.min))/(+el.max-(+el.min));el.style.setProperty('--at',(clamp(pct,0,1)*100).toFixed(1)+'%');if(el.getAttribute('aria-valuetext')!==display)el.setAttribute('aria-valuetext',display);}
 function refresh(){if(!opened)return;const h=(+value.hour+24)%24,f=clamp(+value.fog||0,0,1),g=clamp(+value.gravity||1,.1,2);
  if(h>.06&&h<23.99)atEnd=false;
  const tm=clockText(h),fm=Math.round(f*100)+'%',gm=(Math.abs(g-1)<.001?'Earth · ':'')+g.toFixed(2)+' g';
  input(hour,atEnd&&h<.06?24:h,tm);input(fog,f,fm);input(gravity,g,gm);out(outputs.time,tm);out(outputs.fog,fm);out(outputs.gravity,gm);auto.checked=!!value.auto;adaptive.checked=!!value.adaptive;
  P.forEach((b,i)=>{const a=minutesOf(h),s=minutesOf(presets[i][1]);const yes=(a===s?'true':'false');if(b.getAttribute('aria-pressed')!==yes)b.setAttribute('aria-pressed',yes);});
 }
 function set(p){value={...value,...p};refresh();actions.environment?.(p);}
 function open(){if(opened)return;opened=true;host.hidden=false;trigger.setAttribute('aria-expanded','true');document.documentElement.dataset.environment='open';if(sheet){savedInert=sheet.inert;sheet.inert=true;}refresh();hour.focus({preventScroll:true});}
 function close(){if(!opened)return;opened=false;host.hidden=true;trigger.setAttribute('aria-expanded','false');delete document.documentElement.dataset.environment;if(sheet)sheet.inert=savedInert;if(trigger.isConnected&&!trigger.closest('[hidden]'))trigger.focus({preventScroll:true});}
 function update(s={}){if('adaptiveResolution' in s)value.adaptive=!!s.adaptiveResolution;if(s.environment){const en=s.environment;for(const k of ['hour','fog','gravity'])if(Number.isFinite(en[k]))value[k]=en[k];if('auto'in en)value.auto=!!en.auto;}
  if(opened&&s.paused===false){close();return;}refresh();}
 trigger.addEventListener('click',open);back.addEventListener('click',close);
 for(const [el,key] of [[hour,'hour'],[fog,'fog'],[gravity,'gravity']])el.addEventListener('input',()=>{let x=+el.value;if(el===hour){atEnd=x>=24;x=atEnd?0:x;}set({[key]:x});});
 adaptive.addEventListener('change',()=>{value.adaptive=adaptive.checked;actions.adaptiveResolution?.(adaptive.checked);});
 auto.addEventListener('change',()=>set({auto:auto.checked}));P.forEach((b,i)=>b.addEventListener('click',()=>{atEnd=false;set({hour:presets[i][1]});}));
 reset.addEventListener('click',()=>{atEnd=false;actions.environmentReset?.();});
 host.addEventListener('keydown',e=>{if(e.metaKey||e.ctrlKey||e.altKey||e.isComposing)return;
   if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();return;}
   if(e.key==='Tab'){const a=[...host.querySelectorAll('button,input')].filter(o=>!o.disabled),first=a[0],last=a[a.length-1];
    if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}
   // Let native slider/checkbox/button keyboard semantics work; never steer the car.
   e.stopPropagation();
 });host.addEventListener('keyup',e=>{if(!e.metaKey&&!e.ctrlKey&&!e.altKey)e.stopPropagation();});
 return {update,close,get open(){return opened;}};
}
