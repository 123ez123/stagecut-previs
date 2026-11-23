// 从每辆车的米制轨迹生成同一条连续路面。路标、边线和路面共用截面和累计里程。
import {BufferGeometry,Float32BufferAttribute,Mesh,MeshStandardMaterial} from 'three';
const kind=/赛道|赛车测试场|试车场|赛车场|赛车试验场|封闭测试场/;
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const mix=(a,b,t)=>a+(b-a)*t;
const cache=new WeakMap();let generation=0;
const materials=new Map();
function material(color){
 if(!materials.has(color))materials.set(color,new MeshStandardMaterial({color,roughness:1,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}));
 return materials.get(color);
}
function trace(a){
 if(a.takeKeys?.length>1){
  const keys=a.takeKeys,first=keys[0],last=keys.at(-1);
  return keys.map(k=>[k[1]+mix(a.start[0]-first[1],a.end[0]-last[1],k[0]),k[2]+mix(a.start[1]-first[2],a.end[1]-last[2],k[0])]);
 }
 const a0=a.start,a1=a.end,ctrl=a.via,span=ctrl?distance(a0,ctrl)+distance(ctrl,a1):distance(a0,a1);
 const count=ctrl?Math.min(3072,Math.max(8,Math.ceil(span/2))):1;
 return Array.from({length:count+1},(_,i)=>{
  const t=i/count;return [0,1].map(k=>ctrl?(1-t)**2*a0[k]+2*t*(1-t)*ctrl[k]+t*t*a1[k]:mix(a0[k],a1[k],t));
 });
}
function dense(points){
 const out=[points[0]];
 for(const [i,b] of points.slice(1).entries()){
  const a=points[i],d=distance(a,b);if(d<.015)continue;
  const n=Math.min(4096,Math.max(1,Math.ceil(d/3)));
  for(let j=1;j<=n;j++)out.push([mix(a[0],b[0],j/n),mix(a[1],b[1],j/n)]);
 }
 return out;
}
function preparePath(points,cloud){
 const extend=(a,b)=>{
  const len=distance(a,b),dx=(a[0]-b[0])/len,dz=(a[1]-b[1])/len;
  let beyond=0;
  // 包含另一辆车在起点后或终点前多开的直线距离；平行的异侧车道单独处理。
  for(const q of cloud){const x=q.p[0]-a[0],z=q.p[1]-a[1];if(Math.abs(x*dz-z*dx)<25)beyond=Math.max(beyond,x*dx+z*dz);}
  return [a[0]+(24+beyond)*dx,a[1]+(24+beyond)*dz];
 };
 const pts=dense([extend(points[0],points[1]),...points,extend(points.at(-1),points.at(-2))]);
 let s=0;
 return pts.map((p,i)=>{
  const x=p[0],z=p[1],prev=pts[Math.max(0,i-1)],next=pts[Math.min(pts.length-1,i+1)];
  const l=distance(prev,p)||1,r=distance(p,next)||1;
  // 两侧面共用同一个斜接点，不额外堆相互穿插的矩形。
  const tx=(x-prev[0])/l+(next[0]-x)/r,tz=(z-prev[1])/l+(next[1]-z)/r;
  const n=Math.hypot(tx,tz)||1,dx=tx/n,dz=tz/n;
  const align=i&&i<pts.length-1?Math.max(.5,dx*(next[0]-x)/r+dz*(next[1]-z)/r):1;
  s+=distance(prev,p);
  return {x,z,s,nx:-dz/align,nz:dx/align,left:6,right:6};
 });
}
function nearest(paths,x,z){
 let best=null,d2=Infinity;
 for(const path of paths)for(let i=0;i<path.length-1;i++){
  const a=path[i],b=path[i+1],vx=b.x-a.x,vz=b.z-a.z,ds=b.s-a.s;
  const t=Math.max(0,Math.min(1,((x-a.x)*vx+(z-a.z)*vz)/(ds*ds)));
  const qx=a.x+t*vx,qz=a.z+t*vz,d=(qx-x)**2+(qz-z)**2;
  if(d<d2){d2=d;best={path,i,t,x:qx,z:qz,dx:vx/ds,dz:vz/ds,distance:Math.sqrt(d)};}
 }
 return best;
}
export function closestCourseFrame(course,x,z){
 const hit=course&&nearest(course.paths,x,z);if(!hit)return null;
 const {i,t,path}=hit,a=path[i],b=path[i+1];
 return {x:hit.x,z:hit.z,dx:hit.dx,dz:hit.dz,s:mix(a.s,b.s,t),left:mix(a.left,b.left,t),right:mix(a.right,b.right,t)};
}
export function raceCourse(project,set){
 if(!kind.test(set.name)||set.coast||set.assets?.some(a=>['model','glb'].includes(a.type)))return null;
 const cars=project.roles.filter(r=>['汽车','赛车'].includes(r.profile)),shots=project.shots.filter(s=>s.scene===set.id);
 const rows=cars.map(r=>shots.map(s=>s.actions.find(a=>a.actor===r.id)));
 const signature=JSON.stringify(cars.map((r,i)=>[r.id,r.height,r.widthScale,r.depthScale,rows[i].map(a=>a&&[a.start,a.end,a.via,!!a.teleport,a.scaleKeys,a.takeKeys])]));
 const old=cache.get(set);if(old?.signature===signature)return old.course;
 const cloud=[],routes=[];
 for(const [i,r] of cars.entries()){
  let pts=[],length=0;
  function finish(){if(length>1)routes.push({points:pts,length});pts=[];length=0;}
  for(const a of rows[i]){
   if(!a){finish();continue;}
   // 用外接半径保留车身前后悬在弯中的空间，车型尺寸与实际白模一致。
   const margin=.55+r.height*Math.max(...(a.scaleKeys||[1]))*Math.hypot(.67*(r.widthScale||1),1.5*(r.depthScale||1));
   const sample=a.teleport?[a.start,a.end]:dense(trace(a));
   for(const p of sample)cloud.push({p,margin});
   if(a.teleport){finish();continue;}
   if(pts.length&&distance(pts.at(-1),sample[0])>.15)finish();
   for(const p of sample){
    const d=pts.length?distance(pts.at(-1),p):0;
    if(!pts.length||d>.015){pts.push(p);length+=d;}
   }
  }
  finish();
 }
 routes.sort((a,b)=>b.length-a.length);
 const paths=[];
 if(routes[0]?.length>=25){
  for(const r of routes){
   // 空间上真正分离的第二条路线单独画，剪辑跳切不会生成跨场的斜道。
   if(paths.length&&r.points.some(p=>nearest(paths,p[0],p[1]).distance<28))continue;
   paths.push(preparePath(r.points,cloud));
  }
  for(const {p,margin} of cloud){
   const hit=nearest(paths,p[0],p[1]),offset=(p[1]-hit.z)*hit.dx-(p[0]-hit.x)*hit.dz;
   for(const k of [hit.i,hit.i+1]){
    const a=hit.path[k];a.left=Math.max(a.left,offset+margin);a.right=Math.max(a.right,-offset+margin);
   }
  }
  // 宽度用上下游包络平顺过渡，只向外扩，车辆样本已有的安全余量不会被平滑吃掉。
  for(const path of paths)for(const way of [path,[...path].reverse()]){
   for(let i=1;i<way.length;i++){
    const a=way[i-1],b=way[i],taper=.16*Math.abs(b.s-a.s);
    for(const k of ['left','right'])b[k]=Math.max(b[k],a[k]-taper);
   }
  }
 }
 const course=paths.length?{paths,signature:++generation}:null;cache.set(set,{signature,course});return course;
}
const cross=(a,off)=>[a.x+a.nx*off,a.z+a.nz*off];
function atStation(path,s){
 let l=0,r=path.length-1;
 while(r-l>1){const m=(l+r)>>1;if(path[m].s<=s)l=m;else r=m;}
 const a=path[l],b=path[r],t=(s-a.s)/(b.s-a.s);
 return Object.fromEntries(['x','z','nx','nz','left','right','s'].map(k=>[k,mix(a[k],b[k],t)]));
}
function ribbon(root,strips,edgeA,edgeB,height,color,name){
 const vertices=[],indices=[];
 for(const path of strips){
 const base=vertices.length/3;
 for(let i=0;i<path.length;i++){
  const a=path[i];for(const off of [edgeA(a),edgeB(a)]){const [x,z]=cross(a,off);vertices.push(x,height,z);}
  if(i){const k=base+2*i;indices.push(k-2,k,k-1,k,k+1,k-1);}
 }
 }
 const geo=new BufferGeometry();geo.setAttribute('position',new Float32BufferAttribute(vertices,3));geo.setIndex(indices);geo.computeVertexNormals();
 const mesh=new Mesh(geo,material(color));mesh.name=name;mesh.receiveShadow=true;mesh.userData.generatedRoad=true;root.add(mesh);return mesh;
}
export function drawRaceCourse(root,course,group,box,set={}){
 for(const path of course.paths){
  const ground=set.floorOffset||0;
  ribbon(root,[path],a=>a.left,a=>-a.right,ground,'#59656b','赛道路面');
  for(const side of [1,-1]){
   const outer=a=>side*(side===1?a.left:a.right);
   ribbon(root,[path],a=>outer(a)-side*.32+.07,a=>outer(a)-side*.32-.07,ground+.014,'#d3d5c8','连续边线');
  }
  const end=path.at(-1).s,mid=a=>(a.left-a.right)/2,dashes=[];
  for(let s=0;s<end;s+=8){
   const to=Math.min(s+2.4,end),section=[atStation(path,s),...path.filter(p=>p.s>s&&p.s<to),atStation(path,to)];
   dashes.push(section);
   if(s%24===0){const a=section[0];for(const off of [a.left+.35,-a.right-.35]){
    const [x,z]=cross(a,off);box(root,'#e6d7a7',x,ground+.48,z,.17,.96,.18).userData.mileage=s;
   }}
  }
  ribbon(root,dashes,a=>mid(a)+.06,a=>mid(a)-.06,ground+.018,'#c2c9c7','中心虚线');
 }
 if(/沿江|沿河|滨河|河滨|江滨/.test(set.name||'')){
  const [a,b]=course.paths[0],len=b.s-a.s,dx=(b.x-a.x)/len,dz=(b.z-a.z)/len;
  const outline=course.paths.flatMap(path=>path.flatMap(a=>[cross(a,a.left),cross(a,-a.right)]));
  const along=outline.map(([x,z])=>x*dx+z*dz),side=outline.map(([x,z])=>x*dz-z*dx);
  const min=Math.min(...along),max=Math.max(...along),mid=(min+max)/2,near=Math.max(...side)+6,span=max-min+240;
  const bank=group(root,mid*dx+near*dz,0,mid*dz-near*dx);bank.rotation.y=Math.atan2(dx,dz);
  box(bank,'#9baea9',.55,.018,0,1.1,.07,span);box(bank,'#74a2af',46,-.001,0,90,.015,span);
 }
}

export function disposeRaceCourse(root){
 for(const n of root?.children||[])if(n.userData.generatedRoad)n.geometry.dispose();
}
