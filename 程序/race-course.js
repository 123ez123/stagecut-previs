// 用户给的是试车场时，从实拍路线取路段。每个剪点的车辆位置均为同一场地米制坐标。
const kind=/赛道|赛车测试场|试车场|赛车场|赛车试验场|封闭测试场/;
export function raceCourse(project,set){
 if(!kind.test(set.name)||set.coast||set.assets?.some(a=>a.type==='model'))return null;
 const roles=project.roles.filter(r=>['汽车','赛车'].includes(r.profile));
 let best=[],bestDistance=0;
 for(const role of roles){
  let points=[],distance=0;
  for(const shot of project.shots){
   if(shot.scene!==set.id)continue;
   const a=shot.actions.find(row=>row.actor===role.id);
   if(!a||a.teleport)continue;
   const start=a.start.slice(0,2),end=a.end.slice(0,2);
   if(Math.hypot(end[0]-start[0],end[1]-start[1])<1)continue;
   // 剪点有空间跳切时保留各自路段，不画一条穿过中间布景的路。
   const tail=points.at(-1);
   if(tail&&Math.hypot(tail[0]-start[0],tail[1]-start[1])>10){
    if(distance>bestDistance){best=points;bestDistance=distance;}
    points=[];distance=0;
   }
   if(!points.length)points.push(start);
   for(let i=1,n=a.via?8:1;i<=n;i++){
    const u=i/n,k=1-u;
    const next=a.via?start.map((v,j)=>k*k*v+2*u*k*a.via[j]+u*u*end[j]):end;
    const last=points.at(-1),len=Math.hypot(next[0]-last[0],next[1]-last[1]);
    if(len>.5){points.push(next);distance+=len;}
   }
  }
  if(distance>bestDistance){best=points;bestDistance=distance;}
 }
 if(bestDistance<25)return null;
 const extended=(a,b)=>{const d=Math.hypot(a[0]-b[0],a[1]-b[1]);return a.map((v,i)=>v+24*(v-b[i])/d);};
 return [extended(best[0],best[1]),...best,extended(best.at(-1),best.at(-2))];
}

export function drawRaceCourse(root,route,group,box){
 let mileage=0,mark=0;
 for(let i=1;i<route.length;i++){
  const [ax,az]=route[i-1],[bx,bz]=route[i],dx=bx-ax,dz=bz-az,length=Math.hypot(dx,dz);
  const segment=group(root,ax,0,az);
  segment.rotation.y=Math.atan2(dx,dz);
  box(segment,'#59656b',0,-.028,length/2,12,.06,length+.3);
  // 边线和等距路桩使跟车镜里也能看到速度变化；各段沿用累计里程。
  for(const x of [-5.65,5.65])box(segment,'#d3d5c8',x,.009,length/2,.14,.012,length);
  while(mark<mileage+length){
   const z=mark-mileage,dash=Math.min(2.4,length-z);
   if(dash>.03)box(segment,'#c2c9c7',0,.012,z+dash/2,.11,.01,dash);
   if(mark%24===0)for(const x of [-6.3,6.3])box(segment,'#e6d7a7',x,.48,z,.17,.96,.18);
   mark+=8;
  }
  mileage+=length;
 }
}
