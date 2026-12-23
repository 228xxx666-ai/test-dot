// Proper least-squares rotation from *this part's* material markers. A single
// chosen triangle can reverse its normal on collapse while the other feet are
// still well conditioned. This uses all surviving points of the connected
// piece; there is no body-frame blend and no feedback of an orientation to the
// physical masses. Quaternion fitting written for S4. Rank-deficient axes keep
// ONLY the former, physically unobservable twist. Full-rank rotation is free.
const ties=1e-8;
export function createMountFrame(nodes,ids) {
 const n=ids.length,rest=new Float64Array(3*n),a=new Float64Array(16),v=new Float64Array(16),prior=new Float64Array(4),out=new Float64Array(4);
 let cx=0,cy=0,cz=0;for(const id of ids){const p=nodes[id];cx+=p.rx;cy+=p.ry;cz+=p.rz;}cx/=n;cy/=n;cz/=n;
 for(let i=0;i<n;++i){const p=nodes[ids[i]];rest[3*i]=p.rx-cx;rest[3*i+1]=p.ry-cy;rest[3*i+2]=p.rz-cz;}
 const frame={observable:false,gap:0,update};return frame;
 function update(q){
  let x=0,y=0,z=0;
  for(let i=0;i<n;++i){const p=nodes[ids[i]];x+=p.x;y+=p.y;z+=p.z;}x/=n;y/=n;z/=n;
  let xx=0,xy=0,xz=0,yx=0,yy=0,yz=0,zx=0,zy=0,zz=0;
  for(let i=0,j=0;i<n;++i){const p=nodes[ids[i]],dx=p.x-x,dy=p.y-y,dz=p.z-z,rx=rest[j++],ry=rest[j++],rz=rest[j++];
   xx+=rx*dx;xy+=rx*dy;xz+=rx*dz;yx+=ry*dx;yy+=ry*dy;yz+=ry*dz;zx+=rz*dx;zy+=rz*dy;zz+=rz*dz;}
  a[0]=xx+yy+zz;a[5]=xx-yy-zz;a[10]=yy-xx-zz;a[15]=zz-xx-yy;
  a[1]=a[4]=yz-zy;a[2]=a[8]=zx-xz;a[3]=a[12]=xy-yx;
  a[6]=a[9]=xy+yx;a[7]=a[13]=xz+zx;a[11]=a[14]=yz+zy;
  v.fill(0);v[0]=v[5]=v[10]=v[15]=1;
  for(let sweep=0;sweep<10;sweep++){
   let largest=0;
   for(let p=0;p<3;p++)for(let r=p+1;r<4;r++){
    const pp=5*p,rr=5*r,pr=4*p+r,apq=a[pr];largest=Math.max(largest,Math.abs(apq));
    if(Math.abs(apq)<1e-16)continue;
    const tau=(a[rr]-a[pp])/(2*apq),t=(tau<0?-1:1)/(Math.abs(tau)+Math.hypot(1,tau)),c=1/Math.sqrt(1+t*t),s=c*t;
    a[pp]-=t*apq;a[rr]+=t*apq;a[pr]=a[4*r+p]=0;
    for(let k=0;k<4;k++){
     if(k!==p&&k!==r){const i=4*k+p,j=4*k+r,u=a[i],w=a[j];a[i]=a[4*p+k]=c*u-s*w;a[j]=a[4*r+k]=s*u+c*w;}
     const i=4*k+p,j=4*k+r,u=v[i],w=v[j];v[i]=c*u-s*w;v[j]=s*u+c*w;
    }
   }
   if(largest<1e-13)break;
  }
  let first=0;for(let i=1;i<4;i++)if(a[5*i]>a[5*first])first=i;
  const max=a[5*first];if(!(max>1e-13)){frame.observable=false;frame.gap=0;return;}
  let second=-Infinity;for(let i=0;i<4;i++)if(i!==first)second=Math.max(second,a[5*i]);
  frame.gap=(max-second)/max;frame.observable=frame.gap>ties;
  prior[0]=q.w;prior[1]=q.x;prior[2]=q.y;prior[3]=q.z;
  if(frame.observable){for(let j=0;j<4;j++)out[j]=v[4*j+first];}
  else{
   out.fill(0);for(let k=0;k<4;k++)if((max-a[5*k])/max<=ties){
    let d=0;for(let j=0;j<4;j++)d+=prior[j]*v[4*j+k];for(let j=0;j<4;j++)out[j]+=d*v[4*j+k];}
   let norm=Math.hypot(out[0],out[1],out[2],out[3]);if(norm<1e-9){for(let j=0;j<4;j++)out[j]=v[4*j+first];}
   else for(let j=0;j<4;j++)out[j]/=norm;
  }
  if(out[0]*prior[0]+out[1]*prior[1]+out[2]*prior[2]+out[3]*prior[3]<0)for(let j=0;j<4;j++)out[j]=-out[j];
  q.w=out[0];q.x=out[1];q.y=out[2];q.z=out[3];
 }
}
