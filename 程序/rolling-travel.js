// 缩成球后沿坡滚动，使用导演标明的米数和秒数。只有姿态、轨迹和运动窗口都对得上时才接管步行限速。
import {stageBallForms} from './ball-form.js';
function signature(a,r){
 return JSON.stringify([a.actor,a.action,a.start,a.end,a.via,a.groundLevels,a.speed,a.targetMps,a.holdIn,a.holdOut,
  a.enterMoving,a.leaveMoving,a.entryMps,a.exitMps,r.walkMps,r.runMps,r.accel]);
}
export function rollSpeed(a,r){
 const roll=a.rollingTravel;
 return roll?.state==='bound'&&roll.setup===signature(a,r)?roll.speedMps:null;
}
export function bindRollingTravel(p,shots,measure){
 if(!p.script||!shots.some(s=>s.directorCard?.previs?.motions?.length))return;
 // 身份沿前后镜继承。正式成片前会用最终帧数重新计算缩球/展开的实际帧。
 stageBallForms(p);
 for(const s of shots){
  if(s.repairLocks?.acting)continue;
  const card=s.directorCard;if(!card?.previs?.motions||Math.abs(s.frames-card.seconds*p.fps)>1)continue;
  for(const a of s.actions){
   if(!a.ballForm?.from||!a.ballForm.to||a.ballForm.manual||a.continuityExtra||a.takeWindow||a.takeKeys||a.rideOn||a.teleport||
    a.elastic||a.jumpHeight||a.speed!==undefined&&a.speed!==1||a.targetMps!=null||a.entryMps!=null||a.exitMps!=null||
    a.holdIn||a.holdOut||a.enterMoving===false||a.leaveMoving===false||a.action!=='走'&&a.action!=='跑')continue;
   const role=p.roles.find(r=>r.id===a.actor);
   if(!role||role.float||role.walkMps!=null||role.runMps!=null)continue;
   const rows=card.previs.motions.filter(m=>m.object===role.name&&m.mode==='现实');
   if(rows.length!==1)continue;
   const row=rows[0];
   if(!(row.distanceM>.5&&row.durationSeconds>0)||row.startSeconds>.5/p.fps||Math.abs(row.durationSeconds-card.seconds)>1/p.fps)continue;
   const meters=measure(a,role).total;
   const state=Math.abs(meters-row.distanceM)<=Math.max(.15,row.distanceM*.10)?'bound':'distance-mismatch';
   const record={state,actor:a.actor,expectedM:row.distanceM,actualM:meters,seconds:row.durationSeconds};
   // 短路线不能假称拍到了长街。保留与道具、相邻演员的已有世界坐标，记录差额供正式审片与返修用。
   if(state==='bound')Object.assign(record,{speedMps:meters/row.durationSeconds,setup:signature(a,role)});
   a.rollingTravel=record;
  }
 }
}
