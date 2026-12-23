const by=id=>document.getElementById(id);
const set=(el,key,val)=>{const s=String(val);if(el.getAttribute(key)!==s)el.setAttribute(key,s);};
const txt=(el,n)=>{if(el.textContent!==n)el.textContent=n;};
export function createLightControls(call,active){
 const panel=by('lights-pop'),toggle=by('lights-btn'),selected=by('lamp-mode'),modeLabel=by('lamp-mode-label'),day=by('lamp-daylight-label'),
  left=by('signal-left'),right=by('signal-right'),hazard=by('signal-hazard');let open=false;
 const physical={KeyL:['lights'],KeyN:['daylight'],Comma:['signal','left'],Period:['signal','right'],Slash:['hazards']};
 const fallback={l:'KeyL','д':'KeyL',n:'KeyN','т':'KeyN','<':'Comma',',':'Comma','б':'Comma','>':'Period','.':'Period','ю':'Period','/':'Slash','?':'Slash'};
 const key=(c,k)=>physical[c]||physical[fallback[String(k).toLowerCase()]];
 function close(){open=false;panel.hidden=true;set(toggle,'aria-expanded',false);}
 toggle.onclick=()=>{if(!active())return;if(open){close();return;}open=true;panel.hidden=false;set(toggle,'aria-expanded',true);};
 panel.querySelector('[data-light-close]').onclick=close;
 selected.onclick=()=>{if(active())call('lights');};by('lamp-daylight').onclick=()=>{if(active())call('daylight');};
 left.onclick=()=>{if(active())call('signal','left');};right.onclick=()=>{if(active())call('signal','right');};hazard.onclick=()=>{if(active())call('hazards');};
 document.addEventListener('pointerdown',e=>{if(open&&!panel.contains(e.target)&&!toggle.contains(e.target))close();},{capture:true,passive:true});
 function update(s){if(!s.started||s.paused)close();const l=s.lights||{},mode=typeof l.mode==='number'?(['off','parking','low','high'][l.mode]||'off'):(l.mode||'off'),
  title={off:'Off',parking:'Parking',low:'Low',high:'High'}[mode]||'Off';
  txt(modeLabel,title);txt(day,s.dusk?'Dusk':'Day');set(toggle,'data-mode',mode);
  set(selected,'aria-label','Headlights: '+title+'. Press to cycle');set(by('lamp-daylight'),'aria-label','Time of day: '+(s.dusk?'dusk':'day')+'. Press to switch');
  const hz=!!l.hazard,la=l.turn==='left'&&!hz,ra=l.turn==='right'&&!hz;
  set(left,'aria-pressed',la);set(right,'aria-pressed',ra);set(hazard,'aria-pressed',hz);
  set(left,'data-blink',!!l.left);set(right,'data-blink',!!l.right);set(hazard,'data-blink',hz&&!!l.phase);
  set(toggle,'data-signaling',hz||la||ra);set(toggle,'data-flash',!!(l.left||l.right));
 }
 return {get open(){return open;},close,key,activate(c,k){const a=key(c,k);if(a&&active())call(...a);},update}
}
