import {propSurfaceEvent} from './prop-action.js';
import {evidenceKind,reviewGroups,repeatedContacts,summarizeReview,reviewSummaryLabel} from './review-queue.js';
import {missingPropMotions} from './motion-representation.js';
import {dialogueEvents} from './audio-timeline.js';
// 数值、画面意见、人工复看的原话分别保留。有意遮挡可以说明；已证实的错误需要返修。
export const dimensions={physics:'物理速度',camera:'拍摄',blocking:'调度',occlusion:'遮挡',rhythm:'节奏',pose:'朝向姿态'};
export const reviewVersion=2;

function dimensionOf(level){
 if(/遮挡|穿模/.test(level))return 'occlusion';
 if(/朝向|视线|姿态|身体/.test(level))return 'pose';
 if(/节奏|刺激|因果|反应/.test(level))return 'rhythm';
 if(/速度|物理/.test(level))return 'physics';
 if(/机位|构图|拍摄|视点/.test(level))return 'camera';
 return 'blocking';
}
function actionTiming(p,shot,planned,measured){
 // 同名的多个计划段、往返及剪出的子镜不能拿整段包络冒充某一个动作。
 if(planned.length!==1||shot.takeWindows||measured.activeSegments!==1||measured.reversals||
    measured.firstSampleFrame!==0||measured.lastSampleFrame!==shot.frames-1||measured.sampledIntervals!==shot.frames-1)return null;
 const m=planned[0],fps=p.fps||24;
 if(m.mode!=='现实'||!(m.distanceM>0&&m.durationSeconds>0)||!Number.isFinite(m.startSeconds))return null;
 const actor=p.roles?.find(r=>r.name===m.object),a=actor&&shot.actions?.find(v=>v.actor===actor.id);
 if(measured.kind==='角色'){
  if(!a||a.rideOn||a.teleport||a.elastic||a.takeWindow||a.mount||a.dismount)return null;
 }else if(measured.kind==='布景'){
  if(!p.sets?.find(v=>v.id===shot.scene)?.blocks?.some(f=>f.name===m.object&&!f.supportId))return null;
 }else if(measured.kind?.startsWith('道具')){
  // 手持物会随载具或人物一起移动。只有明确的独立桌面滑动才能单独核对节奏。
  const ev=propSurfaceEvent(shot),slide=ev?.kind==='滑动'?ev:null,table=slide&&p.sets?.find(s=>s.id===shot.scene)?.blocks?.find(b=>b.name===slide.target);
  if(!shot.prop?.slideStart||!shot.prop.slideEnd||!table||table.supportId||shot.fixtureKeys?.[table.id]?.length>1)return null;
 }else return null;
 const start=measured.firstActiveFrame/fps,end=measured.lastActiveFrame/fps,goalEnd=m.startSeconds+m.durationSeconds;
 // 允许至多六帧的取样、缓起和缓停差异。明显的节拍差异交给剪辑师核实。
 const tolerance=Math.max(2/fps,Math.min(6/fps,m.durationSeconds*.08));
 if(Math.max(Math.abs(start-m.startSeconds),Math.abs(end-goalEnd))<=tolerance+1e-8)return null;
 const ending=measured.lastActiveFrame===shot.frames-1?' 秒镜尾仍在移动':' 秒停稳';
 return m.object+' 预计 '+m.startSeconds.toFixed(2)+' 秒开始移动、'+goalEnd.toFixed(2)+' 秒结束。逐帧实测 '+start.toFixed(2)+' 秒开始移动，'+end.toFixed(2)+ending+'，实际移动 '+measured.activeSeconds.toFixed(2)+' 秒，移动期间均速 '+measured.movingMeanMps.toFixed(2)+' 米/秒。';
}
// 以最终逐帧采样为准。对白延长镜头后仍能检查原导演要求的世界行程，不修改表演、对白或剪点。
export function rollingDistanceFinding(p,s,plans,m){
 if(plans.length!==1||m?.kind!=='角色'||m.firstSampleFrame!==0||m.lastSampleFrame!==s.frames-1||
    m.sampledIntervals!==s.frames-1||!Number.isFinite(m.meters)||s.takeWindows)return null;
 const plan=plans[0],r=p.roles?.find(r=>r.name===m.object),a=r&&s.actions?.find(a=>a.actor===r.id);
 if(!a?.ballForm?.from||!a.ballForm.to||a.takeWindow||a.rideOn||a.teleport||
    plan.mode!=='现实'||!(plan.distanceM>.5&&plan.durationSeconds>0))return null;
 const diff=m.meters-plan.distanceM;
 if(Math.abs(diff)<=Math.max(.35,plan.distanceM*.25))return null;
 return {code:'rolling-distance',object:r.name,expectedM:plan.distanceM,actualM:m.meters,seconds:plan.durationSeconds,
  text:r.name+' 的滚动路线预计 '+plan.distanceM.toFixed(2)+' 米 / '+plan.durationSeconds.toFixed(2)+' 秒，最终 '+s.frames+
   ' 帧实测 '+m.meters.toFixed(2)+' 米，'+(diff<0?'少走':'多走')+Math.abs(diff).toFixed(2)+' 米。请核对路线与场景地标。'};
}
export function buildProductionReport(p,issues,clearance,measure,scope=p.shots){
 const current=p.visualReview?.version===reviewVersion&&!p.visualReview.stale;
 const dialogue=dialogueEvents(p);
 const offsets=new Map();let cursor=0;
 for(const shot of p.shots){offsets.set(shot.id,cursor);cursor+=shot.frames;}
 const shots=scope.map(s=>{
  const visual=current&&p.visualReview.rows.find(v=>v.id===s.id);
  const {issues:physical,readings}=measure(p,s,clearance?.propReadings?.[s.id]);
  const findings=[],stagedContacts=[];
  function add(area,text,repair=false,mayConfirm=true,evidence={kind:'motion'}){
   // 同名布景也可能有相同接触帧段；签一条证据只能对应到这一对实体。
   const pair=evidence.contact?.pairIds;
   const key=JSON.stringify(pair?.length===2?[s.id,area,text,[...pair].sort()]:[s.id,area,text]);
   findings.push({area,text,repair,key,mayConfirm,...evidence,reason:mayConfirm&&!repair?p.reviewSignoffs?.[key]||'':''});
  }
  for(const n of issues.filter(n=>n.id===s.id)){
   const {id,msg,level,severity,...detail}=n;
   add(dimensionOf(level),msg,severity==='repair',true,{...detail,kind:evidenceKind(n),source:level});
  }
  for(const n of physical)add('physics',n.object+' · '+n.message,n.severity==='repair',true,{kind:'motion',code:n.code,object:n.object});
  for(const row of clearance?.rows||[]){
   if(row.id!==s.id)continue;
   if(row.plannedSupport&&row.severity!=='repair'){stagedContacts.push(row);continue;}
   add('occlusion',row.label+' · 第 '+(row.start+1)+'–'+(row.end+1)+' 帧相交',row.severity==='repair',true,
    {kind:'contact',contact:{pairIds:row.pairIds,label:row.label,start:row.start,end:row.end}});
  }
  for(const [area,title] of Object.entries(dimensions)){
   const check=visual?.checks?.[area];
   if(!check){add(area,title+'缺少本版画面复核',false,true,{kind:'coverage'});continue;}
   if(check.status==='返修'||check.status==='待复看')add(area,check.evidence,check.status==='返修',true,{kind:'visual'});
  }
  // 距离是导演预计，一项表演可能由数段动作构成。未能对应的对象列为待查，防止漏拍道具。
  const planned=s.directorCard?.previs?.motions||[];
  for(const missing of missingPropMotions(p,s))add('blocking',missing,true);
  for(const a of s.actions||[]){
   if(!a.teleport&&!a.elastic)continue;
   const name=p.roles?.find(v=>v.id===a.actor)?.name||a.actor;
   const rule=planned.some(m=>m.object===name&&m.mode==='特殊'&&m.exceptionQuote?.trim());
   if(!rule&&!a.motionException?.trim())add('physics',name+' 使用'+[a.teleport&&'瞬移',a.elastic&&'弹性'].filter(Boolean).join('和')+'；请在卡通表演面板补本镜依据，或记录已有设定的原句。');
  }
  for(const name of new Set(planned.map(m=>m.object))){
   const actions=planned.filter(m=>m.object===name);
   if(actions.some(m=>m.mode==='特殊'))continue;
   const target=actions.reduce((v,m)=>v+m.distanceM,0);
   const matching=readings.filter(r=>r.object===name),measured=matching[0];
   const part=(p.roles||[]).find(r=>name.startsWith(r.name)&&/^[（(].*(手|头|身|肩|眼|臂|轮|腿|腰|颈|指|脚).*[）)]$/.test(name.slice(r.name.length).trim()));
   if(!measured&&part){
    // 白模头、手等部位应通过姿态或真实接触点确认，不能写成整个人走过的米数。
    if(!visual?.checks?.pose||visual.checks.pose.status!=='通过')add('pose',name+' 是附着部位，请核对其朝向、接触帧和动作起止。');
    continue;
   }
   if(!measured){if(target>0)add('physics','运动表中的「'+name+'」有 '+target.toFixed(2)+' 米调度，缺少同名对象的实际采样');continue;}
   if(measured.kind==='通信信号')continue;
   const timing=matching.length===1&&actionTiming(p,s,actions,measured);
   if(timing)add('rhythm',timing);
   const diff=Math.abs(measured.meters-target);
   const roll=matching.length===1&&rollingDistanceFinding(p,s,actions,measured);
   if(roll)add('physics',roll.text,true,false,{kind:'motion',code:roll.code,object:name,expectedM:roll.expectedM,actualM:roll.actualM});
   else if(diff>Math.max(.35,target*.25))add('physics',name+' 预计 '+target.toFixed(2)+' 米，实际 '+measured.meters.toFixed(2)+' 米，请核对调度变化');
  }
  // 这里只量已标注的动作、刺激与对白；连续行进、表演留白仍要看实际镜头。
  const marks=new Set([0,s.frames]),start=offsets.get(s.id);
  const mark=f=>{if(Number.isFinite(f)&&f>0&&f<s.frames)marks.add(Math.round(f));};
  for(const e of s.events||[])mark(e.at*(s.frames-1));
  if(s.prop)mark(s.prop.at*(s.frames-1));
  for(const a of s.actions||[]){
   mark(a.teleport?.frame);mark(a.elastic?.frame);
   for(const cue of a.poseCues||[]){mark(cue.signal);mark(cue.signal+cue.delay);mark(cue.signal+cue.delay+cue.attack);}
  }
  for(const d of dialogue){if(!d.line.muted&&d.start<start+s.frames&&d.end>start){mark(d.start-start);mark(d.end-start);}}
  const sorted=[...marks].sort((a,b)=>a-b);let widest=[0,0];
  for(let i=1;i<sorted.length;i++)if(sorted[i]-sorted[i-1]>widest[1]-widest[0])widest=[sorted[i-1],sorted[i]];
  // 长时间赶路并非错误。在有明显位移且缺少对白/事件落点时，指出实际复看区间，供导演决定要不要留。
  const unmarked=(widest[1]-widest[0])/p.fps;
  const inSpeech=dialogue.some(d=>!d.line.muted&&d.start<start+widest[1]&&d.end>start+widest[0]);
  const mover=readings.filter(m=>m.meters>=6&&m.meanMps>=.5).sort((a,b)=>b.meters-a.meters)[0];
  if(mover&&unmarked>=6&&widest[1]-widest[0]>=s.frames*.45&&!inSpeech){
   add('rhythm',mover.object+' 本镜移动 '+mover.meters.toFixed(1)+' 米。第 '+widest[0]+'–'+widest[1]+' 帧期间没有标记的刺激、反应或对白，持续 '+unmarked.toFixed(2)+' 秒。连看路标、主体和前后景的变化，决定在哪里切或为何保留长镜。');
  }
  return {id:s.id,name:s.name,scene:s.scene,frames:s.frames,readings,findings,stagedContacts,groups:reviewGroups(findings),checks:visual?.checks||null,
   rhythm:{markedFrames:sorted.slice(1,-1),longestUnmarkedFrames:widest}};
 });
 const frames=scope.reduce((v,s)=>v+s.frames,0);
 // 单镜导出只继承本镜的实扫记录。等长的另一镜不能代替，别场的未覆盖模型也不能算到本镜。
 const frameCounts=new Map(scope.map(s=>[s.id,s.frames]));
 const matched=new Map((clearance?.shotScans||[]).filter(x=>frameCounts.has(x.id)&&frameCounts.get(x.id)===x.frames).map(x=>[x.id,x]));
 const whole=frameCounts.size===p.shots.length&&p.shots.every(s=>frameCounts.get(s.id)===s.frames);
 const legacyWhole=!!clearance&&!Array.isArray(clearance.shotScans)&&whole&&clearance.frames===frames;
 const scanned=scope.length>0&&(legacyWhole||matched.size===scope.length);
 const scannedFrames=legacyWhole?frames:[...matched.values()].reduce((n,x)=>n+x.frames,0);
 const unresolved=shots.flatMap(s=>s.findings).filter(f=>!f.reason);
 const uncovered=legacyWhole?clearance.uncovered||[]:[...new Set([...matched.values()].flatMap(x=>x.uncovered||[]))];
 // 未覆盖的模型仍可由画面核实；必须记下具体模型及此版画面的人工核对依据。
 const gaps=uncovered.map(label=>{
  const key=JSON.stringify(['模型覆盖',label]);return {label,key,reason:p.reviewSignoffs?.[key]||''};
 });
 const report={version:reviewVersion,frames,scanned,counts:summarizeReview(shots,gaps,scanned),repeatedContacts:repeatedContacts(shots),scannedFrames,gaps,shots,
  open:unresolved.length+gaps.filter(g=>!g.reason).length+(scanned?0:1),
  accepted:scanned&&!unresolved.length&&gaps.every(g=>g.reason)&&shots.length>0};
 report.summary=reviewSummaryLabel(report);return report;
}
