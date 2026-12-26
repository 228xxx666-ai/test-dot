/*
 * Independent, read-only browser acceptance observer. The optional official
 * three.js devtools 'observe' event exposes the actual drawn scene. No calls
 * to render(), updateMatrixWorld(), physics, inputs, setClock or game APIs
 * other than the production read-only state inspector. No source interception.
 * All matrix/vector arithmetic below uses copies.
 */
(() => {
 const dev = window.__THREE_DEVTOOLS__=new EventTarget(), qa=window.r9QA={rows:[],tags:[],target:{},phase:"boot"};
 qa.touchLog=[]; for(const type of ['pointerdown','pointerup','pointercancel','lostpointercapture'])window.addEventListener(type,e=>{if(qa.touchLog.length<120)qa.touchLog.push([type,e.pointerType,e.target?.id||e.target?.tagName,e.clientX,e.clientY]);},{capture:true,passive:true});
 let scene=null,mesh=null,paint=null,baseS=null,ref={},cab={},last=-1;
 dev.addEventListener('observe', e=>{if(e.detail.isScene)scene=e.detail;});
 qa.init=(s)=>{
   const get=(name)=>{const a=scene.getObjectByName(name);if(!a)throw Error('Missing original visible landmark: '+name);return a;};
   mesh=get('recessed analogue binnacle / dial'); paint=get('live node skin / paint');
   const a=mesh.geometry.attributes.position,p=paint.geometry.attributes.position;
   const centroid=()=>{const v=mesh.position.clone().set(0,0,0),t=v.clone();for(let i=0;i<a.count;i++)v.add(t.fromBufferAttribute(a,i));return v.multiplyScalar(1/a.count);};
   ref.dial=centroid();ref.dialEdge=mesh.position.clone().fromBufferAttribute(a,0);
   // Pick matching, real vertices on roof rails at front/rear and on the
   // windscreen foot, in the unstarted car, once. Never reselect after damage.
   const pose=s.displayPose;const targets={fl:[-.598,1.323,-.320],fr:[.598,1.323,-.320],
     rl:[-.610,1.316,.814],rr:[.610,1.316,.814],cowlL:[-.800,.884,-.860],cowlR:[.800,.884,-.860]};
   let v0=mesh.position.clone();for(const [id,P] of Object.entries(targets)){
     let min=Infinity,idx=-1;for(let i=0;i<p.count;i++){
       v0.fromBufferAttribute(p,i).applyMatrix4(paint.matrixWorld);const d=(v0.x-pose.x-P[0])**2+(v0.y-pose.y-P[1])**2+(v0.z-pose.z-P[2])**2;
       if(d<min){min=d;idx=i;}
     }
     if(Math.sqrt(min)>.12)throw new Error('Can’t identify real landmark '+id+' error '+Math.sqrt(min));
     cab[id]=idx;qa.target[id]={vertex:idx,restErrorM:Math.sqrt(min)};
   }
   qa.target.dial=mesh.name;qa.target.body=paint.name;qa.initialPose=pose;baseS=s;
 };
 qa.row=()=>{
   if(!mesh||!window.__s4)return;
   const s=window.__s4.state(); if(last===s.frames)return;last=s.frames;
   const v=()=>mesh.position.clone(),point=k=>v().fromBufferAttribute(paint.geometry.attributes.position,cab[k]).applyMatrix4(paint.matrixWorld);
   const dp=ref.dial.clone().applyMatrix4(mesh.matrixWorld),ep=ref.dialEdge.clone().applyMatrix4(mesh.matrixWorld);
   const fl=point('fl'),fr=point('fr'),rl=point('rl'),rr=point('rr'),cl=point('cowlL'),cr=point('cowlR');
   const mid=(a,b)=>a.clone().add(b).multiplyScalar(.5),right=fr.clone().sub(fl).add(rr).sub(rl).normalize(),aft=mid(rl,rr).sub(mid(fl,fr)).normalize(),
     up=aft.clone().cross(right).normalize(), side=up.clone().cross(aft).normalize(), frontRight=fr.clone().sub(fl).normalize(),rearRight=rr.clone().sub(rl).normalize();
   const sl=(a,b)=>Math.atan2(a.clone().cross(b).dot(aft),a.dot(b))*180/Math.PI;
   const eye=v().set(s.cameraEye.x,s.cameraEye.y,s.cameraEye.z);
   // Stale render matrices would make screen-space telemetry meaningless.
   const worldToView=mesh.modelViewMatrix.clone().multiply(mesh.matrixWorld.clone().invert()),eyeErr=eye.clone().applyMatrix4(worldToView).length();
   // Angular coordinates in perspective tangent units; no assumed FOV.
   const view=w=>{const p=w.clone().applyMatrix4(worldToView);return [p.x/-p.z,p.y/-p.z,-p.z];};
   const body=p=>{const a=p.clone().sub(mid(mid(fl,fr),mid(rl,rr)));return [a.dot(side),a.dot(up),a.dot(aft)];};
   let num=x=>Math.round(x*1e5)/1e5,vs=a=>a.map(num);
   qa.rows.push({frame:s.frames,t:num(s.physicsClock),phase:qa.phase,cam:s.camera,kmh:num(s.kmh),x:num(s.x),z:num(s.z),pitchLook:num(s.headPitch),yawLook:num(s.headYaw),
     steer:num(s.rawInputs.steer),rack:num(s.physicalSteerRack),gas:num(s.rawInputs.throttle),brake:num(s.rawInputs.brake),yaw:num(Math.atan2(s.carForward.x,-s.carForward.z)*180/Math.PI),
     roll:num(Math.atan2(right.y,up.y)*180/Math.PI),upY:num(up.y),twist:num(sl(frontRight,rearRight)),diags:vs([fl.distanceTo(rr),fr.distanceTo(rl),fl.distanceTo(fr),rl.distanceTo(rr)]),
     dashWorld:vs(dp.toArray()),dashBody:vs(body(dp)),eyeBody:vs(body(eye)),dashCowl:vs([dp.distanceTo(cl),dp.distanceTo(cr)]),eyeErr:num(eyeErr),
     dial:vs(view(dp)),dialEdge:vs(view(ep)),pillar:vs(view(fl)),cowl:vs(view(cl)),crush:num(s.frontCrushCm||0),broken:s.broken,guard:s.guards,impact:s.impact?.serial??0,
     scale:s.quality,dpr:s.dpr,loads:vs(s.wheelLoads),ground:s.runningGear.wheels.map(w=>!!w.grounded),surf:s.runningGear.wheels.map(w=>w.surface),usage:vs(s.runningGear.wheels.map(w=>w.usage||0)),
     touch:s.rawInputs.engine,steerWheel:s.steeringWheelRadians,simStep:s.timing.steps,cars:s.fleet.length,fwdY:num(s.carForward.y),mass:s.mass,CG:s.massProperties?.centerWorldM?.y,
   });qa.last=qa.rows.at(-1);
   // Copy only the already rendered WebGL canvas twice, inside the same rAF
   // as the recorded transforms. No UI, synthetic overlay, camera move,
   // engine callback, time change, redraw, or artist-selected peak.
   if((qa.takePictures||qa.snapshot) && s.camera==='cockpit' && eyeErr<.002){
    qa.photos??={};const capture=(name,dt)=>{
     const g=document.querySelector('#game'),c=document.createElement('canvas');c.width=g.width;c.height=g.height;
     c.getContext('2d').drawImage(g,0,0);
     qa.photos[name]={frame:s.frames,t:s.physicsClock,dt,kmh:s.kmh,crush:s.frontCrushCm,dial:qa.last.dial,pillar:qa.last.pillar,image:c.toDataURL('image/jpeg',.91).split(',')[1]};
    };
    if(qa.snapshot){let request=qa.snapshot;qa.snapshot=null;capture(request,0);}
    if(qa.takePictures && qa.phase==='park' && !qa.photos.park){qa.parkStart??=s.physicsClock;if(s.physicsClock-qa.parkStart>=.40)capture('park',s.physicsClock-qa.parkStart);}
    if(qa.takePictures && s.impact?.serial>0){qa.hitT??=s.physicsClock;const dt=s.physicsClock-qa.hitT;if(dt>=.25&&!qa.photos.impact)capture('impact',dt);}
   }
 };
 qa.start=()=>{function next(){qa.row();if(!qa.stop)requestAnimationFrame(next);}requestAnimationFrame(next);};
})();
