/** Geometric gauge, not a sum of beam shortening. A rigid motion of the
   whole sedan cannot change the measured distance. Units metres/centimetres. */
export const NOSE_STATIONS=Object.freeze([-2.015,-1.67,-1.32,-.97,-.68]);
export function noseStations(nodes){return NOSE_STATIONS.map(z=>nodes.filter(n=>n.part==='chassis'&&Math.abs(n.rz-z)<1e-5).slice(0,4));}
function middle(ns,rest){let x=0,y=0,z=0;for(const n of ns){x+=rest?n.rx:n.x;y+=rest?n.ry:n.y;z+=rest?n.rz:n.z;}const inv=1/ns.length;return [x*inv,y*inv,z*inv];}
export function createNoseGauge(nodes){const a=noseStations(nodes),n=a[0],fire=a.at(-1);
 function dist(rest){const p=middle(n,rest),q=middle(fire,rest);return Math.hypot(p[0]-q[0],p[1]-q[1],p[2]-q[2]);}
 const initial=n.length===4&&fire.length===4?dist(true):0;
 return ()=>initial?Math.max(0,100*(initial-dist(false))):0;
}
