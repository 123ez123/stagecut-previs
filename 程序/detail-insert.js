// 首拍时把导演点出的局部动作编译成镜头私有白模和普通布景关键帧。
// 播放、逐帧导出、存档重开都通过相同的部件和绝对帧取样。
import {Raycaster,Vector2,Vector3} from 'three';
import {takeFragment} from './reaction.js';
import {fixtureReading} from './framing-target.js';

const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const shell=/(?:壳(?:缝|口|片|瓣|沿|内|缘)|甲(?:缝|片)|背甲|甲壳|硬壳)/;
const held=/(?:悬(?:停|住|着|在)|停(?:住|顿|下)|悬而未落|收住|僵住|定住)/;
const tip=/(?:爪尖|爪子|爪指|指尖|前爪|脚爪)/;
const foot=/(?:脚爪|赤脚|光脚|裸足|脚趾|趾尖|足爪|脚掌|后爪|脚尖|脚丫)/;
const slot=/(?:缝|槽|间隙|缺口)/;
const catchIn=/(?:扣(?:进|入|住|牢|紧|在|下)|勾(?:进|入|住|牢|紧)|卡(?:入|进|住|牢)|嵌入|抠(?:住|进)|钩住|钩(?:进|入|住)|抓(?:紧|住)|咬(?:进|住)|插(?:入|进)|楔入)/;
function madeContact(text){
 return text.split(/[。；，、！？,;]/u).some(clause=>catchIn.test(clause)&&
  !/(?:尚未|始终未|没有|没能|未能|不要|不能|并未|未|没)(?:成功|真正|来得及)?(?:扣|卡|钩|勾|抓|插|咬|嵌|抠|楔)/.test(clause));
}
const eye=/(?:眼睛|眼眸|双眼|左眼|右眼|近眼|一只眼|睁眼|睁开眼|瞳孔)/;
const eyeAction=/(?:睁|眨|露出|探出|窥|露眼|张开)/;
function shellOpening(text){
 // 眼睑张开、远处的门打开，都不能当作背甲张开。要求同一个短句里动作与部位相邻。
 const object='(?:壳缝|甲缝|壳口|壳瓣|壳片|甲片|背甲|甲壳|硬壳|两侧甲壳|内侧甲片)';
 const movement='(?:撑开|掰开|张开|分开|分离|开启|裂开|打开|展开|掀开|推开|松开|翕开|变宽|扩大|拉开)';
 const opensAfter=new RegExp(object+'(?:(?:开始|随后|随即|向外|逐渐|重新|终于|慢慢|一点点|轻轻|被|才|再|就|缓缓|略微|慢慢地|自行|继续|渐渐|进一步|明显|朝两侧|向两侧|往两边|一起|被顶|被撑|被推|被挤))*'+movement);
 const opensBefore=new RegExp(movement+'(?:了|两侧的|两片|两侧|相邻的|相邻|内侧|一道|外侧|身上的|紧闭的)*'+object);
 return text.split(/[，。；、！？,;]/).some(clause=>opensAfter.test(clause)||opensBefore.test(clause));
}
export function insertIntent(p,s){
 const card=s.directorCard,screen=card?.screen;
 if(!screen||!s.directorCamera||s.detailInsert||s.closeupProps?.length||
   Object.values(s.repairLocks||{}).some(Boolean)||s.viewRig?.eyes||s.takeWindows||
   !(['CU','ECU'].includes(card.framing)||s.scale==='特写'&&s.lens==='细节'))return null;
 const subject=screen.subject||s.viewSubject||'',behavior=[screen.change,card.blocking,s.name].filter(Boolean).join('。');
 // 只在镜头主体里识别局部。原文证据经常引用后一镜的整段动作，不能用它给本镜强加表演。
 let kind;
 if((foot.test(subject)||slot.test(subject)&&foot.test(behavior))&&slot.test(subject+' '+behavior)&&madeContact(behavior))kind='foot-slot';
 else if((shell.test(subject)||tip.test(subject))&&shellOpening(behavior))kind='shell-open';
 else if(eye.test(subject)&&shell.test(subject+' '+behavior)&&eyeAction.test(behavior))kind='shell-eye';
 else if(tip.test(subject)&&held.test(behavior)&&shell.test(subject+' '+behavior))kind='held-claw';
 else return null;
 const cast=p.roles.filter(r=>s.actions.some(a=>a.actor===r.id&&!a.continuityExtra));
 const named=cast.filter(r=>subject.includes(r.name));
 // 反应主体可能是观察者；明确写了“某人的脚/眼”时，优先以部位前最近的角色作为实物主人。
 const partAt=subject.search(kind==='foot-slot'?foot:kind==='shell-eye'?eye:tip.test(subject)?tip:shell);
 const prefix=partAt<0?'':subject.slice(0,partAt);
 const explicit=named.filter(r=>prefix.includes(r.name)).sort((a,b)=>prefix.lastIndexOf(b.name)-prefix.lastIndexOf(a.name))[0];
 const actor=explicit||(named.length===1?named[0]:null)||cast.find(r=>r.name===screen.actor)||cast.find(r=>r.name===card.owner)||cast.find(r=>r.id===s.focus);
 if(!actor||actor.model)return null;
 return {kind,actor,hasTip:tip.test(subject)||kind==='shell-open'&&tip.test(screen.change||''),
  eyeAlreadyOpen:/(?:睁开着|睁开的|已经睁开|保持睁眼)/.test(subject),
  hasEye:eye.test(subject)||kind==='shell-open'&&eye.test([screen.change,card.blocking,card.cameraIntent?.target].join(' '))};
}

