/* Original, resolution-independent HUD instruments. The editor owns placement,
   visibility, sizing and persistence. These read live telemetry, never physics. */
const NS='http://www.w3.org/2000/svg',C={ink:'#141d21',case:'#263136',bezel:'#5b6768',ticks:'#dce3d6',mute:'#a3b2a5',amber:'#ff995c',orange:'#ff7948',aqua:'#9dcdbc',dim:'#4d615d',black:'#070d0e'};
let instance=0;const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),n=x=>Number.isFinite(+x)?+x:0,
 V=(cx,cy,r,a)=>[cx+r*Math.sin(a*Math.PI/180),cy-r*Math.cos(a*Math.PI/180)],
 arc=(cx,cy,r,start,end)=>{const a=V(cx,cy,r,start),b=V(cx,cy,r,end);return `M${a[0].toFixed(2)} ${a[1].toFixed(2)} A ${r} ${r} 0 ${end-start>180?1:0} 1 ${b[0].toFixed(2)} ${b[1].toFixed(2)}`};
function el(parent,tag,attributes={},txt){const o=parent.ownerDocument.createElementNS(NS,tag);for(const [k,v] of Object.entries(attributes))o.setAttribute(k,String(v));if(txt!==undefined)o.textContent=txt;parent.appendChild(o);return o;}
const tx=(p,x,y,t,size,col,extra={})=>el(p,'text',{x,y,fill:col,stroke:'none','font-size':size,'font-family':'Arial,Helvetica,sans-serif','font-weight':'600','text-anchor':'middle','dominant-baseline':'central',...extra},t),
 line=(p,x1,y1,x2,y2,stroke,w=1,attr={})=>el(p,'line',{x1,y1,x2,y2,stroke,'stroke-width':w,...attr}),
 path=(p,d,attrs={})=>el(p,'path',{d,...attrs}),
 root=(host,view,label)=>{const s=el(host,'svg',{viewBox:view,preserveAspectRatio:'xMidYMid meet',role:'img','aria-label':label,focusable:'false'});s.style.cssText='display:block;width:100%;height:100%;max-width:100%;max-height:100%;overflow:visible;fill:none;stroke:none;pointer-events:none;user-select:none;';s.dataset.instrument=label.toLowerCase();return s;};
