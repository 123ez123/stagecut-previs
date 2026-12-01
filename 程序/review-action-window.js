// 审片截图来自实际播放帧。导演说“要拍什么”和现场已生成的几何证据分开交给审核。
export function reviewActionFrames(shot,fps){
 const last=Math.max(0,shot.frames-1);
 const clamp=f=>Math.max(0,Math.min(last,Math.round(f)));
 const reaction=shot.reactionTiming;
 if(reaction&&[reaction.audioEndFrame,reaction.startFrame,reaction.peakFrame,reaction.settledFrame].every(Number.isFinite)){
  // 看末字落下前、反应开始、动作峰值和恢复后的停留，防止均分全镜恰好漏拍一次眨眼。
  return [reaction.audioEndFrame-1,reaction.startFrame,reaction.peakFrame,reaction.settledFrame+1].map(clamp);
 }
 const take=shot.detailInsert;
 // 对白可能延长镜长。与布景关键帧共用归一化时间才能截到导出时的真正接点。
 const insert=take?.keyTimes?.length?take.keyTimes.filter(Number.isFinite).map(t=>t*last):take?.keyFrames?.filter(Number.isFinite);
 // 揭示镜上的受压帧号属于前镜，当前这镜应按自己的读图窗口取样。
 const contacts=(shot.supportContactChecks||[]).filter(c=>c.phase!=='揭示落点'&&(!c.pressureShot||c.pressureShot===shot.id)).flatMap(c=>[c.touchFrame,c.pressureFrame,c.crossFrame]).filter(Number.isFinite);
 const marks=[...new Set((insert?.length?insert:contacts).map(clamp))].sort((a,b)=>a-b);
 if(marks.length){
  // 给出动作前后的对照。若发生在同一帧，补上前后帧；长动作优先保留关键变化。
  const lo=marks[0],hi=marks.at(-1);
  if(Number.isFinite(take?.leadEnd)&&take.leadEnd>0&&take.leadEnd<1){
   // 前两张验局部的前后变化，后两张验回到全景后的动作结果，不能要求同一帧同时看见两种景别。
   const firstWide=clamp(Math.floor(take.leadEnd*last)+1);
   return [Math.min(lo,firstWide-1),Math.min(hi,firstWide-1),firstWide,clamp((firstWide+last)/2)];
  }
  if(marks.length===4)return marks;
  if(marks.length===3&&!insert?.length)return [clamp(lo-1),lo,marks[1],hi];
  if(marks.length>=3)return [Math.max(0,lo-1),marks[Math.floor((marks.length-1)/2)],hi,clamp(hi+2)];
  return [clamp(lo-2),lo,hi===lo?clamp(hi+1):hi,clamp(hi+2)];
 }
 return null;
}
export function directorWindowFrames(shot,fps){
 const w=shot.directorCard?.screen;
 if(!Number.isFinite(w?.revealAt)||!Number.isFinite(w.readFor)||w.readFor<=0)return null;
 const last=Math.max(0,shot.frames-1),first=w.revealAt*fps,end=(w.revealAt+w.readFor)*fps;
 return [first-2,first,(first+end)/2,end].map(f=>Math.max(0,Math.min(last,Math.round(f))));
}
export function reviewStagingEvidence(s){
 return {screen:s.directorCard?.screen,reactionTiming:s.reactionTiming,blocking:s.directorCard?.blocking,carry:s.directorCard?.carry,
  localProps:(s.closeupProps||[]).map(b=>({id:b.id,name:b.name,kind:b.kind})),detailInsert:s.detailInsert,
  supportContacts:s.supportContacts,supportContactChecks:s.supportContactChecks};
}