const part=(shape,center,size)=>({shape,center,size});
// 接缝处保留平直的咬合边，外沿和横向甲带作弧形。两半合拢时读成一整片甲壳。
function plate(sign){
 return [part('方盒',[-sign*.08,.47,0],[.84,.84,.64]),
  part('椭球',[sign*.27,.46,0],[.46,.83,.68]),
  ...[.24,.55,.82].map(y=>part('椭球',[0,y,.08],[1,.30,.80]))];
}
const toe=[
 part('方盒',[0,.44,-.065],[.82,.29,.79]),part('椭球',[0,.70,-.25],[.75,.60,.45]),
 ...[-.29,0,.29].map(x=>part('方盒',[x,.20,.427],[.19,.4,.14]))
];
const claw=[
 part('椭球',[0,.38,-.115],[.85,.61,.72]),
 part('方盒',[0,.65,.265],[.42,.4,.42]),part('椭球',[0,.87,.435],[.32,.26,.13])
];
const slab=[part('方盒',[0,.5,0],[1,1,1])];
function rehearsal(p,s,plan,origin,angle,height){
 const {kind,actor,hasTip,hasEye}=plan,props=[],keys={},id=n=>'detail-'+s.id+'-'+n;
 const cos=Math.cos(angle),sin=Math.sin(angle),h=height;
 const offset=(x,z)=>[(x*cos+z*sin)*h,(-x*sin+z*cos)*h];
 const world=(x,y,z)=>{const [dx,dz]=offset(x,z);return [origin.x+dx,origin.y+y*h,origin.z+dz];};
 function make(code,name,shape,dimensions,position,color){
  // 保存与重新打开白模时三个外形尺寸都至少为一厘米。小角色的眼睑、瞳孔也走相同的尺寸约束。
  const [x,y,z]=world(...position),[w,bh,d]=dimensions.map(v=>Math.max(.01,v*h));
  const block={id:id(code),kind:'自定义白模',name,w,h:bh,d,x,y,z,scale:1,yaw:angle*180/Math.PI,color,whitebox:shape};
  props.push(block);return block;
 }
 const last=s.frames-1,fps=p.fps||24,sec=last/fps;
 const seen=Number.isFinite(s.directorCard.screen.revealAt)?s.directorCard.screen.revealAt:sec*.58;
 const settle=clamp(Math.round(seen*fps),Math.min(4,last),Math.max(Math.min(4,last),last-2));
 const prep=Math.max(0,settle-Math.round(Math.min(sec*.46,.7)*fps));
 const hold=Math.max(0,prep-Math.max(2,Math.round(Math.min(sec*.16,.42)*fps)));
 const keyFrames=[...new Set([Math.max(0,hold-2),prep,settle,Math.min(last,settle+Math.ceil(fps*.14))])];
 function animate(b,poses){
  const entries=new Map();
  for(const [frame,x,y,z,tilt=0,roll=0] of poses){const [dx,dz]=offset(x,z);entries.set(frame,[frame/last,dx,y*h,dz,tilt,0,roll]);}
  keys[b.id]=[...entries.entries()].sort(([a],[b])=>a-b).map(([,v])=>v);
 }
 let witness,surfaces,aim,pupil;
 if(kind==='foot-slot'){
  // 槽沿沿屏幕横向延伸。落点时，掌底已支在板面上；伸出的三只钝爪进入两块板之间的真实狭缝。
  const boards=[-.271,.271].map((z,i)=>make('bank'+i,i?'前侧槽沿':'后侧槽沿',slab,[1.25,.09,.50],[0,0,z],i?'#a69e88':'#b6ae95'));
  witness=make('foot',actor.name+'的脚爪',toe,[.19,.145,.225],[0,.075,-.092],actor.color||'#ae8057');
  animate(witness,[[0,0,.16,-.10,-13],[prep,0,.13,-.07,-10],[settle,0,0,0],[last,0,0,0]]);
  surfaces=boards;aim=world(0,.18,-.055);
 }else{
  make('lining','壳内衬',[part('椭球',[0,.5,0],[1,1,1])],[1.15,.66,.15],[0,-.12,-.11],'#3f3733');
  const shells=[-1,1].map((sign,i)=>{
   const b=make('shell'+i,(i?'右':'左')+'侧甲片',plate(sign),[.42,.44,.16],[sign*.213,-.055,0],actor.color||'#aa7852');
   if(kind==='shell-eye')animate(b,[[0,sign*.04,0,0],[Math.max(0,settle-Math.round(fps*.22)),sign*.04,0,0],[settle,sign*.09,0,0],[last,sign*.09,0,0]]);
   if(kind==='shell-open')animate(b,[[0,0,0,0],[prep,0,0,0],[settle,sign*.08,0,0,0,-sign*8],[last,sign*.08,0,0,0,-sign*8]]);
   return b;
  });
  witness=shells[0];surfaces=shells;
  if(hasEye){
   // 上眼睑以眼的高度为标尺抬起。镜头只写露眼时，保留壳缝这一前景边界。
   const pos=kind==='shell-eye'?[0,.15,.038]:[-.055,.22,.097];
   const socket=make('eye',actor.name+'的近眼',[part('椭球',[0,.5,0],[1,1,1])],[.11,.080,.046],pos,'#e8d7bb');
   pupil=make('pupil',actor.name+'的瞳孔',[part('椭球',[0,.5,0],[1,1,1])],[.047,.052,.021],
    [pos[0],pos[1]+.012,pos[2]+.023],'#302823');
   const lid=make('lid',actor.name+'的上眼睑',[part('椭球',[0,.5,0],[1,1,1])],[.118,.086,.023],
    [pos[0],pos[1]-.002,pos[2]+.039],actor.color||'#aa7852');
   const openBy=kind==='shell-eye'?settle:Math.max(2,hold);
   const beforeEye=Math.max(0,openBy-Math.max(2,Math.round(fps*.22)));
   animate(lid,plan.eyeAlreadyOpen&&kind==='shell-open'?[[0,0,.066,-.014,-18],[last,0,.066,-.014,-18]]:
    [[0,0,0,0],[beforeEye,0,0,0],[openBy,0,.066,-.014,-18],[last,0,.066,-.014,-18]]);
   witness=socket;if(kind==='shell-eye')witness=pupil;
  }
  if(hasTip){
   witness=make('claw',actor.name+'的爪尖',claw,[.09,.155,.13],[0,.10,.092],'#e1c49b');
   animate(witness,[[0,0,-.055,.018,-12],[hold,0,0,0],[prep,0,0,0],[last,0,0,0]]);
  }
  aim=world(0,kind==='shell-eye'?.19:.165,.035);
 }
 // 镜头沿原来的观察侧拍摄；在微距下保留动作前后的取景余量，画面中心同时容纳发力物与接触面。
 const dir=new Vector3(sin,kind==='foot-slot'?.78:.24,cos).normalize(),focus=new Vector3(...aim);
 const dist=(kind==='foot-slot'?.92:kind==='shell-eye'?.70:.76)*h;
 // 保留导演在局部上安排的推拉和横移方向。原机位可能围绕整个人物，移幅缩到局部尺度。
 const old=s.cameras.map(c=>new Vector3(...c.eye)),oldAim=s.cameras.map(c=>new Vector3(...c.aim));
 const right=new Vector3(cos,0,-sin),slide=s.move==='固定'?0:clamp(old[1].clone().sub(old[0]).dot(right),-.16*h,.16*h);
 const ratio=s.move==='固定'?1:clamp(old[1].distanceTo(oldAim[1])/Math.max(.001,old[0].distanceTo(oldAim[0])),.86,1.16);
 const camera=s.cameras.map((c,i)=>{
  const delta=(i-.5)*slide,center=focus.clone().addScaledVector(right,delta*.44);
  const eye=focus.clone().addScaledVector(right,delta).addScaledVector(dir,dist*(i?ratio:1));
  return {eye:eye.toArray(),aim:center.toArray(),fov:36,roll:c.roll||0};
 });
 return {props,keys,camera,detail:{kind,actor:actor.id,witness:witness.id,...(pupil?{pupil:pupil.id}:{}),surfaces:surfaces.map(b=>b.id),keyFrames,keyTimes:keyFrames.map(frame=>frame/last)}};
}

