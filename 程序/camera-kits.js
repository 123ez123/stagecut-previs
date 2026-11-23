// 机位关键帧始终存世界坐标。绑定额外补偿真实运动与首尾插值的差，因此手调关键帧后仍能跟车。
import {Vector3,Raycaster} from 'three';
import {partHit,wheelNode} from './framing-target.js';

export const cameraKits=[
 ['ground','贴地跟拍'],['low','低机位仰拍'],['high','高空俯拍'],['dutch','倾斜构图']
];
const v = a => new Vector3().fromArray(a);
export function parseSubject(value){
 if(!value)return null;
 if(!value.startsWith('part:'))return {actor:value};
 const name=value.slice(5),i=name.lastIndexOf(':');
 return {actor:name.slice(0,i),part:name.slice(i+1)};
}
export function subjectValue(target){
 return target?.part?'part:'+target.actor+':'+target.part:target?.actor||'';
}
function subjectNode(stage,target){
 const rig=stage.cast[target.actor];
 if(!rig?.p.visible)return null;
 return target.part?wheelNode(stage,target.actor,target.part):target.root?rig.p:rig.head;
}
export function anchorPosition(stage,target){
 const node=target&&subjectNode(stage,target);
 if(!node)return null;
 return node.localToWorld(new Vector3(...(target.offset||[0,0,0])));
}
export function targetTrack(stage,project,shot,value,root=false){
 const target=parseSubject(value);if(!target)return null;
 target.root=root;
 const points=[];
 for(const frame of [0,1]){
  stage.at(project,shot,frame,false);
  const node=subjectNode(stage,target);if(!node)return null;
  if(target.part&&!target.offset){
   const hit=partHit(stage,target.actor,target.part);
   if(!hit)return null;
   target.offset=node.worldToLocal(v(hit.aim)).toArray();
  }
  points.push(anchorPosition(stage,target).toArray());
 }
 return {...target,points};
}
export function applyTracking(stage,shot,u,eye,aim){
 for(const [kind,binding] of [['follow',shot.cameraFollow],['look',shot.cameraLook]]){
  if(!binding?.points)continue;
  const point=anchorPosition(stage,binding);
  if(!point)continue;
  const reference=v(binding.points[0]).lerp(v(binding.points[1]),u);
  const delta=point.sub(reference);
  if(kind==='follow'){
   // 贴地机位沿地面运动，车身弹跳、车轮转动只改变注视点。
   if(binding.surface)delta.y=0;
   eye.add(delta);
   if(!shot.cameraLook)aim.add(delta);
  }else aim.add(delta);
 }
}
export function cameraRoll(first,last,u,inherited=0){
 // 旧镜继承车身侧倾；手动设定的一端改用绝对地平线角度，点回正后就是水平。
 const start=Number.isFinite(first.roll)?first.roll*Math.PI/180:inherited;
 const end=Number.isFinite(last.roll)?last.roll*Math.PI/180:inherited;
 return start+(end-start)*u;
}
export function clearAimRigs(s){
 for(const k of ['viewRig','trackFixture','trackingId','lookLock','cameraLook','cameraFollow'])delete s[k];
}
// 在预设落地时抽查头部与躯干视线，优先沿原轴线找无遮挡机位。手动拖镜仍允许主动构图遮挡。
function lowCameraClearance(stage,subject){
 const rig=stage.cast[subject.actor],aim=anchorPosition(stage,subject);
 if(!aim||!rig?.p.visible)return 0;
 const blockers=[stage.set,...Object.entries(stage.cast).filter(([id,r])=>id!==subject.actor&&r.p.visible).map(([,r])=>r.p)];
 const node=subject.part&&rig.model?.getObjectByName(subject.part);
 if(node)blockers.push(rig.p);
 const lower=aim.clone().lerp(rig.p.getWorldPosition(new Vector3()),.27);
 const targets=node?[aim]:[aim,lower];
 let score=0;
 for(const pos of targets){
  const dir=pos.clone().sub(stage.cam.position),length=dir.length();
  const ray=new Raycaster(stage.cam.position,dir.normalize(),.005,Math.max(.005,length-.03));
  const hit=ray.intersectObjects(blockers,true).find(h=>{
   for(let n=h.object;n;n=n.parent)if(!n.visible)return false;
   return true;
  });
  if(!hit){score++;continue;}
  for(let n=hit.object;n;n=n.parent)if(node&&n===node){score++;break;}
 }
 return score/targets.length;
}
function selectLowAngle(stage,project,shot,watch,initial,ending){
 let best=-1,chosen=shot.cameras;
 const origin=v(watch.points[0]),relative=initial.clone().sub(origin),up=new Vector3(0,1,0);
 // 两端和中间都要看得到主体。第一组角度在原机位附近，找不到才尝试另一侧。
 for(const yaw of [0,22,-22,45,-45,80,-80,135,-135,180]){
  const shift=relative.clone().applyAxisAngle(up,yaw*Math.PI/180).sub(relative);
  const a={...shot.cameras[0],eye:initial.clone().add(shift).toArray()};
  const b={...shot.cameras[1],eye:ending.clone().add(shift).toArray()};
  shot.cameras=[a,b];let score=0;
  for(const t of [0,.5,1]){
   stage.at(project,shot,t,false);stage.world.updateMatrixWorld(true);
   score+=lowCameraClearance(stage,watch);
  }
  if(score>best){best=score;chosen=shot.cameras;}
  if(score>=3)break;
 }
 shot.cameras=chosen;
}
export function applyCameraKit(stage,p,s,name,selected){
 const value=selected||s.focus;
 if(name==='dutch'){
  for(const camera of s.cameras)camera.roll=15;
  return;
 }
 const watch=targetTrack(stage,p,s,value);
 const follow=targetTrack(stage,p,s,value,true);
 if(!watch||!follow)throw Error('没有找到取景主体，请重新选取');
 const role=p.roles.find(r=>r.id===watch.actor);
 const height=Math.max(.1,role?.height||1.7);
 const car=['汽车','赛车'].includes(role?.profile);
 const scene=p.sets.find(x=>x.id===s.scene);
 const from=v(watch.points[0]),to=v(watch.points[1]);
 // 机位留在原镜的轴线一侧。贴地跟拍稍偏侧后方，让地面标线提供速度参照。
 const rig=stage.cast[watch.actor];
 const yaw=rig.p.rotation.y,forward=new Vector3(Math.sin(yaw),0,Math.cos(yaw));
 const side=new Vector3(forward.z,0,-forward.x);
 if(side.dot(v(s.cameras[0].eye).sub(from))<0)side.negate();
 const action=s.actions.find(a=>a.actor===watch.actor);
 const floor=scene?.road||scene?.coast?0:scene?.floorOffset||0;
 const levels=(action?.groundLevels||[0,0]).map(y=>Math.max(floor,y));
 const distance=Math.max(.7,height)*(car?2.8:1.65);
 const start=from.clone().addScaledVector(side,distance).addScaledVector(forward,-distance*.43);
 if(name==='high'){
  // 把俯拍放在整段路线中部并按跨度升高，长距离追逐的尾帧仍然从上方拍。
  start.addScaledVector(to.clone().sub(from),.5);
  start.y=Math.max(from.y,to.y)+Math.max(4,distance*2.5,Math.hypot(to.x-from.x,to.z-from.z)*.70);
  start.addScaledVector(side,distance*.65);
 }else start.y=levels[0]+(name==='ground'?.20:.42)*Math.min(1,height);
 const end=start.clone();
 if(name==='ground'){
  end.add(v(follow.points[1]).sub(v(follow.points[0])));
  end.y=start.y+levels[1]-levels[0];follow.surface=true;
 }
 clearAimRigs(s);
 s.cameraLook=watch;
 if(name==='ground')s.cameraFollow=follow;
 s.move=name==='ground'?'跟拍':'固定';s.cameraPath='直线';delete s.cameraBend;
 s.cameras=[{eye:start.toArray(),aim:from.toArray(),fov:42,roll:0},{eye:end.toArray(),aim:to.toArray(),fov:42,roll:0}];
 if(name==='low'||name==='ground'){
  // 只在这两种预设的端点记录地面下限；普通机位与用户直接输入的地下机位不受限制。
  for(const [i,cam] of s.cameras.entries())cam.orbitFloor=levels[name==='ground'?i:0]+Math.min(.09,.12*Math.max(.1,height));
  selectLowAngle(stage,p,s,watch,start,end);
 }
}
