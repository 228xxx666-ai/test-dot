import * as T from 'three';import {noseStations} from './nose.js';
/** The dashed outline belongs to the undamaged structure in passenger-cell
   coordinates. This is a ruler, not collision geometry or a replacement mesh. */
export function createReference(scene,sim){
 const rails=noseStations(sim.nodes),vs=[],pt=n=>new T.Vector3(n.rx,n.ry,n.rz),line=(a,b)=>{if(a&&b)vs.push(pt(a),pt(b));};
 for(let k=0;k<4;k++)for(let j=1;j<rails.length;j++)line(rails[j-1][k],rails[j][k]);
 for(const ids of [[0,1],[2,3],[0,2],[1,3]])line(rails[0][ids[0]],rails[0][ids[1]]);
 const front=sim.parts.frontBumper?.nodes.map(i=>sim.nodes[i])||[];
 // Extreme mass points reveal the original width of a torn-away bumper.
 for(const upper of [true,false]){const rows=front.filter(n=>upper?n.ry>.49:n.ry<=.49),by=new Map();
  for(const n of rows){const key=n.rx.toFixed(2),old=by.get(key);if(!old||n.rz<old.rz)by.set(key,n);}
  const a=[...by.values()].sort((p,q)=>p.rx-q.rx);for(let i=1;i<a.length;i++)line(a[i-1],a[i]);}
 const g=new T.BufferGeometry().setFromPoints(vs),m=new T.LineDashedMaterial({color:0xf4eece,scale:1,dashSize:.078,gapSize:.060,transparent:true,opacity:.65,depthWrite:false});
 const obj=new T.LineSegments(g,m);obj.name='Original front structure / dimensional reference';obj.computeLineDistances();obj.frustumCulled=false;obj.matrixAutoUpdate=false;obj.visible=false;scene.add(obj);
 const v=new T.Vector3(),u=new T.Vector3(),back=new T.Vector3();
 let disposed=false;return {dispose(){if(disposed)return;disposed=true;obj.removeFromParent();g.dispose();m.dispose();},update(p,show){obj.visible=!!show;if(!show)return;v.set(p.right.x,p.right.y,p.right.z);u.set(p.up.x,p.up.y,p.up.z);back.set(-p.forward.x,-p.forward.y,-p.forward.z);obj.matrix.makeBasis(v,u,back);obj.matrix.setPosition(p.x,p.y,p.z);obj.matrixWorldNeedsUpdate=true;}};
}