function slotEdgeVisible(stage,node,block,sign){
 const visible=hit=>{for(let n=hit.object;n;n=n.parent)if(!n.visible)return false;return true;};
 const obstacles=[...stage.set.children.filter(n=>n!==node),...Object.values(stage.cast).filter(r=>r.p.visible).map(r=>r.p)];
 // 即使板心在取景框外，接触位置两侧的板边仍应露出。以网格上的真实交点判断前方是否被挡。
 return [-.16,0,.16].some(x=>{
  const q=node.localToWorld(new Vector3(x*block.w,block.h,sign*block.d*.47)).project(stage.cam);
  if(Math.abs(q.x)>.94||Math.abs(q.y)>.94||Math.abs(q.z)>1)return false;
  const ray=new Raycaster();ray.setFromCamera(new Vector2(q.x,q.y),stage.cam);
  ray.near=stage.cam.near/Math.max(.001,ray.ray.direction.dot(stage.cam.getWorldDirection(new Vector3())));
  const hit=ray.intersectObject(node,true).find(visible);if(!hit)return false;
  ray.far=hit.distance-.001;
  return !ray.intersectObjects(obstacles,true).some(visible);
 });
}

export async function applyFreshInsert(p,s,stage){
 const plan=insertIntent(p,s);if(!plan||s.frames<8)return null;
 const actor=plan.actor,sample=clamp((s.directorCard.screen.revealAt||0)*(p.fps||24)/(s.frames-1),0,1);
 stage.at(p,s,sample,false);
 const rig=stage.cast[actor.id];if(!rig?.p.visible)return null;
 const h=clamp(rig.p.scale.y,.35,3),root=rig.p.getWorldPosition(new Vector3());
 const direction=stage.cam.position.clone().sub(new Vector3(...s.cameras[0].aim));
 const baseAngle=Math.atan2(direction.x,direction.z),scene=p.sets.find(set=>set.id===s.scene);
 const target=plan.kind==='foot-slot'?scene?.blocks?.filter(b=>slot.test(b.name)&&!b.motionActor).sort((a,b)=>
  Math.hypot(a.x-root.x,a.z-root.z)-Math.hypot(b.x-root.x,b.z-root.z))[0]:null;
 const anchors=[];
 // 本镜若已有对应接缝，优先在该实物的上表面搭局部；远处同名布景不能把演员的脚瞬移过去。
 if(target&&Math.hypot(target.x-root.x,target.z-root.z)<h*1.8)anchors.push(new Vector3(target.x,target.y+target.h*target.scale+.002,target.z));
 for(const reach of (plan.kind==='foot-slot'?[.27,.50]:[.56,.80,.36]))for(const turn of [0,.52,-.52]){
  const a=baseAngle+turn;
  anchors.push(root.clone().add(new Vector3(Math.sin(a)*h*reach,plan.kind==='foot-slot'?.012:h*.41,Math.cos(a)*h*reach)));
 }
 for(const origin of anchors){
  const kit=rehearsal(p,s,plan,origin,baseAngle,h);
  const candidate={...s,closeupProps:kit.props,fixtureKeys:{...s.fixtureKeys,...kit.keys},fixtureFocus:kit.detail.witness,
   cameras:kit.camera,lens:'细节',cameraPath:'直线',detailInsert:kit.detail};
  for(const key of ['trackingId','lookLock','trackFixture','cameraLook','cameraFollow','viewRig','cameraBend','cameraParts'])delete candidate[key];
  // 直接用正式渲染器核对多个节拍的真实表面，未通过的备选位置不写入镜头。
  const trial={...p,shots:p.shots.map(row=>row===s?candidate:row)};
  stage.prepare(trial,candidate);await stage.ready;
  const checks=[0,...kit.detail.keyFrames,s.frames-1].every(frame=>{
   stage.at(trial,candidate,frame/(s.frames-1),false);
   const witness=kit.props.find(b=>b.id===kit.detail.witness);
   const v=fixtureReading(stage,witness);
   // 露眼前可被眼睑挡住；揭示以后必须真实可见。
   if(!v.inFrame||(!(plan.kind==='shell-eye'&&frame<kit.detail.keyFrames[2])&&v.clear<.62))return false;
   if(kit.detail.pupil&&frame>=kit.detail.keyFrames[2]){
    const nearEye=fixtureReading(stage,kit.props.find(b=>b.id===kit.detail.pupil));
    if(!nearEye.inFrame||nearEye.clear<.62)return false;
   }
   return kit.detail.surfaces.every(id=>{
    const node=stage.set.children.find(n=>n.userData.fixture===id),spec=kit.props.find(b=>b.id===id);
    if(plan.kind==='foot-slot')return slotEdgeVisible(stage,node,spec,id.endsWith('bank1')?-1:1);
    const panel=fixtureReading(stage,spec);return panel.inFrame&&panel.clear>=(plan.kind==='shell-eye'?1/3:.34);
   });
  });
  if(checks){
   for(const key of ['trackingId','lookLock','trackFixture','cameraLook','cameraFollow','viewRig','cameraBend','cameraParts'])delete s[key];
   Object.assign(s,candidate);return kit.detail;
  }
 }
 stage.prepare(p,s);await stage.ready;return null;
}

