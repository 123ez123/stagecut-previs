import {Box3,Raycaster,Vector3} from 'three';
// 未建模的水面经常以“其他”类的默认小方块返回。只有相邻的真实岸板和原文都证明该处是水域，才把占位块铺成有限的水面。
const liquid=/(?:水面|水域|海面|湖面|河面|江面)(?:[（(].*?[）)])?$/;
const bank=/(?:码头|栈桥|岸面|岸板|木岸|岸台|岸边平台|岸边木板)/;
function bounds(b){
 const a=(b.yaw||0)*Math.PI/180,c=Math.abs(Math.cos(a)),s=Math.abs(Math.sin(a)),scale=b.scale||1;
 const x=(c*b.w+s*b.d)*scale/2,z=(s*b.w+c*b.d)*scale/2;
 return {x0:b.x-x,x1:b.x+x,z0:b.z-z,z1:b.z+z,top:b.y+b.h*scale};
}
function distanceTo(b,x,z){
 return Math.hypot(Math.max(b.x0-x,0,x-b.x1),Math.max(b.z0-z,0,z-b.z1));
}
export function stageWaterSurfaces(p){
 const changed=[];
 for(const set of p.sets){
  const shots=p.shots.filter(s=>s.scene===set.id),blocks=set.blocks||[];
  if(!shots.length||set.assets?.length||shots.some(s=>Object.values(s.repairLocks||{}).some(Boolean)))continue;
  const evidence=shots.map(s=>[s.directorCard?.screen?.change,s.directorCard?.blocking,s.directorCard?.source].join(' ')).join('。');
  if(!/(?:离岸|水缝|岸沿.{0,12}水面|水面.{0,8}上方|水上.{0,5}悬|船.{0,6}岸|船.{0,6}水)/.test(evidence))continue;
  const shores=blocks.filter(b=>['平台','地板'].includes(b.kind)&&bank.test(b.name)&&b.w>1&&b.d>1).map(bounds);
  if(!shores.length)continue;
  for(const water of blocks){
   if(!liquid.test(water.name)||water.kind!=='其他'||water.color||water.whitebox||water.asset||water.model||water.surfaceRole||water.scope||
    water.motionActor||water.yaw||water.scale!==1||![water.w,water.h,water.d].every(v=>Math.abs(v-.6)<.001)||
    shots.some(s=>s.fixtureKeys?.[water.id]||s.fixtureVisibility?.[water.id]))continue;
   const ordered=shores.slice().sort((a,b)=>distanceTo(a,water.x,water.z)-distanceTo(b,water.x,water.z)),near=ordered[0];
   if(near.top<=.12||distanceTo(near,water.x,water.z)<.02)continue;
   const same=shores.filter(b=>Math.abs(b.top-near.top)<.08&&distanceTo(b,water.x,water.z)<distanceTo(near,water.x,water.z)+1.25);
   const ext={x0:Math.min(...same.map(b=>b.x0)),x1:Math.max(...same.map(b=>b.x1)),z0:Math.min(...same.map(b=>b.z0)),z1:Math.max(...same.map(b=>b.z1))};
   const front=[['x',1,water.x-ext.x1],['x',-1,ext.x0-water.x],['z',1,water.z-ext.z1],['z',-1,ext.z0-water.z]].sort((a,b)=>b[2]-a[2])[0];
   if(front[2]<=0)continue;
   const [axis,sign]=front,side=axis==='x'?'z':'x',edge=ext[axis+(sign>0?'1':'0')];
   const original=[water.x,water.z],sideWidth=ext[side+'1']-ext[side+'0'];
   const watercraft=p.roles.filter(r=>/(?:渡船|轮渡|游船|船只|船身|货船|汽艇|游艇|渔船)$/.test(r.name));
   const boats=new Set(watercraft.map(r=>r.id));
   const positions=shots.flatMap(s=>s.actions.filter(a=>boats.has(a.actor)).flatMap(a=>[a.start,a.end])).filter(Boolean);
   const axial=axis==='x'?0:1,lat=1-axial;
   // 覆盖岸边与渡船实际起落点之间的水。岸内仍用原来的木板，蓝面在板顶下方，避免薄片重叠闪烁。
   // 船尾只是测量点，水域还须包住向前延伸的船身与两侧余量。
   const vessel=Math.max(0,...watercraft.filter(r=>boats.has(r.id)&&shots.some(s=>s.actions.some(a=>a.actor===r.id))).map(r=>r.height||0));
   const shoreMargin=Math.max(1,sideWidth*.55,vessel*2.5);
   const depth=Math.max(2,front[2]+1,...positions.map(v=>(v[axial]-edge)*sign+Math.max(1,vessel*2.6)));
   const left=Math.min(ext[side+'0'],original[lat],...positions.map(v=>v[lat]))-shoreMargin;
   const right=Math.max(ext[side+'1'],original[lat],...positions.map(v=>v[lat]))+shoreMargin;
   water[axis]=edge+sign*depth/2;water[side]=(left+right)/2;
   // 角色设定明确以水面为零点时，顶面放到世界零点。默认灰地顶面在 -0.01 米，仍有独立的深度。
   const datum=watercraft.some(r=>/(?:以水面为零点|水面(?:标高|高度)?(?:为|是|取|=|＝)0(?:米|m|[，。\s]|$))/.test(r.rule||''));
   const level=datum?0:near.top-Math.min(.38,near.top*.53);
   Object.assign(water,{w:axis==='x'?depth:right-left,d:axis==='z'?depth:right-left,h:.035,
    y:level-.035,color:'#4c91a7',surfaceRole:'水面'});
   for(const role of watercraft){
    if(role.model||role.silhouette||role.profile!=='幻想'||!/(?:基准点|原点).{0,7}船尾/.test(role.rule||''))continue;
    if(shots.some(s=>s.actions.some(a=>a.actor===role.id)))role.silhouette='ferry';
   }
   changed.push(water.id);
  }
 }
 return changed;
}

