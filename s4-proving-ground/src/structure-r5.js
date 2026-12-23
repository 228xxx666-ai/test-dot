/* Reduced-order stamped steel model for the fictional S4. EA and yields are the
 * axial rigidity and engineering strains of whole effective sections, not steel
 * coupon constants. Separate section webs + signed curvature supply bending.
 * cy/tensile y govern flow; crush is local stack/weld failure, br is tensile tear.
 * At buckling the compressed section work-softens; at stack-up it hardens before
 * its flange can tear. No velocity, impact direction, body pose or event input. */
const steel=(ea,cy,y,br,crush,drop,p,dr=.20,hard=.05)=>({ea,cy,y,br,crush,drop,p,dr,hard,lim:Math.max(crush,br),fatigue:1.55*crush});
export const FRAME_MATERIALS={
 reinforcement:steel(6.7e5,.054,.076,.29,.64,.20,580),
 crushTube:steel(7.5e5,.058,.081,.32,.82,.22,660),
 mainRail:steel(1.05e6,.071,.089,.37,.79,.19,555),
 subframeSteel:steel(1.12e6,.082,.092,.38,.72,.16,510),
 apronSteel:steel(5.15e5,.052,.074,.30,.71,.24,575),
 sillSteel:steel(1.31e6,.086,.099,.36,.67,.16,470),
 tunnelSteel:steel(7.35e5,.073,.089,.33,.68,.22,500),
 bulkheadSteel:steel(7.45e5,.066,.085,.32,.68,.19,560),
 pillarSteel:steel(9.9e5,.078,.092,.32,.64,.15,510),
 roofSteel:steel(6.9e5,.065,.078,.31,.64,.17,530),
 floorSteel:steel(4.4e5,.064,.079,.32,.73,.22,580),
 wheelhouseSteel:steel(5.4e5,.065,.081,.31,.68,.22,580),
 rackSteel:steel(6.1e5,.061,.084,.31,.70,.2,520),
};
// Shaft axes remain material points at their original coordinates, not four fixed
// corners of a rigid base. There is deliberately no all-to-all diagonal through
// the engine, luggage volume, seats, door openings or passenger head space.
export function buildBodyPaths({stations,rings,roof,beamPair,addNode,fold,nodes}){
 const put=(a,b,m,fac,zone)=>beamPair(a,b,m,fac,'skeleton',{zone});
 const extra=(x,y,z,weight,tag,radius=.041)=>addNode({x,y,z,mass:weight,part:'chassis',radius,tag});
 const tunnel=[],bridge=[],shelves=[],optical=[],barCenter=[],bumperCells=[],sections={stations,rings,roof,tunnel,bridge,shelves,optical,barCenter,bumperCells};
 for(let j=0;j<rings.length;j++){
  const r=rings[j],z=stations[j],end=j===0||j===10,inCabin=j>=4&&j<=7;
  for(let k=0;k<4;k++)nodes[r[k]].tag=k<2?(inCabin?'sill foot':end?'crash-box face':'lower rail'):(inCabin?'pillar foot':'wheelhouse land');
  const c=end?'reinforcement':j===2||j===3||j===8?'subframeSteel':j===4||j===7?'bulkheadSteel':'floorSteel';
  const zone=end?'bumperReinforcement':j===2||j===3||j===8?'subframe':j===4?'firewall':j===7?'rearBulkhead':j>=8?'bootFloor':'floor';
  put(r[0],r[1],c,end?1.18:.90,zone);
  for(let s=0;s<2;s++)put(r[s],r[2+s],inCabin?'pillarSteel':'wheelhouseSteel',inCabin?.97:.80,inCabin?'pillar':'wheelhouse');
  // Crossbars at the physical boundaries only. Longitudinally there is empty
  // space above the engine and below the glazing, not a closed top plate.
  if(end||j===1||j===4||j===7||j===8||j===9)put(r[2],r[3],c,end?.74:.64,zone);
  if(end||j===4||j===7||j===8){
   for(let s=0;s<2;s++)put(r[s],r[3-s],c,end?.48:.50,zone);
  }
  if(!j)continue;
  const a=rings[j-1],tip=j===1||j===10,cabin=j>=5&&j<=7,rear=j>=8;
  // Symmetric primary rails. A wheelhouse/apron and the rocker are physically
  // different load paths. The B-pillar bay does not have a fictitious vertical X.
  for(let s=0;s<2;s++){
   const lower=tip?'crushTube':cabin?'sillSteel':j===3||j===4||j===8?'subframeSteel':'mainRail';
   put(a[s],r[s],lower,cabin?1.12:1,tip?'crashBox':cabin?'sill':j===3||j===4||j===8?'subframe':rear?'rearRail':'rail');
   put(a[2+s],r[2+s],cabin?'pillarSteel':tip?'crushTube':'apronSteel',cabin?.59:tip?.43:.86,cabin?'waistRail':tip?'crashBox':'wheelhouse');
   if(!cabin){
    // Two web diagonals are confined to the actual wheelhouse side wall.
    put(a[s],r[2+s],'wheelhouseSteel',tip?.29:.46,'wheelhouse');
    put(a[2+s],r[s],'wheelhouseSteel',tip?.29:.46,'wheelhouse');
   }
  }
  // Floor pan shear web, never a diagonal through the passenger volume.
  if(!cabin){for(let s=0;s<2;s++)put(a[s],r[1-s],tip?'apronSteel':'floorSteel',tip?.28:.49,rear?'bootFloor':'floor');}
  // The actual short top flange of the radiator panel / boot rear apron,
  // not a cross brace over the intervening engine or trunk volume.
  if(tip)for(let s=0;s<2;s++)put(a[2+s],r[3-s],'apronSteel',.64,'apronFlange');
 }
 // Rectangular tunnel ribs and two folded longitudinal edges: force reaches the
 // rear floor through the tunnel/rockers instead of an unyielding box truss.
 for(let j=3;j<=8;j++){
  const r=rings[j],row=[];for(let s=0;s<2;s++){
   const x=(s?1:-1)*.142,y=j===3?.400:j===8?.412:.454,n=extra(x,y,stations[j],.23,'tunnel crown');row.push(n);
   put(n,r[s],'floorSteel',.67,j===4?'firewall':j===8?'bootFloor':'floor');
   if(tunnel.length){const a=tunnel.at(-1),q=rings[j-1];put(a[s],n,'tunnelSteel',.77,'tunnel');
    put(a[s],r[s],'floorSteel',.57,j===8?'bootFloor':'floor');put(q[s],n,'floorSteel',.57,j===8?'bootFloor':'floor');}
  }
  put(row[0],row[1],'tunnelSteel',.50,'tunnel');if(tunnel.length){const p=tunnel.at(-1);for(let s=0;s<2;s++)put(p[s],row[1-s],'floorSteel',.42,'tunnel');}
  if(j===4||j===7){for(let s=0;s<2;s++)put(row[s],r[s+2],'bulkheadSteel',.64,j===4?'firewall':'rearBulkhead');}
  tunnel.push(row);
 }
 // Small boxed crash-bar ends and lamp shelves, supported on their own side of
 // the apron. The nearby elastic socket can now take a torque without four
 // projective rays stretching from a little housing over the entire beam end.
 for(const [j,inside,sgn] of [[0,1,-1],[10,9,1]]){
  const r=rings[j],q=rings[inside],bar=[],shelf=[],carriers=[],outerCells=[],header=extra(0,.691,sgn*1.981,.33,'header beam');for(let i=0;i<2;i++){
   const s=i?1:-1,n=extra(s*.56,.459,sgn*2.091,.23,'reinforcement end',.043);
   const cell=[[.555,.683,2.035],[.813,.682,1.966],[.792,.809,1.946],[.674,.736,1.854]].map(([x,y,z])=>extra(s*x,y,sgn*z,.135,'optical carrier',.019));
   const [A,B,C,D]=cell;bar.push(n);shelf.push(D);carriers.push(cell);
   // A crash beam overhangs its boxes. The two cover clips land on that
   // upturned wing; extrapolating them ~20 cm past a lower rail makes a
   // healthy rear fascia appear to wrench open on a frontal acceleration.
   const outerLo=extra(s*.775,.397,sgn*2.047,.14,'bumper receiver'),outerHi=extra(s*.778,.576,sgn*2.046,.14,'bumper receiver');
   put(outerLo,n,'rackSteel',.71,'bumperReinforcement');put(outerHi,n,'rackSteel',.63,'bumperReinforcement');
   put(outerLo,outerHi,'rackSteel',.77,'bumperReinforcement');put(outerHi,r[i+2],'rackSteel',.66,'apronFlange');
   put(outerLo,r[i],'rackSteel',.61,'apronFlange');put(outerHi,B,'rackSteel',.46,'apronFlange');
   // D lies behind the bar, giving finite longitudinal as well as vertical and
   // transverse support. These are local deforming steel masses, not bind pose.
   outerCells.push([outerHi,outerLo,n,D]);
   put(n,r[i],'crushTube',.83,'crashBox');put(n,r[i+2],'apronSteel',.49,'bumperReinforcement');
   for(let h=0;h<4;h++)for(let k=h+1;k<4;k++)put(cell[h],cell[k],'rackSteel',.66,'opticalCarrier');
   // A local formed socket panel, not one extrapolated marker spanning across
   // the engine bay. Lower, upper and inboard feet can each buckle/tear.
   put(A,r[i+2],'rackSteel',.65,'opticalCarrier');put(A,n,'rackSteel',.53,'opticalCarrier');
   put(B,r[i+2],'rackSteel',.59,'opticalCarrier');put(B,r[i],'rackSteel',.56,'opticalCarrier');
   put(C,r[i+2],'rackSteel',.63,'opticalCarrier');put(C,q[i+2],'apronSteel',.51,'opticalCarrier');
   put(D,q[i+2],'apronSteel',.51,'opticalCarrier');put(D,r[i],'wheelhouseSteel',.45,'opticalCarrier');
   put(A,header,'rackSteel',.64,'apronFlange');put(D,header,'rackSteel',.47,'apronFlange');put(n,header,'reinforcement',.51,'bumperReinforcement');
   // A narrow return sheet gives this bracket lateral depth without bridging
   // to the opposite wheelhouse. The edge can buckle along its actual length.
   const lip=extra(s*.475,.654,sgn*1.696,.24,'inner apron return');
   put(lip,D,'apronSteel',.64,'apronFlange');put(lip,q[i+2],'wheelhouseSteel',.61,'apronFlange');put(lip,q[i],'wheelhouseSteel',.72,'apronFlange');put(lip,r[i+2],'apronSteel',.51,'apronFlange');
  }
  const mid=extra(0,.462,sgn*2.091,.23,'centre of crash bar');barCenter.push([mid,header]);
  for(let s=0;s<2;s++){put(bar[s],mid,'reinforcement',1.22,'bumperReinforcement');put(mid,r[s],'reinforcement',.43,'bumperReinforcement');put(bar[s],r[1-s],'reinforcement',.39,'bumperReinforcement');}put(mid,header,'rackSteel',.58,'bumperReinforcement');
  // The actual hood/deck-lid striker is above the reinforcement, not on an
  // extrapolation from the lower crash boxes through empty boot volume.
  const striker=extra(0,.801,sgn*2.013,.23,'striker pedestal',.026);
  put(striker,header,'rackSteel',.73,'apronFlange');put(striker,mid,'rackSteel',.51,'apronFlange');
  for(let s=0;s<2;s++)put(striker,r[s+2],'rackSteel',.60,'apronFlange');bridge.push(bar);shelves.push(shelf);optical.push(carriers);bumperCells.push(outerCells);
 }
 // The lower glazing corners lie between body stations. Bond each pane to
 // the material of its own scuttle/rear parcel shelf, not to an arbitrary
 // point a third of a metre away on the neighbouring door or roof.
 const cowl=[];for(const [f,g,roofRow,z,role] of [[4,3,0,-.84,'firewall'],[7,8,2,1.15,'rearBulkhead']]){
  const row=[];for(let s=0;s<2;s++){
   const a=extra((s?1:-1)*.719,.901,z,.27,'glazing flange');row.push(a);
   put(a,rings[f][s+2],'bulkheadSteel',.75,role);put(a,rings[g][s+2],'wheelhouseSteel',.66,role);
   put(a,rings[f][s],'pillarSteel',.59,'pillar');put(a,roof[roofRow][s],'pillarSteel',.71,'pillar');
  }
  put(row[0],row[1],'bulkheadSteel',.83,role);
  for(let s=0;s<2;s++)put(row[s],rings[f][3-s],'bulkheadSteel',.56,role);
  cowl.push(row);
 }
 sections.cowl=cowl;
 // The deck lid seats on two raised rain gutters welded to the rear quarters.
 // Without their material stations its centre edge is extrapolated from a
 // lamp pocket and the cargo floor, making even a healthy boot rock on bumps.
 // Only the perimeter is occupied: the centre of the cargo volume stays empty.
 sections.gutters=[[],[]];for(let s=0;s<2;s++){
  const side=s?1:-1,near=extra(side*.697,.898,1.330,.18,'boot aperture'),aft=extra(side*.709,.885,1.614,.21,'boot aperture'),tail=optical[1][s][2];
  sections.gutters[s]=[near,aft];put(near,cowl[1][s],'apronSteel',.62,'bootAperture');put(near,rings[8][s+2],'wheelhouseSteel',.58,'bootAperture');
  put(near,aft,'apronSteel',.67,'bootAperture');put(aft,rings[9][s+2],'wheelhouseSteel',.68,'bootAperture');put(aft,rings[8][s+2],'wheelhouseSteel',.54,'bootAperture');
  put(aft,tail,'apronSteel',.58,'bootAperture');put(aft,rings[9][s],'wheelhouseSteel',.47,'bootAperture');
 }

 // A/B/C posts rise from their own side. Triangulation is confined to the
 // physical pillar and roof planes; no cross-cabin strut to the opposite sill.
 const feet=[[4,3],[5,6],[7,8]];
 for(let j=0;j<roof.length;j++){
  const row=roof[j],[f,g]=feet[j];put(row[0],row[1],'roofSteel',.83,'roof');
  for(let s=0;s<2;s++){
   put(row[s],rings[f][s+2],'pillarSteel',1.13,'pillar');put(row[s],rings[g][s+2],'pillarSteel',.58,'pillar');
   put(row[s],rings[f][s],'pillarSteel',.72,'pillar');
   const other=roof[j===2?1:j+1][s];fold('chassis',rings[f][s],rings[f][s+2],row[s],other,137000,.027,.20);
   if(j){const last=roof[j-1];put(last[s],row[s],'roofSteel',1.04,'roof');put(last[s],row[1-s],'roofSteel',.52,'roof');}
  }
 }
 for(let j=1;j<10;j++)for(let s=0;s<4;s++){
  const cab=j>=4&&j<=7,tip=j===1||j===9,a=rings[j-1][s],b=rings[j][s],c=rings[j+1][s],
   k=cab?(s<2?174000:128000):tip?(s<2?198000:143000):(s<2?222000:151000),
   y=cab?.035:tip?.034:.041;
  fold('chassis',a,b,c,rings[j][s^1],k,y,cab?.22:.29);
  if(s<2||cab)fold('chassis',a,b,c,rings[j][s^2],k*.80,y*1.07,cab?.23:.29);
 }
 for(let j=1;j<tunnel.length-1;j++)for(let s=0;s<2;s++)fold('chassis',tunnel[j-1][s],tunnel[j][s],tunnel[j+1][s],tunnel[j][1-s],76000,.023,.20);
 return sections;
}
