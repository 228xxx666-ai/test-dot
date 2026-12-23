import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createGlassView,fracturePattern} from '../src/glass-view.js';

const keys=['front','rear','FL','FR','RL','RR'];
const hit={serial:1,seed:103,u:.73,v:.43,angle:.61,power:.65,type:'crack'};
function rig(){
 const panes=Object.fromEntries(keys.map(k=>[k,{id:k,stage:0,open:false,material:k==='front'?'laminated':'tempered',hostName:k,host:{detached:false},revision:0,hits:[]}]));
 const g={panes,events:[],serial:0,epoch:1};const v={glass:g,clock:0,world:{height:()=>-20},pose:()=>({velocity:{x:1.75,y:0,z:0}})};
 const group=new T.Group();let offs=0;
 const opt=createGlassView(group,v,(key,u,v,out)=>out.set((key==='front'?offs:0)+2*u,1+v,-.3*v));
 opt.update();const node=key=>group.getObjectByName(key);
 const mes=k=>node('Optical pane '+k),line=k=>node('Local fracture / '+k);
 function shock(k,type,h=hit){
  const p=panes[k],e={...h,type,pane:k,serial:++g.serial};g.events.push(e);p.revision++;
  if(type==='crack'){p.stage=1;p.hits.push(e)}else if(type==='craze'){p.stage=2;p.hits.push(e)}
  else if(type==='shatter'){p.stage=2}else if(type==='eject'){p.stage=3;p.open=true}
  opt.update();return p;
 }
 return {opt,v,g,mes,line,node,shock,setOffset:x=>offs=x,group};
}
const pos=g=>g.geometry.getAttribute('position').array;
test('laminate star is local, aperture clipped, deterministic and preserved when it crazes',()=>{
 const p={material:'laminated',hits:[hit],stage:1};const l=fracturePattern('front',p);
 assert.ok(l.length>20&&l.length<260,l.length);assert.deepEqual(fracturePattern('front',p),l);
 assert.ok(l.every(s=>s.slice(0,4).every(n=>Number.isFinite(n)&&n>=.0029&&n<=.9971)));
 const dist=Math.max(...l.flatMap(s=>[[s[0],s[1]],[s[2],s[3]]]).map(v=>Math.hypot((v[0]-hit.u)*2.22,v[1]-hit.v)));
 assert.ok(dist<.54&&dist>.11,dist);
 const grown=fracturePattern('front',{...p,stage:2});
 assert.ok(grown.length>l.length*1.23);
 const have=new Set(grown.map(s=>JSON.stringify(s)));assert.ok(l.every(s=>have.has(JSON.stringify(s))),'old spokes must not jump at the next stage');
 assert.notDeepEqual(fracturePattern('front',{...p,hits:[{...hit,seed:1012,u:.12,v:.94}]}),l);
 const t=fracturePattern('FL',{...p,material:'tempered',stage:2});assert.notDeepEqual(t,grown);
 assert.equal(fracturePattern('front',{...p,open:true}).length,0);
});
test('only contacted pane marks; coloured surface and cracks deform in world metres with their own host',()=>{
 const {opt,mes,line,shock,setOffset,group}=rig();assert.equal(group.children[0].children.filter(x=>x.name.startsWith('Optical pane')).length,6);
 for(const k of keys){assert.ok(mes(k).visible);assert.ok(!line(k).visible)}
 shock('front','crack');const old=pos(line('front')).slice(),oldRear=pos(mes('rear')).slice(),oldSegment=opt.stats().panes.front.segments;
 setOffset(3.12);opt.update();const moved=pos(line('front'));assert.equal(moved.length,old.length);
 for(let i=0;i<moved.length;i+=3){assert.ok(Math.abs((moved[i]-old[i])-3.12)<.00001);assert.ok(Math.abs(moved[i+1]-old[i+1])<.00001)}
 assert.deepEqual(pos(mes('rear')),oldRear);
 shock('front','craze',{...hit,seed:409,u:.25,v:.7});assert.ok(opt.stats().panes.front.segments>oldSegment);
 for(const k of keys.slice(1))assert.equal(line(k).visible,false);
 opt.dispose();assert.equal(group.children.length,0);
});
test('tempered acts independently: local crack then shatter, empty aperture, ballistic fragments, reset',()=>{
 const {opt,v,g,mes,line,shock,node}=rig(),p=g.panes.FL;
 shock('FL','crack');assert.ok(line('FL').visible);assert.ok(mes('FL').visible);
 shock('FL','shatter');assert.ok(opt.stats().activeShards>=18&&opt.stats().activeShards<=48);
 const fr=node('Tempered granules and laminate edge chips');const a=pos(fr).slice();assert.ok(fr.geometry.drawRange.count>40);
 const n=opt.stats().emittedShards;shock('FL','eject');assert.ok(opt.stats().emittedShards-n<=6,'clear event must not duplicate the main cloud');
 assert.ok(p.open&&!mes('FL').visible&&!line('FL').visible);for(const k of keys.filter(k=>k!=='FL'))assert.ok(mes(k).visible);
 const count=opt.stats().activeShards;opt.update();assert.equal(opt.stats().activeShards,count,'same event must not respawn');
 v.clock=.13;opt.update();const b=pos(fr).slice();let move=0;for(let i=0;i<Math.min(n*36,b.length);i+=3)move+=b[i]-a[i];assert.ok(move>1);
 const avgY=arr=>{let s=0;for(let i=1;i<n*36;i+=3)s+=arr[i];return s/(n*12);};
 v.clock=.50;opt.update();assert.ok(avgY(pos(fr))<avgY(b)-.4,'unconstrained physical cloud falls under gravity');
 v.clock+=2;opt.update();assert.equal(opt.stats().activeShards,0);
 // A repaired car reinstates the pane with no old decals or particles.
 p.revision=p.stage=0;p.open=false;p.hits=[];g.events=[];g.serial=0;g.epoch++;v.clock=0;opt.update();
 assert.ok(mes('FL').visible&&!line('FL').visible);assert.equal(opt.stats().emittedShards,0);
 opt.dispose();
});
test('ejected laminate leaves original aperture but remains a fractured physical sheet, not a granular shower',()=>{
 const {opt,g,mes,line,shock,setOffset}=rig();shock('front','crack');shock('front','craze');
 g.panes.front.host.detached=true;setOffset(7);shock('front','eject');
 assert.ok(opt.stats().panes.front.open);assert.ok(line('front').visible&&mes('front').visible);
 assert.ok(Array.from(pos(mes('front'))).filter((_,i)=>!(i%3)).every(x=>x>=7),'no sheet can remain over old windscreen aperture');
 assert.ok(opt.stats().activeShards<=9);
 opt.dispose();
});