// 已有镜头明确指定“岸、船尾以及水缝同时入画”时，用现场真实投影试一个同侧固定宽景。
export function fitWaterEntry(p,s,stage){
 const c=s.directorCard,scope=p.sets.find(v=>v.id===s.scene),water=scope?.blocks?.find(b=>b.surfaceRole==='水面');
 if(!water||!s.directorCamera||!['WS','EWS'].includes(c?.framing)||s.move!=='固定'||s.viewRig||s.takeWindows||s.cameraLook||s.cameraFollow||
  s.lookLock||Object.values(s.repairLocks||{}).some(Boolean)||!/(?:水带|水缝|水隙)/.test([c.entry,c.previs?.checks?.camera].join(' ')))return false;
 const roles=s.actions.filter(a=>!a.continuityExtra).map(a=>p.roles.find(r=>r.id===a.actor)).filter(Boolean);
 const boat=roles.find(r=>r.silhouette==='ferry'),people=roles.filter(r=>r!==boat&&!r.framingAnchor);
 if(!boat||!people.length)return false;
 const shores=scope.blocks.filter(b=>['平台','地板'].includes(b.kind)&&bank.test(b.name)).map(bounds);
 if(!shores.length)return false;
 const tList=[0,.25,clampTime(c.screen?.revealAt*(p.fps||24)/(s.frames-1)),1];
 const sample=tList.map((t,i)=>{
  stage.at(p,s,t,false);
  const stern=stage.cast[boat.id].p.localToWorld(new Vector3(0,.35,0));
  const near=shores.slice().sort((a,b)=>distanceTo(a,stern.x,stern.z)-distanceTo(b,stern.x,stern.z))[0];
  const coast=new Vector3(Math.max(near.x0,Math.min(near.x1,stern.x)),near.top,Math.max(near.z0,Math.min(near.z1,stern.z)));
  const gap=coast.clone().lerp(stern,.50);gap.y=water.y+water.h;
  const heads=people.map(r=>stage.subjectPoint(r.id,.66));
  return {t,points:i<2?[...heads,stern,coast,gap]:heads,gap};
 });
 const waterNode=stage.set.children.find(n=>n.userData.fixture===water.id);
 if(!waterNode)return false;
 const judge=()=>{
  let cost=0;
  for(let i=0;i<sample.length;i++){
   const {t,points,gap}=sample[i];stage.at(p,s,t,false);
   for(const pt of points){const q=pt.clone().project(stage.cam);if(Math.abs(q.x)>.90||Math.abs(q.y)>.83||Math.abs(q.z)>1)cost+=10;}
   if(i<2){
    const delta=gap.clone().sub(stage.cam.position);
    const ray=new Raycaster(stage.cam.position,delta.clone().normalize(),stage.cam.near,delta.length()+.02);
    const front=ray.intersectObjects([...stage.set.children,...Object.values(stage.cast).map(r=>r.p)],true).find(hit=>{
     for(let n=hit.object;n;n=n.parent)if(!n.visible)return false;return true;
    });
    let n=front?.object;while(n&&n!==waterNode)n=n.parent;
    if(!n)cost+=20;
   }
  }
  return cost;
 };
 const before=judge();if(!before)return false;
 const all=sample.flatMap(row=>row.points),bounds3=new Box3().setFromPoints(all),center=bounds3.getCenter(new Vector3());
 const old=s.cameras,dir=new Vector3(...old[0].eye).sub(new Vector3(...old[0].aim)),yaw=Math.atan2(dir.x,dir.z);
 let best=old,min=before;
 for(const turn of [0,-.28,.28,-.55,.55])for(const rise of [.57,.82,1.12,1.5]){
  const vec=new Vector3(Math.sin(yaw+turn),rise,Math.cos(yaw+turn)).normalize();
  for(const amount of [1,.8,1.25]){
   const span=bounds3.getSize(new Vector3()).length(),eye=center.clone().addScaledVector(vec,Math.max(2,span*amount));
   s.cameras=old.map(k=>({...k,eye:eye.toArray(),aim:center.toArray()}));
   const score=judge();if(score<min){min=score;best=s.cameras;}
   if(!score){s.cameras=best;return true;}
  }
 }
 s.cameras=best;return min<before;
}
function clampTime(t){return Number.isFinite(t)?Math.max(0,Math.min(1,t)):.65;}
