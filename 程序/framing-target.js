// 从导演单指定的拍摄对象找实物，避免在钟面、仪表等插入镜里误把持有者当主体。
import {Vector2, Vector3, Raycaster} from 'three';

export function detailFixture(p,shot){
 const blocks=p.sets.find(s=>s.id===shot.scene)?.blocks||[];
 if(shot.fixtureFocus)return blocks.find(b=>b.id===shot.fixtureFocus);
 if(shot.prop || !['近景','特写'].includes(shot.scale)||!shot.viewSubject)return null;
 const named=blocks.map(block=>({block,name:block.name.split(/[（(]/)[0].trim()}))
  .filter(({name})=>name.length>=2 && shot.viewSubject.trim().startsWith(name))
  .sort((a,b)=>b.name.length-a.name.length);
 // 只接受导演点出的唯一名称。多件同名布景留给用户选择。
 return named.length&&named[0].name!==named[1]?.name?named[0].block:null;
}
function shown(hit){
 for(let n=hit.object;n;n=n.parent)if(!n.visible)return false;
 return true;
}
export function fixtureReading(stage,spec){
 const node=stage.set.children.find(n=>n.userData.fixture===spec.id);
 if(!node||!node.visible)return {inFrame:false,blocked:false};
 const center=node.localToWorld(new Vector3(0,spec.h/2,0)),screen=center.clone().project(stage.cam);
 const inFrame=Math.abs(screen.x)<=.92 && Math.abs(screen.y)<=.9 && Math.abs(screen.z)<=1;
 if(!inFrame)return {inFrame:false,blocked:false,center};
 const obstacles=[...stage.set.children.filter(n=>n!==node),...Object.values(stage.cast).filter(r=>r.p.visible).map(r=>r.p)];
 const corners=fixtureCorners(node,spec);
 const projected=corners.map(v=>v.project(stage.cam));
 const xmin=Math.min(...projected.map(v=>v.x)),xmax=Math.max(...projected.map(v=>v.x));
 const ymin=Math.min(...projected.map(v=>v.y)),ymax=Math.max(...projected.map(v=>v.y));
 let sampled=0,blocked=0;
 // 在目标投影的九宫格内测真实表面。仅从画面中心沿一根射线检测会漏掉两边大面积遮挡。
 for(const u of [.12,.5,.88])for(const v of [.12,.5,.88]){
  const x=xmin+(xmax-xmin)*u,y=ymin+(ymax-ymin)*v;
  const ray=new Raycaster();ray.setFromCamera(new Vector2(x,y),stage.cam);
  const target=ray.intersectObject(node,true).find(shown);if(!target)continue;
  sampled++;
  if(Math.abs(x)>1||Math.abs(y)>1){blocked++;continue;}
  ray.far=target.distance-.004;
  if(ray.intersectObjects(obstacles,true).some(shown))blocked++;
 }
 return {inFrame,blocked:sampled>0&&blocked/sampled>.35,clear:sampled?(sampled-blocked)/sampled:0,center};
}
function fixtureCorners(node,spec){
 const result=[];
 for(const x of [-.5,.5])for(const y of [0,1])for(const z of [-.5,.5])
  result.push(node.localToWorld(new Vector3(x*spec.w,y*spec.h,z*spec.d)));
 return result;
}
export function inspectHandProp(s){
 if(!s.prop || s.prop.offscreen)return false;
 return s.lens==='细节'||(['近景','特写'].includes(s.scale) && s.prop.name && s.source?.includes(s.prop.name));
}
export function fitFreshFixture(p,s,spec,stage){
 if(!s.directorCamera || !s.directorCard || s.move!=='固定' || s.viewRig || s.trackingId ||
    s.trackFixture || s.lookLock || s.repairLocks?.camera || s.fixtureKeys?.[spec.id] || s.fixtureVisibility?.[spec.id])return false;
 const original=s.cameras;
 // 有人工动画或含摇移的草案保持原始机位，交给审片提示处理。
 if(JSON.stringify(original[0])!==JSON.stringify(original[1]))return false;
 stage.at(p,s,.5,false);
 const before=fixtureReading(stage,spec);if(before.inFrame || !before.center)return false;
 const {center}=before,forward=stage.cam.getWorldDirection(new Vector3());
 const node=stage.set.children.find(n=>n.userData.fixture===spec.id);
 const offsets=fixtureCorners(node,spec).map(v=>v.sub(center));
 const vertical=Math.tan(stage.cam.fov*Math.PI/360)*.72,horizontal=vertical*stage.cam.aspect;
 const horizontalDir=new Vector3(forward.x,0,forward.z).normalize();
 const choices=[forward,center.clone().sub(stage.cam.position).normalize()];
 // 人群或桌沿遮住从原高度看到的画面时，在同侧选择略偏左/右或较高的机位。主观、跟拍、摇移不会进入本逻辑。
 if(horizontalDir.lengthSq()>.5)for(const yaw of [0,-22,22,-42,42])for(const degrees of [0,18,38,55]){
  const a=degrees*Math.PI/180;
  choices.push(horizontalDir.clone().applyAxisAngle(new Vector3(0,1,0),yaw*Math.PI/180).multiplyScalar(Math.cos(a)).setY(-Math.sin(a)));
 }
 for(const dir of choices){
  const right=dir.clone().cross(new Vector3(0,1,0)).normalize();if(right.lengthSq()<.5)continue;
  const up=right.clone().cross(dir);
  let distance=stage.cam.near+.03;
  for(const offset of offsets){
   distance=Math.max(distance,Math.max(Math.abs(offset.dot(right))/horizontal,Math.abs(offset.dot(up))/vertical,stage.cam.near+.03)-offset.dot(dir));
  }
  const eye=center.clone().addScaledVector(dir,-distance).toArray();
  s.cameras=original.map(camera=>({...camera,eye:[...eye],aim:center.toArray()}));
  if([.5,0,.25,.75,1].every(t=>{
   stage.at(p,s,t,false);const reading=fixtureReading(stage,spec);
   return reading.inFrame&&reading.clear>=.84;
  }))return true;
 }
 s.cameras=original;return false;
}
