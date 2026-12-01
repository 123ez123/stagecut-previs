// 只在首排时把有明确“听完才做”的局部表演对到实录。录音结尾是保守边界，避免在台词仍在播放时抢反应。
import {sourceFrames} from './audio-timeline.js';
import {strength} from './posebeats.js';
const afterSpeech=/(?:末字|尾字|最后一(?:个)?字|话音)[^。；，]{0,7}(?:后|落|完|定)|(?:听完|说完)[^。；，]{0,10}(?:后|才)/;
const beforeSpeech=/(?:没|未)(?:有)?(?:等|等到|等他|等她)?(?:听完|说完|落定)|(?:没|未)说完|(?:话音|末字|尾字)未落|尚未落|(?:说完|听完|落(?:完|下|定))之?前|(?:末字|尾字)[^，。；]{0,4}同时|不等[^。；，]{0,8}说完/;
const responses=[/眨(?:眼|动)?/,/点头/,/摇头/,/低头|垂头/,/抬头|抬眼/,/偏头|侧头/,/转头|回头/,/缩肩|耸肩/,/后仰|后缩|躲闪/];
const manual=line=>line.manualFrame||line.audioPin||Number.isInteger(line.timelineFrame)||line.trimHead||line.trimTail;
export function conformSpokenReactions(project){
 const fps=project.fps||24,rows=[];
 for(const [index,s] of project.shots.entries()){
  const c=s.directorCard,w=c?.screen;
  if(s.reactionTiming||!w||w.allowTail||!(w.readFor>0)||!Number.isFinite(w.revealAt)||s.takeWindows||s.repairLocks?.acting||s.repairLocks?.rhythm)continue;
  const lines=s.dialogue||[],last=lines.at(-1),written=w.lines?.at(-1);
  if(!last?.clip||!last.samples||last.muted||last.throughCut||lines.some(manual)||last.text!==written?.text||last.speaker!==written?.speaker)continue;
  // 多句台词时，只以明确的最后一句为接点；抢白、钉住全局帧或从别镜提早开口的情况保留原安排。
  if(lines.length>1||project.shots.slice(index+1).some(next=>next.dialogue?.some(d=>Number.isInteger(d.timelineFrame)||d.frame<0)))continue;
  const role=project.roles?.find(r=>r.name===w.actor),a=role&&s.actions?.find(v=>v.actor===role.id);
  if(!a||last.speaker===w.actor||a.manualAttention||a.takeWindow)continue;
  const story=[w.change,c.blocking,s.rhythm?.signal].filter(Boolean);
  if(!story.some(text=>afterSpeech.test(text)&&!beforeSpeech.test(text))||beforeSpeech.test(w.change))continue;
  const describes=(re,text)=>re.test(text)&&!new RegExp('(?:不再|没有|始终不|没|不敢|不|未)(?:再|敢)?'+ '(?:'+re.source+')').test(text);
  const verbs=responses.filter(re=>describes(re,w.change));
  const cues=(a.poseCues||[]).filter(q=>!q.link&&!q.manualDirection&&verbs.some(re=>describes(re,q.name))&&
      Math.abs(q.signal+q.delay-w.revealAt*fps)<=Math.max(3,fps*.25));
  if(cues.length!==1)continue;
  const cue=cues[0],blink=responses[0].test(cue.name);
  if(blink&&(role.model||role.silhouette||['汽车','赛车','大型猫科'].includes(role.profile)))continue;
  if(!blink&&!['yaw','lean','bank','look','pitch'].some(k=>cue[k]))continue;
  const audioEnd=(last.frame||0)+sourceFrames(last),base=s.frames;
  cue.signal=Math.max(cue.signal,audioEnd);
  const start=cue.signal+cue.delay,peak=start+cue.attack,settled=peak+cue.hold+cue.release;
  const readFrames=Math.ceil(w.readFor*fps);
  s.frames=Math.max(base,start+readFrames,settled+1);
  if(blink)cue.eyeBlink=true;
  s.reactionTiming={actor:a.actor,audioEndFrame:audioEnd,startFrame:start,peakFrame:peak,settledFrame:settled,
   readFrames,fromFrames:base,toFrames:s.frames};
  if(s.frames>base)rows.push({id:s.id,fromFrames:base,toFrames:s.frames,tailFrames:0,kind:'末字后读反应'});
 }
 if(rows.length){
  const actual=project.shots.reduce((sum,s)=>sum+s.frames,0);
  const timing=project.dialogueTiming??={planned:actual-rows.reduce((n,r)=>n+r.toFrames-r.fromFrames,0),rows:[]};
  timing.actual=actual;timing.rows??=[];timing.rows.push(...rows);
 }
}
export function eyeOpenAt(cues,frame){
 let closed=null;
 for(const q of cues||[])if(q.eyeBlink)closed=Math.max(closed||0,strength(q,frame));
 return closed===null?null:Math.max(.10,1-closed);
}