const setText=(o,t)=>{t=String(t);if(o.textContent!==t)o.textContent=t;};
const actualGear=t=>t.reverse||n(t.gear)<0?'R':n(t.gear)===0?'N':String(Math.max(1,Math.round(n(t.gear))));
function roundGauge(host,id){
 const s=root(host,'0 0 236 236','Speed and engine speed'),defs=el(s,'defs');const grad=el(defs,'radialGradient',{id:id+'-face',cx:'.36',cy:'.27',r:'.85'});
 for(const [p,c] of [['0%','#2b383b'],['74%','#19252a'],['100%','#111b1f']])el(grad,'stop',{offset:p,'stop-color':c});
 const X=118,Y=116;el(s,'circle',{cx:118,cy:120,r:113,fill:'#071113','fill-opacity':'.32'});el(s,'circle',{cx:X,cy:Y,r:112.5,fill:C.case,stroke:'#101719','stroke-width':3});el(s,'circle',{cx:X,cy:Y,r:108.3,fill:`url(#${id}-face)`,stroke:C.bezel,'stroke-width':1.2});el(s,'circle',{cx:X,cy:Y,r:104.5,fill:'none',stroke:'#39484b','stroke-width':.85});
 for(let k=0;k<=44;k++){const a=-132+264*k/44,major=k%4===0,mid=k%2===0,outer=100,len=major?9.5:mid?6.6:4,from=V(X,Y,outer-len,a),to=V(X,Y,outer,a);
  line(s,...from,...to,major?C.ticks:mid?'#adbbb1':'#788a85',major?2.45:1.2,{'stroke-linecap':'butt'});if(major){const f=V(X,Y,80.8,a);tx(s,f[0],f[1],String(k*5),10.2,C.ticks,{'font-weight':'700'});}}
 // Thin, outer engine-speed ribbon; in addition to the analogue road-speed hand.
 // Its end is capped at the scale, not at an invented per-car redline.
 const tach0=-131,tach1=131,tachR=64.1;
 path(s,arc(X,Y,tachR,tach0,tach1),{fill:'none',stroke:'#40514e','stroke-width':4.8,'stroke-linecap':'butt'});
 path(s,arc(X,Y,tachR,tach0+262*.815,tach1),{fill:'none',stroke:'#774d40','stroke-width':4.8,'stroke-linecap':'butt'});
 const live=path(s,arc(X,Y,tachR,tach0,tach1),{fill:'none',stroke:C.aqua,'stroke-width':4.8,'stroke-linecap':'butt',pathLength:1,'stroke-dasharray':'1 1','stroke-dashoffset':1,'data-readout':'rpm','aria-label':'Engine speed'});
 for(let i=0;i<=8;i++){const a=tach0+(tach1-tach0)*i/8,r1=V(X,Y,61.2,a),r2=V(X,Y,66.6,a);line(s,...r1,...r2,'#263637',1.25,{'stroke-linecap':'butt'});}
 const needle=el(s,'g',{'data-readout':'speed-needle'});path(needle,`M${X-2.8} ${Y-42} L${X-.85} ${Y-97} L${X+1.15} ${Y-98} L${X+3.1} ${Y-42} Z`,{fill:C.orange,stroke:'#191d1b','stroke-width':.7});
 // The central ellipse masks the root of the pointer, as in a production dial.
 el(s,'ellipse',{cx:X,cy:Y+1,rx:38.5,ry:30.3,fill:'#172227','fill-opacity':'.80'});
 const value=tx(s,X,Y-3,'0',42,'#edf0e2',{'font-family':'Arial,Helvetica,sans-serif','font-weight':'700','letter-spacing':'-1.6','data-readout':'speed'});
 tx(s,X,Y+23,'km/h',10.5,'#c0cdbf',{'font-weight':'600'});
 tx(s,X,Y+48,'RPM',7.9,'#a4b9ab',{'letter-spacing':'1.4'});const rpmNum=tx(s,X,Y+60,'0',12.3,C.aqua,{'font-family':'ui-monospace,Menlo,Consolas,monospace','font-weight':'600','data-readout':'rpm-number'});
 path(s,'M102 199 Q102 197 104 197 H132 Q134 197 134 199 V212 Q134 214 132 214 H104 Q102 214 102 212 Z',{fill:'#101a1d',stroke:'#53645f','stroke-width':1});const gear=tx(s,X,205.7,'N',12,'#e1dcc5',{'font-family':'ui-monospace,Menlo,Consolas,monospace','data-readout':'gear'});
 let previous='';return {node:s,update(t={}){const sp=Math.max(0,Math.abs(n(t.kmh))),rr=clamp(n(t.rpm),0,10000),G=actualGear(t),sv=Math.round(sp),r=Math.round(rr),sig=[sv,Math.round(sp*4),Math.round(rr/10),G].join('/');if(sig===previous)return;previous=sig;
  needle.setAttribute('transform',`rotate(${(-132+264*clamp(sp/220,0,1)).toFixed(2)} ${X} ${Y})`);live.setAttribute('stroke-dashoffset',(1-clamp(rr/8000,0,1)).toFixed(4));live.setAttribute('stroke',rr>6500?C.orange:C.aqua);live.dataset.value=String(r);setText(rpmNum,r);setText(value,sv);setText(gear,G);s.setAttribute('aria-label',`${sv} km/h, ${r} rpm, gear ${G}`);}};
}
const DSEG=['0,1 2,0 13,0 15,1.6 12,3.8 3.2,3.8','14.8,2.4 16.3,4 15.3,13.2 13.3,15.2 11.9,13.6 12.8,5.1','13.5,16 15,17.4 14.2,27 12.1,29 10.6,27.1 11.6,18.3','2,28 10.1,28 12.2,30 10,31.8 .7,31.8 -1,30.2','-.4,17.6 1.8,15.7 3.25,17.7 2.4,26.8 .1,29 -1.35,27.4','1,4.4 3.3,2.55 4.7,4.6 3.7,13.0 1.7,15 .4,13.4','2.1,14.4 12,14.4 13.7,15.9 11.8,17.5 2,17.5 .2,15.8'];
const DIGITS=['abcdef','bc','abdeg','abcdg','bcfg','acdfg','acdefg','abc','abcdefg','abcdfg'];
function digitalGauge(host){const s=root(host,'0 0 196 80','Digital speed');el(s,'rect',{x:1.2,y:1.2,width:193.6,height:77.6,rx:6,fill:'#050808',stroke:'#53605f','stroke-width':1.2});el(s,'rect',{x:6.5,y:6.5,width:183,height:67,rx:3.3,fill:'#090e0e',stroke:'#202c2b','stroke-width':.85});
 const output=el(s,'g',{'data-readout':'speed-segments',transform:'translate(18 15) scale(1.50)'}),parts=[];
 for(let k=0;k<3;k++){const q=el(output,'g',{transform:`translate(${k*23} 0)`});parts.push(DSEG.map(points=>el(q,'polygon',{points,fill:'#14201d'})));}
 tx(s,151,53,'km/h',15,'#afbaae',{'font-weight':'600'});line(s,125,39,176,39,'#3c4740',.85);tx(s,136,25,'GEAR',8,'#929e90',{'letter-spacing':'.6'});const gear=tx(s,166,25,'N',15,'#efd5a8',{'data-readout':'gear','font-weight':'700'});
 // Semantic equivalent of seven-segment graphics; accessible visual snapshots can
 // read it easily without drawing a second set of numbers.
 const value=el(s,'title',{'data-readout':'speed'},'0');let old='',og='';return {node:s,update(t={}){const raw=Math.round(Math.abs(n(t.kmh))),num=String(clamp(raw,0,999)),str=num.padStart(3,' '),G=actualGear(t);if(str!==old){for(let k=0;k<3;k++)for(let j=0;j<7;j++)parts[k][j].setAttribute('fill',str[k]!==' '&&DIGITS[+str[k]].includes('abcdefg'[j])?'#e7ebd8':'#15211d');setText(value,num);old=str;}if(G!==og){setText(gear,G);og=G;}s.setAttribute('aria-label',`Digital speed ${raw} km/h, gear ${G}`);}};
}
const body='#738e82',glass='#47686a',rubber='#43544e',light='#9caea1',lineC='#a1b5a6';
function damageGauge(host,id){
 const s=root(host,'0 0 150 205','Vehicle damage'),defs=el(s,'defs');const hatch=el(defs,'pattern',{id:id+'-missing',width:5,height:5,patternUnits:'userSpaceOnUse',patternTransform:'rotate(40)'});el(hatch,'rect',{width:5,height:5,fill:'#322b28'});line(hatch,0,0,0,5,'#ad7058',1.4);
 el(s,'rect',{x:1.3,y:1.4,width:147.4,height:202.2,rx:6,fill:'#142023','fill-opacity':'.91',stroke:'#56655e','stroke-width':1.1});
 tx(s,10,12,'DAMAGE',7.5,'#d4dfd1',{'text-anchor':'start','letter-spacing':'1.3','font-weight':'700'});tx(s,139,12,'FRONT',6.3,'#9bafa3',{'text-anchor':'end','letter-spacing':'.7'});path(s,'M73 9 L75 5.5 L77 9',{fill:'none',stroke:'#bcc6b9','stroke-width':1.05});
 // Map model coordinates to plan view isotropically: 4.5:1.77, -Z is up,
 // driver's left is screen left. The wheels are centred on the physical axles.
 const silhouette=el(s,'g',{transform:'translate(75 105.7) scale(37.8)'}),shapes=[],markByKey=new Map();
 function piece(k,d,base=body,label=k,stroke=lineC,min=.014){const g=el(silhouette,'g',{'data-part':k,'data-label':label});const face=path(g,d,{fill:base,stroke,'stroke-width':min,'stroke-linejoin':'round','stroke-linecap':'round'});el(g,'title',{},label);const rec={g,face,k,base,stroke,min,label,state:'',glass:k.startsWith('glass')};shapes.push(rec);markByKey.set(k,rec);return rec;}
 const outline='M-.63 -2.20 Q-.82 -2.16 -.858 -1.91 L-.886 -1.49 -.865 -.83 -.863 .76 -.89 1.39 -.842 1.97 Q-.795 2.17 -.633 2.20 L.633 2.20 Q.795 2.17 .842 1.97 L.89 1.39 .863 .76 .865 -.83 .886 -1.49 .858 -1.91 Q.82 -2.16 .63 -2.20 Z';
 path(silhouette,outline,{fill:'#1c2a2a',stroke:'#7f9b89','stroke-width':.05});
 function mirrored(d,s){return d.replace(/([A-Z])([^A-Z]*)/g,(m,op,args)=>{if(op==='Z')return op;const a=args.trim().split(/[ ,]+/).filter(Boolean).map(Number);for(let i=0;i<a.length;i+=2)a[i]*=s;return op+a.join(' ')+' ';});}
 // Left/right values are drawn in world magnitude, then reflected about the true centreline.
 const fx={fenderF:'M.748 -2.09 Q.839 -2.04 .849 -1.87 L.866 -1.56 .868 -.91 .812 -.86 .718 -.844 .738 -1.54 Z',fenderR:'M.796 1.105 L.860 1.132 .874 1.47 .840 1.98 .744 2.092 .694 2.06 .705 1.38 Z',doorF:'M.820 -.833 L.856 -.862 .848 .135 .793 .138 .650 .112 .639 -.213 Z',doorR:'M.797 .195 L.848 .175 .849 1.101 .771 1.10 .631 .697 .632 .218 Z',windF:'M.788 -.72 L.777 .103 .661 .092 .654 -.212 Z',windR:'M.780 .224 L.780 1.052 .646 .670 .645 .235 Z',mirror:'M.824 -.704 L.900 -.701 .913 -.747 Q1.023 -.731 1.021 -.625 Q.983 -.584 .905 -.616 L.896 -.657 .830 -.654 Z'};
 for(const sgn of [-1,1]){
  const side=sgn<0?'L':'R',word=sgn<0?'left':'right';
  for(const [axle,y] of [['F',-1.32],['R',1.31]]){const x=sgn*.864,ww=.177,r=.302;const t=piece('wheel'+axle+side,`M${x-ww/2} ${y-r} Q${x} ${y-r-.032} ${x+ww/2} ${y-r} L${x+ww/2} ${y+r} Q${x} ${y+r+.032} ${x-ww/2} ${y+r} Z`,rubber,(axle==='F'?'Front ':'Rear ')+word+' wheel','#839289',.028);
   for(let j=0;j<4;j++)line(t.g,x-ww*.38,y-r+.094+j*.137,x+ww*.38,y-r+.060+j*.137,'#21342f',.018);}
  for(const [k,z] of [['fenderF','Front wing'],['fenderR','Rear quarter'],['doorF','Front door'],['doorR','Rear door']])piece(k+side,mirrored(fx[k],sgn),k.startsWith('door')?'#728d80':body,z+', '+word);
  for(const [axle,k] of [['F','windF'],['R','windR']])piece('glass'+axle+side,mirrored(fx[k],sgn),glass,(axle==='F'?'Front ':'Rear ')+word+' window','#83a29c',.015);
  piece('mirror'+side,mirrored(fx.mirror,sgn),'#779388','Mirror, '+word);
 }
 piece('hood','M-.708 -2.062 Q0 -2.144 .708 -2.062 L.732 -1.610 .718 -.868 Q.046 -.904 -.718 -.868 L-.732 -1.61 Z','#748f82','Hood');
 piece('trunk','M-.691 1.363 Q0 1.433 .691 1.363 L.713 2.056 Q0 2.151 -.713 2.056 Z','#738c80','Trunk');
 piece('chassis','M-.585 -.265 Q0 -.318 .585 -.265 L.622 .688 Q0 .817 -.622 .688 Z','#617c71','Safety cell');
 piece('glassFront','M-.731 -.818 Q0 -.896 .731 -.818 L.589 -.324 Q0 -.382 -.589 -.324 Z',glass,'Windshield','#8daca4',.021);
 piece('glassRear','M-.600 .812 Q0 .863 .600 .812 L.713 1.306 Q0 1.382 -.713 1.306 Z',glass,'Rear glass','#8daca4',.020);
 for(const sg of [-1,1]){const L=sg<0?'L':'R';piece('lampF'+L,mirrored('M.340 -2.102 L.730 -2.081 .785 -1.997 .359 -2.014 Z',sg),light,'Headlight '+L,'#c3cabc',.015);piece('lampR'+L,mirrored('M.331 2.122 L.749 2.066 .777 2.000 .689 2.016 .334 2.034 Z',sg),light,'Tail light '+L,'#b8bca9',.015);}
 piece('frontBumper','M-.812 -2.058 Q-.745 -2.236 -.620 -2.248 L.620 -2.248 Q.745 -2.236 .812 -2.058 L.764 -2.075 Q.662 -2.153 .530 -2.153 L-.530 -2.153 Q-.662 -2.153 -.764 -2.075 Z','#7a9688','Front bumper');
 piece('rearBumper','M-.807 2.056 Q-.743 2.204 -.612 2.235 L.612 2.235 Q.743 2.204 .807 2.056 L.757 2.068 Q.670 2.145 .569 2.147 L-.569 2.147 Q-.670 2.145 -.757 2.068 Z','#7a9688','Rear bumper');
 // Engine location is inside the front bay; deliberately not an all-car percentage.
 const en=piece('engine','M-.349 -1.525 L-.251 -1.525 -.249 -1.599 .185 -1.599 .190 -1.529 .310 -1.529 .310 -1.296 .187 -1.296 .150 -1.239 -.263 -1.239 -.263 -1.302 -.349 -1.302 Z','#465e54','Engine','#b2bdaa',.020);
 for(const x of [-.135,-.045,.045,.135])line(en.g,x,-1.532,x,-1.338,'#a9b3a4',.023);
 // Permanent cosmetic inset pressing is not a fake damage indicator.
 for(const sg of [-1,1]){path(silhouette,mirrored('M.513 -1.966 Q.565 -1.607 .587 -1.045',sg),{fill:'none',stroke:'#a4b3a5','stroke-width':.014,opacity:.63});path(silhouette,mirrored('M.525 1.470 Q.574 1.765 .564 1.997',sg),{fill:'none',stroke:'#9cac9d','stroke-width':.014,opacity:.52});}
 const hint=tx(s,75,195,'INTACT',7.7,'#b0c9b7',{'letter-spacing':'1.2','font-weight':'700','data-readout':'condition'});
 function palette(val,base){if(val<=.005)return base;const ramp=[[0,[203,169,112]],[.28,[230,162,94]],[.62,[224,112,65]],[1,[206,73,53]]];let i=1;while(i<ramp.length-1&&val>ramp[i][0])i++;const a=ramp[i-1],b=ramp[i],u=clamp((val-a[0])/(b[0]-a[0]),0,1);return 'rgb('+a[1].map((x,j)=>Math.round(x+(b[1][j]-x)*u)).join(',')+')';}
 return {node:s,update(t={}){const data=t.partDamage||{};let hurt=0,lost=0,worst=0;for(const p of shapes){const d=data[p.k]||{},raw=clamp(n(d.damage),0,1),open=!!d.detached||!!d.open,stage=n(d.stage),val=Math.max(raw,p.glass&&stage>0?stage===1?.26:stage===2?.55:1:0),seg=Math.round(val*100),sig=open?'X':String(seg);if(open)lost++;else if(val>.005)hurt++;worst=Math.max(worst,val);
   if(p.state===sig)continue;p.state=sig;p.g.dataset.state=open?'missing':val>.005?'damaged':'intact';p.g.dataset.damage=String(seg);
   p.face.setAttribute('fill',open?`url(#${id}-missing)`:palette(seg/100,p.base));p.face.setAttribute('stroke',open?'#ec9977':val>.005?'#ffd19d':p.stroke);p.face.setAttribute('stroke-width',open?'.044':val>.005?'.032':String(p.min));
   if(open)p.face.setAttribute('stroke-dasharray','.095 .048');else p.face.removeAttribute('stroke-dasharray');
   const title=p.g.querySelector('title');setText(title,`${p.label}: ${open?'missing':stage>0?'cracked':val>.005?'damaged':'intact'}`);
  }const feedback=lost?`${lost} MISSING`:hurt?`${hurt} DAMAGED`:'INTACT';setText(hint,feedback);hint.setAttribute('fill',lost?'#ffb18e':hurt?'#f0c28e':'#b0c9b7');s.setAttribute('aria-label',`Vehicle damage: ${hurt} damaged, ${lost} missing`);}};
}
export function createInstrument(kind,host){if(!host?.ownerDocument)throw TypeError('An instrument needs a DOM host.');const id='s4-instrument-'+(++instance);let w;if(kind==='dial')w=roundGauge(host,id);else if(kind==='digital')w=digitalGauge(host);else if(kind==='damage')w=damageGauge(host,id);else throw RangeError('Unknown instrument: '+kind);w.update({});return {update:w.update,destroy(){w.node.remove()}};}
