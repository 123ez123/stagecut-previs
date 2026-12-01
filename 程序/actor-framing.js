// 只检查导演指定的观看对象和有效时段。道具插入、空景和故意不让人看见的画面有各自的拍法。
import {Vector3} from 'three';
import {cameraInsideScenery} from './wheel-visibility.js';

export function actorFrameTask(p,s){
 const card=s.directorCard,screen=card?.screen;
 if(!s.directorCamera||!screen||s.viewRig?.eyes||s.fixtureFocus||s.lens==='细节'||card.framing==='ECU')return null;
 if(/遮住|遮没|消失|没出来|画外|看不见|故意挡|空镜/.test([screen.subject,screen.change].join(' ')))return null;
 const cast=p.roles.filter(r=>s.actions.some(a=>a.actor===r.id&&!a.continuityExtra));
 const named=cast.find(r=>r.name===screen.actor);
 let ids=named?[named.id]:cast.filter(r=>screen.subject?.includes(r.name)).map(r=>r.id);
 if(!ids.length&&card.framing==='TWO_SHOT'&&cast.length===2)ids=cast.map(r=>r.id);
 if(!ids.length)return null;
 if(card.framing==='TWO_SHOT')ids.push(...cast.filter(r=>cast.length===2||screen.subject?.includes(r.name)).map(r=>r.id));
 ids=[...new Set([...ids,...(s.requiredOnScreen||[]).filter(id=>cast.some(r=>r.id===id))])];
 const last=Math.max(1,s.frames-1),fps=p.fps||24;
 if(!Number.isFinite(screen.readFor)||screen.readFor<=0)return null;
 const times=[.1,.5,.9].map(q=>Math.max(0,Math.min(last,Math.round((screen.revealAt+q*screen.readFor)*fps)))/last);
 if(times.some(t=>!Number.isFinite(t)))return null;
 return {ids,times:[...new Set(times)],maximum:({CU:3,MCU:2,MS:1.5,TWO_SHOT:1.5,WS:1})[card.framing]??2,minimum:({CU:.26,MCU:.20,MS:.13,TWO_SHOT:.10,WS:.045})[card.framing]??.05};
}

export function readActorFrame(stage,task){
 // 体高用两个真正投影到取景框的点估算。再远的人即使落在正中心，也可能小到读不出动作。
 if(cameraInsideScenery(stage))return true;
 for(const id of task.ids){
  if(!stage.cast[id]?.p.visible)return true;
  const head=stage.project(id,.86),chest=stage.project(id,.62),feet=stage.project(id,.05);
  const height=Math.hypot(head.x-feet.x,head.y-feet.y)/2;
  if((!head.visible&&!chest.visible)||height<task.minimum||height>task.maximum||stage.occluded(id))return true;
 }
 return false;
}

export function canFitActorFrame(s){
 return !(s.repairLocks?.camera||s.viewRig||s.lookLock||s.trackFixture||s.lockCameraAxis||
    s.cameraBend||s.cameraPath&&s.cameraPath!=='直线'||s.move==='绕拍');
}

export function fitDirectorActors(p,s,stage,task,axisPenalty){
 if(!task||!canFitActorFrame(s))return null;
 const original=s.cameras,measure=()=>task.times.filter(t=>{stage.at(p,s,t,false);return readActorFrame(stage,task);}).length;
 const before=measure();
 if(!before)return null;
 // 关键动作以外本来能看到的人也要保住，不能用片中一帧的改善换取开场或收尾出画。
 const protectedTimes=[0,.25,.5,.75,1].filter(t=>{
  stage.at(p,s,t,false);return !readActorFrame(stage,task);
 });
 const directions=original.map(c=>new Vector3().fromArray(c.eye).sub(new Vector3().fromArray(c.aim)));
 if(directions.some(d=>d.lengthSq()<.0001))return null;
 const centerAt=t=>{
  stage.at(p,s,t,false);
  const center=new Vector3();for(const id of task.ids)center.add(stage.subjectPoint(id,.65));
  return center.multiplyScalar(1/task.ids.length);
 };
 const mid=centerAt(task.times[Math.floor(task.times.length/2)]);
 const centers=s.move==='固定'?[mid,mid]:[centerAt(0),centerAt(1)];
 stage.at(p,s,task.times[0],false);
 const firstCenter=centerAt(task.times[0]);
 const groupSpan=Math.max(0,...task.ids.map(id=>stage.subjectPoint(id,.65).distanceTo(firstCenter)));
 const height=Math.max(.1,...task.ids.map(id=>stage.subjectPoint(id,.95).distanceTo(stage.subjectPoint(id,.05))));
 const desired=({CU:.95,MCU:.70,MS:.50,TWO_SHOT:.42,WS:.20})[s.directorCard.framing]??.40;
 const halfFov=Math.tan(original[0].fov*Math.PI/360);
 const fit=Math.max(height/(2*desired*halfFov),groupSpan/(halfFov*.8*stage.cam.aspect),.25);
 const penalty=axisPenalty();const vertical=new Vector3(0,1,0);
 // 首先只平移瞄点。仍看不清时沿原观察侧调整距离、高度；同时检查两端剪点和完整读图窗口。
 // 两个端点采用相同比例及偏角，保留导演设计的推拉差值和观察方向。
 try{
  for(const length of [directions[0].length(),fit,fit*.68,fit*.45,directions[0].length()*.5,fit*1.45]){
   for(const turn of [0,22,-22,42,-42])for(const lift of [0,.55]){
    s.cameras=original.map((c,i)=>{
     const dir=directions[i].clone().multiplyScalar(length/directions[0].length()).applyAxisAngle(vertical,turn*Math.PI/180);
     dir.y+=height*lift;
     return {...c,aim:centers[i].toArray(),eye:centers[i].clone().add(dir).toArray()};
    });
    if(!measure()&&axisPenalty()<=penalty&&protectedTimes.every(t=>{
     stage.at(p,s,t,false);return !readActorFrame(stage,task);
    }))return {before,after:0};
   }
  }
 }catch(e){s.cameras=original;throw e;}
 s.cameras=original;return {before,after:before};
}
