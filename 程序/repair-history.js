// 仅在返修稿通过校验、即将生效时保留原镜。历史记录归入工程，方便重开后恢复。
const cameraKeys=['cameraFollow','cameraLook','cameraParts','cameraEaseChosen','focus','scale','lens','move','cameras','viewRig','cameraPath','cameraBend','camHoldIn','camHoldOut','camRisePct','camFallPct','camEase','camEaseChosen','lookLock','requiredOnScreen','trackingId','support','trackFixture','fixtureFocus','shutter','directorCamera','lockCameraHold','lockCameraAxis'];
const blockingKeys=['frames','tempo','actions','dialogue','prop','events','soundCues','coastCue','fieldCue','lightExit','fixtureKeys','fixtureVisibility','settleSeconds','entryDamage','entrySignals','performance'];
const clone=structuredClone;
function copyKeys(from,to,keys){
 for(const k of keys){if(Object.hasOwn(from,k))to[k]=clone(from[k]);else delete to[k];}
}
export function guardRevision(original,proposed){
 const draft=clone(proposed),locks=original.repairLocks||{};
 draft.id=original.id;draft.repairLocks={...locks};
 if(locks.camera||locks.acting)draft.scene=original.scene;
 if(locks.camera){
  copyKeys(original,draft,cameraKeys);
  if(original.takeWindows?.camera)(draft.takeWindows??={}).camera=clone(original.takeWindows.camera);
  const required=new Set([original.focus,original.lookLock,original.trackingId,original.viewRig?.actor,original.viewRig?.gazeActor,original.cameraFollow?.actor,original.cameraLook?.actor,...(original.requiredOnScreen||[])]);
  for(const a of original.actions)if(required.has(a.actor)&&!draft.actions.some(v=>v.actor===a.actor))draft.actions.push(clone(a));
 }
 if(locks.acting){
  copyKeys(original,draft,blockingKeys);
  if(original.takeWindows?.scene)(draft.takeWindows??={}).scene=clone(original.takeWindows.scene);
  if(!draft.actions.some(a=>a.actor===draft.focus))draft.focus=original.focus;
 }else{
  // 已跨剪点定位或裁剪的录音属于用户的剪辑成果。相同台词保留原录音和音轨。
  const remaining=[...(draft.dialogue||[])];
  for(const old of original.dialogue||[]){
   if(old.timelineFrame==null && !old.manualFrame && !old.track && !old.trimHead && !old.trimTail && !old.gainDb && !old.muted)continue;
   const index=remaining.findIndex(v=>v.speaker===old.speaker&&v.text===old.text);
   if(index>=0){const line=remaining.splice(index,1)[0];Object.assign(line,clone(old));}
   else if(old.timelineFrame!=null)(draft.dialogue??=[]).push(clone(old));
  }
 }
 return draft;
}
export function rememberRevision(p,old,note){
 const versions=(p.repairVersions??={})[old.id]??=[];
 versions.push({time:new Date().toISOString(),note,shot:clone(old)});
}
export function revisionList(p,id){return p.repairVersions?.[id]||[];}
export function restoreRevision(p,id,version){
 const i=p.shots.findIndex(s=>s.id===id),saved=revisionList(p,id)[version];
 if(i<0||!saved)throw Error('此版本已不可用');
 const current=p.shots[i];rememberRevision(p,current,'还原前');p.shots[i]=clone(saved.shot);
 p.shots[i].repairLocks={...current.repairLocks};
}