const otherAction=/(?:攥|握|抓住|拽|拉住|扯住|抱住|撑住|扶住|托住|翻身|站稳|站起|稳住|制停|刹住|止住|完全展开|停在|悬停)/;
function contactClause(text){
 return String(text||'').split(/[。！？；\n]/).find(c=>foot.test(c)&&slot.test(c)&&madeContact(c));
}
function sharedConsequence(evidence,clause,behavior){
 const after=evidence.slice(evidence.indexOf(clause)+clause.length);
 // 如导演卡只写“抓住同伴”，再读本拍原文。只匹配具体的后果动作，不能从整段引用中借用隔镜的脚。
 const actions=[/(?:攥|握|抓紧|抓牢|抓住)/,/(?:拽|拉住|拉回|扯住)/,/(?:托住|扶住|支住)/,/(?:止住|稳住|停在|制停|站稳)/];
 return actions.some(re=>re.test(after)&&re.test(behavior));
}
const panCue=/(?:上摇|摇起|摇到|摇向|向上摇|沿.{0,8}摇|随.{0,8}抬起机位|抬镜|仰摇|拉出|后拉|拉远)/;
const contactCue=/(?:脚|爪|趾|足).{0,7}(?:扣|勾|卡|钩|插|嵌|抓)|(?:扣|勾|卡|钩|嵌|插).{0,4}(?:缝|槽)/;
function cueSeconds(card,cue){
 // 导演若写了“0.9秒脚爪扣缝”，保留这个真实落点；“随后2秒两人停下”属于另一个动作。
 for(const clause of String(card.previs?.checks?.rhythm||'').split(/[，。；、！？,;]/)){
  if(!cue.test(clause))continue;
  const m=clause.match(/(?:^|[^\d.])([0-9]+(?:\.[0-9]+)?)\s*秒/);
  if(m&&Number(m[1])>0)return Number(m[1]);
 }
 return null;
}
function gripPair(p,s,c,owner,stage,end,blendEnd){
 const text=[c.blocking,c.previs?.checks?.blocking].filter(Boolean).join('。');
 const clauses=text.split(/[，。；、！？,;]/);
 const cast=p.roles.filter(r=>r.id!==owner.id&&s.actions.some(a=>a.actor===r.id&&!a.continuityExtra));
 const partners=cast.filter(r=>clauses.some(v=>['拉住','拽住','攥住','抓住','拉回','拽回'].some(action=>v.includes(action+r.name))));
 if(partners.length!==1||partners[0].model||owner.model)return;
 const objects=clauses.flatMap(v=>[...v.matchAll(/(?:攥住|握住|抓紧|抓牢|抓住)([^，。；、！？,;]{1,15})/g)].map(m=>m[1].split(/并|再|和|另一|之后|随后/)[0]));
 const scene=p.sets.find(v=>v.id===s.scene);if(!scene)return;
 // 场内物体名有时还附带用途；以动作中的具体名词和场内唯一的物件匹配，例如“缆桩”。
 const anchors=scene.blocks.filter(item=>objects.some(name=>name.length>=2&&item.name.includes(name))&&!item.motionActor);
 if(anchors.length!==1)return;
 stage.at(p,s,Math.max(blendEnd,.8),false);
 const rig=stage.cast[owner.id],node=stage.set.children.find(n=>n.userData.fixture===anchors[0].id);
 if(!rig||!node)return;
 const side=rig.p.worldToLocal(node.getWorldPosition(new Vector3())).x>=0?1:-1;
 const lands=cueSeconds(c,/(?:双手|两手|攥桩|抓桩|手.{0,4}落位)/),at=lands!==null?lands*(p.fps||24)/(s.frames-1):end+(blendEnd-end)*.55;
 const hitAt=clamp(at,end+.035,1);
 stage.at(p,s,hitAt,false);
 const shoulder=rig.body.localToWorld(new Vector3(side*.16,.65,.015)),q=node.worldToLocal(shoulder.clone()),b=anchors[0];
 const eye=node.worldToLocal(stage.cam.position.clone()),halfX=b.w/2,halfZ=b.d/2,y=clamp(q.y,.015,b.h*.95);
 const points=[[halfX,y,clamp(q.z,-halfZ,halfZ)],[-halfX,y,clamp(q.z,-halfZ,halfZ)],[clamp(q.x,-halfX,halfX),y,halfZ],[clamp(q.x,-halfX,halfX),y,-halfZ]];
 // 攥住柱体后不能随身体摆动漂移；优先选兼顾臂展、且露在机位这一侧的柱面抓点。
 const viewCost=(v,i)=>q.distanceTo(new Vector3(...v))+
   ([eye.x-halfX,-eye.x-halfX,eye.z-halfZ,-eye.z-halfZ][i]<0?owner.height*.4:0);
 const anchorPoint=points.map((point,i)=>({point,cost:viewCost(point,i)})).sort((a,b)=>a.cost-b.cost)[0].point;
 return {anchor:b.id,anchorPoint,partner:partners[0].id,side,at:hitAt};
}
function fitGripView(stage,p,s){
 const lead=s.detailInsert,pair=lead.gripPair;
 if(!pair||!(pair.at>lead.leadEnd&&pair.at<lead.blendEnd))return;
 stage.at(p,s,pair.at,false);
 const rig=stage.cast[lead.actor],limbs=rig?.contactLimbs;
 if(!limbs?.anchor?.[2]?.visible)return;
 const targets=[limbs.anchor[2],limbs.partner[2]].map(n=>n.getWorldPosition(new Vector3()));
 const center=targets[0].clone().lerp(targets[1],.5),h=rig.p.scale.y;
 const sight=new Vector3(...s.cameras[1].eye).sub(new Vector3(...s.cameras[1].aim)),angle=Math.atan2(sight.x,sight.z);
 const span=targets[0].distanceTo(targets[1]),radius=Math.max(.72*h,span*1.65);
 const surfaces=[...stage.set.children,...Object.values(stage.cast).map(n=>n.p)];
 let best;
 for(const yaw of [0,-.24,.24,-.51,.51,-.83,.83])for(const pitch of [.38,.72,1.08]){
  const direction=new Vector3(Math.sin(angle+yaw),pitch,Math.cos(angle+yaw)).normalize(),eye=center.clone().addScaledVector(direction,radius);
  let clear=0;
  for(const target of targets){
   const path=target.clone().sub(eye),distance=path.length();
   const ray=new Raycaster(eye,path.normalize(),stage.cam.near,Math.max(0,distance-h*.055));
   const blocked=ray.intersectObjects(surfaces,true).some(hit=>{
    for(let n=hit.object;n;n=n.parent)if(!n.visible)return false;return true;
   });
   if(!blocked)clear++;
  }
  const score=clear*10-Math.abs(yaw)-Math.abs(pitch-.38)*.18;
  if(!best||score>best.score)best={score,clear,eye:eye.toArray()};
 }
 if(best)lead.gripView={eye:best.eye,aim:center.toArray(),fov:44,roll:s.cameras[1].roll||0,clear:best.clear};
}
function sameBeat(a,b){
 const x=a.directorCard,y=b.directorCard;
 return a.scene===b.scene&&x?.beat&&y?.beat&&[x.beat,...x.alsoCovers||[]].some(n=>[y.beat,...y.alsoCovers||[]].includes(n));
}
export async function stageCompoundContacts(p,stage,report){
 for(const s of p.shots){
  const c=s.directorCard,screen=c?.screen;
  if(!screen||!s.directorCamera||!['MS','WS','EWS','TWO_SHOT','OTS'].includes(c.framing)||
   s.closeupProps?.length||s.detailInsert||s.takeWindows||s.viewRig?.eyes||Object.values(s.repairLocks||{}).some(Boolean))continue;
  const behavior=[screen.subject,screen.change,c.blocking].filter(Boolean).join('。');
  // 只给同时交代局部成因与全身后果的动作覆盖。后来只说笑、或只是回忆同一段原文的镜头不能借到前面的特写。
  const miss=/(?:踩空|蹬空|够不着|没踩住|没抓牢|滑脱|扑空)/;
  if(!otherAction.test(behavior)||foot.test(behavior)&&(miss.test(behavior)||catchIn.test(behavior)&&!madeContact(behavior)))continue;
  const spoken=contactClause(behavior);
  const sources=[screen.evidence,c.source,p.planDraft?.outline?.beats?.[c.beat-1]?.source].filter(v=>typeof v==='string');
  const evidence=sources.find(v=>{const cc=contactClause(v);return cc&&sharedConsequence(v,cc,behavior);})||sources.find(v=>contactClause(v))||'';
  const clause=spoken||contactClause(evidence);
  if(!clause||!spoken&&!/(?:脚|爪|扣缝|抓地|支点|发力|制停)/.test(behavior)&&!sharedConsequence(evidence,clause,behavior))continue;
  const owner=p.roles.find(r=>r.name===c.owner||r.name===screen.actor)||p.roles.find(r=>r.id===s.focus);
  if(!owner||owner.model||!s.actions.some(a=>a.actor===owner.id&&!a.continuityExtra))continue;
  // 同一拍可能有多个角色；只有同一个人的实物接点已经拍到，才省略这个局部交代。
  if(p.shots.some(other=>other!==s&&sameBeat(s,other)&&
   (other.detailInsert?.kind==='foot-slot'&&other.detailInsert.actor===owner.id||
    other.focus===owner.id&&other.closeupProps?.some(b=>foot.test(b.name))&&contactClause(other.directorCard?.screen?.change))))continue;
  const fps=p.fps||24,declared=cueSeconds(c,contactCue),panBegins=cueSeconds(c,panCue);
  const cut=declared===null?Math.min(Math.round(.92*fps),Math.floor(s.frames*.34)):Math.round((panBegins>declared?panBegins:declared+.21)*fps)+1;
  if(cut<Math.ceil(.55*fps)||s.frames-cut<fps)continue;
  // 先让正式渲染器对可见的微距机位试拍，再把它安进原镜首段。后半段沿用原镜和世界时间，不裁对白或抹掉救援。
  const probe={...takeFragment(p,s,0,cut),scale:'特写',lens:'细节',move:'固定',viewSubject:clause,directorCard:{...c,framing:'ECU',screen:{...screen,actor:owner.name,subject:owner.name+'的脚与接缝 '+clause,change:clause,revealAt:declared??(cut-1)*.58/fps}}};
  // 演员仍以长镜头起始的真实帧采样，不能把全镜的运动挤进这十几帧里。
  delete probe.takeWindows;
  const trial={...p,shots:p.shots.map(v=>v===s?probe:v)};
  const detail=await applyFreshInsert(trial,probe,stage);
  if(!detail){report.push({id:s.id,unresolvedDetail:'脚与接缝的接触点被遮挡'});continue;}
  const end=(cut-1)/(s.frames-1);
  const pan=panCue.test([c.blocking,c.previs?.checks?.camera,c.previs?.checks?.rhythm].join('。'));
  const landing=Number(screen.revealAt)*fps/(s.frames-1);
  const blendEnd=pan?clamp(Number.isFinite(landing)&&landing>end?landing:end+.65*fps/(s.frames-1),end,.88):end;
  const next={...s,closeupProps:probe.closeupProps,fixtureKeys:{...s.fixtureKeys},fixtureVisibility:{...s.fixtureVisibility}};
  for(const b of probe.closeupProps){
   // 连续上摇时脚仍扣在缝里。即使摇到半身仍能看到接点，也不能在观众眼前突然删除它。
   next.fixtureVisibility[b.id]=[[0,pan?1:end]];
   if(probe.fixtureKeys[b.id])next.fixtureKeys[b.id]=probe.fixtureKeys[b.id].map(([t,...v])=>[t*end,...v]);
  }
  next.detailInsert={...detail,keyTimes:detail.keyTimes.map(t=>t*end),leadEnd:end,...(blendEnd>end?{blendEnd}:{}),cameras:probe.cameras};
  const pair=gripPair(p,s,c,owner,stage,end,blendEnd);
  if(pair)next.detailInsert.gripPair=pair;
  const full={...p,shots:p.shots.map(v=>v===s?next:v)};
  stage.prepare(full,next);await stage.ready;
  if(pair)fitGripView(stage,full,next);
  const footProp=next.closeupProps.find(b=>b.id===detail.witness);
  const readable=next.detailInsert.keyTimes.every(t=>{
   stage.at(full,next,t,false);
   const v=fixtureReading(stage,footProp);
   return v.inFrame&&v.clear>=.62&&detail.surfaces.every(id=>{
    const node=stage.set.children.find(n=>n.userData.fixture===id),block=next.closeupProps.find(b=>b.id===id);
    return slotEdgeVisible(stage,node,block,id.endsWith('bank1')?-1:1);
   });
  });
  if(!readable){
   report.push({id:s.id,unresolvedDetail:'完整动作中接点仍被遮挡'});
   stage.prepare(p,s);await stage.ready;continue;
  }
  Object.assign(s,next);
  report.push({id:s.id,detailInsert:detail.kind,leadFrames:cut,keyFrames:detail.keyFrames});
 }
}
