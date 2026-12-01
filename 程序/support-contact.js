// 跨镜因果先按排演后的真实线路求接点，再安排揭示机位。动作原地、轨道锁定或作用对象不唯一时不伪造结果。
import {showsSupportPressure,inferredTimeCut} from './director-time.js';
import {Vector3,Euler,Quaternion,PerspectiveCamera,Raycaster} from 'three';
import {perform} from './performance.js';
import {fixtureReading} from './framing-target.js';
import {canFitActorFrame} from './actor-framing.js';
import {reverseTravel} from './cut_axis.js';
import {crossesAxis} from './qa.js';
import {motion} from './motion.js';
import {fixturePose,inheritedFixture} from './fixture-motion.js';
import {cameraInsideScenery} from './wheel-visibility.js';
const radians=Math.PI/180,clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
function cartFor(p,scene,id){
 const role=p.roles.find(r=>r.id===id);
 if(!role||role.model||role.silhouette||!/(?:推车|花车|板车|箱车|矿车|餐车)$/.test(role.name.split(/[（(]/)[0].trim()))return;
 const carts=scene.blocks.filter(b=>b.motionActor===id||b.name===role.name);
 if(carts.length>1||carts[0]?.motionActor)return;
 const a=p.shots.filter(s=>s.scene===scene.id).flatMap(s=>s.actions).find(a=>a.actor===id);
 if(!a)return;
 const [x,z,yaw]=a.start,ground=a.groundLevels?.[0]||0;
 if(carts.length&&carts[0].kind!=='手推车')return;
 const cargoEvidence=[role.name,role.rule,...scene.blocks.filter(block=>block.source?.includes(role.name.split(/[（(]/)[0])).map(block=>block.source)].join(' ');
 const loaded=/满载|装满|花团|整车|遮挡层|车载货物|堆满/.test(cargoEvidence);
 // 已有调度路线但只有圆头人偶的手推车，复用工作台可编辑的带轮车架。
 const key='contact-cart-'+id;
 if(!carts.length&&scene.blocks.some(b=>b.id===key))return;
 const b=carts[0]||{id:key,name:role.name,onlyWithActor:true,kind:'手推车',w:role.height*.78,h:role.height*(loaded?.63:1),d:role.height*1.25,scale:1,color:role.color};
 Object.assign(b,{x,y:ground,z,yaw,motionActor:id,motionOrigin:[x,ground,z,yaw],motionCarrier:true});
 if(!carts.length)scene.blocks.push(b);
 if(loaded&&!scene.blocks.some(c=>c.supportId===b.id||c.id===key+'-cargo')){
  const h=Math.max(.16,role.height-b.h);
  scene.blocks.push({id:key+'-cargo',name:role.name+' · 车上遮挡物',kind:'箱子',onlyWithActor:true,x,y:b.y+b.h,z,yaw,w:b.w*1.03,d:b.d*.95,h,
   scale:1,color:role.color,supportId:b.id,motionActor:id,motionOrigin:[...b.motionOrigin]});
 }
}
function sampler(p,s,scene,id){
 const a=s.actions.find(a=>a.actor===id),block=scene.blocks.find(b=>b.id===id||b.motionCarrier&&b.motionActor===id);
 if(!a&&!block)return null;
 const role=a&&p.roles.find(r=>r.id===a.actor);
 const plan=a&&motion(p,s,a),track=block&&(s.fixtureKeys?.[block.id]||inheritedFixture(p,s,block.id));
 return (t,wheel=false)=>{
  let v,yaw;
  if(a){
   const pose=perform(a,role,s,t,plan);v=new Vector3(...pose.pos.position);v.y+=pose.altitude+(block?.motionActor?fixturePose(track,t)[2]:0);yaw=pose.yaw;
  }else{
   const key=fixturePose(track,t);v=new Vector3(block.x+key[1],block.y+key[2],block.z+key[3]);yaw=block.yaw+key[5];
  }
  if(wheel&&block?.kind==='手推车'){
   const dx=block.w*block.scale*.46,dz=block.d*block.scale*.43;
   v.x+=dx*Math.cos(yaw*radians)+dz*Math.sin(yaw*radians);
   v.z+=dz*Math.cos(yaw*radians)-dx*Math.sin(yaw*radians);
   v.y+=(block.h*.08-.058)*block.scale;
  }
  return v;
 };
}
// 布景的 XYZ 欧拉角与舞台渲染一致。测脚/轮底到旋转后上表面的三维净距，
// 两点只是在平面图里重叠、实际上悬空时不能算通过。
function supportProjection(board,point,key){
 const rotation=new Quaternion().setFromEuler(new Euler(key[4]*radians,(board.yaw+key[5])*radians,key[6]*radians,'XYZ'));
 const local=point.clone().sub(new Vector3(board.x+key[1],board.y+key[2],board.z+key[3])).applyQuaternion(rotation.clone().invert());
 const scale=board.scale||1;
 return new Vector3(clamp(local.x,-board.w*scale/2,board.w*scale/2),board.h*scale,clamp(local.z,-board.d*scale/2,board.d*scale/2))
   .applyQuaternion(rotation).add(new Vector3(board.x+key[1],board.y+key[2],board.z+key[3]));
}
export function supportSurfaceGap(board,point,key){
 return supportProjection(board,point,key).distanceTo(point);
}
function followLowering(scene,s,cart,lift,begin,pressed,last){
 if(cart?.motionActor&&Math.abs(lift)<=.48&&!s.fixtureKeys?.[cart.id]){
  // 第一次接触仍是高位板面，车轮和载货要随它一同下降，不能等轮子穿过板端才算“碰到”。
  const k=(frame,y)=>[frame/last,0,y,0,0,0,0];
  const track=[...(begin?[k(0,0)]:[]),k(begin,lift),k(pressed,0),...(pressed<last?[k(last,0)]:[])];
  for(const b of [cart,...scene.blocks.filter(b=>b.supportId===cart.id&&b.motionActor===cart.motionActor)])
   if(!s.fixtureKeys?.[b.id])(s.fixtureKeys??={})[b.id]=track.map(k=>k.slice());
 }
}
function boardMotion(s,board){
 const terms=s.directorCard?.previs?.motions||[];
 const named=terms.filter(m=>m.distanceM>0&&m.durationSeconds>0&&m.object&&(m.object===board.name||m.object.length>1&&/(?:板|桥|坡|台|梯)/.test(m.object)&&board.name.includes(m.object)));
 return named.length===1?named[0]:null;
}
function installPressure(p,scene,s,row){
 const board=scene.blocks.find(b=>b.id===row.support),last=s.frames-1;
 const load=sampler(p,s,scene,row.load),runner=sampler(p,s,scene,row.traveller);
 if(!board||!load||!runner||last<3)return {status:'unresolved',reason:'缺少支撑面、实体路线或接触帧'};
 if(board.motionActor||board.supportId||board.whitebox||!['平台','其他','箱子'].includes(board.kind))return {status:'unresolved',reason:'支撑物已有独立绑定或不规则表面'};
 if(dist(runner(0),runner(1))<.15)return {status:'unresolved',reason:'经过者没有穿过支撑面的路线'};
 const spec=p.planDraft?.outline?.fixtures?.find(f=>f.name===board.name&&f.scene===scene.name);
 const hasSize=!!spec?.sizeMeters?.length,scale=board.scale||1;
 const timing=boardMotion(s,board);
 const begin=clamp(Math.round(timing?timing.startSeconds*p.fps:last*row.at),0,last-2);
 const press=load(begin/last,true),finish=load(1,true);
 const dropFrames=Math.max(1,Math.min(last-begin-1,Math.round(p.fps*(timing?.durationSeconds||.25))));
 const pressed=begin+dropFrames;
 // 从受力完成之后的真实采样里找经过点。相机何时揭示，与物理动作何时发生是两件事。
 const pressedLoad=load(pressed/last,true);
 const cart=scene.blocks.find(b=>b.kind==='手推车'&&(b.id===row.load||b.motionCarrier&&b.motionActor===row.load));
 const traveller=p.roles.find(r=>r.id===row.traveller),bodyRadius=Math.max(.08,(traveller?.height||1)*.20);
 function clearsLoad(q,t){
  if(!cart)return true;
  const base=load(t),front=load(t,true),angle=Math.atan2(front.x-base.x,front.z-base.z)-Math.atan2(cart.w*.46,cart.d*.43);
  const x=q.x-base.x,z=q.z-base.z,side=Math.abs(x*Math.cos(angle)-z*Math.sin(angle)),along=Math.abs(z*Math.cos(angle)+x*Math.sin(angle));
  return Math.hypot(Math.max(0,side-cart.w*cart.scale/2),Math.max(0,along-cart.d*cart.scale/2))>=bodyRadius;
 }
 let cross=null,best=Infinity,yaw=0,pitch=0;
 // 两个高度不同的真实接点可由斜面相连。以车轮从按定到停稳的两点和经过者脚底
 // 定义可通行平面，同时限制坡度；不能只做平面图对齐，凭空让滚动物悬在板上。
 const lx=finish.x-pressedLoad.x,lz=finish.z-pressedLoad.z,ly=finish.y-pressedLoad.y;
 for(let f=pressed+1;f<=last;f++){
  const q=runner(f/last),x=q.x-pressedLoad.x,z=q.z-pressedLoad.z,y=q.y-pressedLoad.y;
  if(!clearsLoad(q,f/last))continue;
  const det=lx*z-lz*x,l2=lx*lx+lz*lz,q2=x*x+z*z;
  let gx=0,gz=0;
  if(Math.abs(det)>.015){gx=(ly*z-lz*y)/det;gz=(lx*y-ly*x)/det;}
  else if(q2>.002){gx=y*x/q2;gz=y*z/q2;}
  else if(l2>.002){gx=ly*lx/l2;gz=ly*lz/l2;}
  if(Math.abs(gx*lx+gz*lz-ly)>.045||Math.abs(gx*x+gz*z-y)>.045||Math.hypot(gx,gz)>Math.tan(32*radians))continue;
  const readTime=s.directorCard?.screen?.revealAt;
  const score=dist(q,pressedLoad)+dist(q,finish)+(timing&&showsSupportPressure(s)&&Number.isFinite(readTime)?.5*Math.abs(f/p.fps-readTime):0);
  if(score>=best)continue;
  best=score;cross=f;
  yaw=Math.hypot(gx,gz)>.015?Math.atan2(gx,gz):Math.atan2(x,z);
  pitch=-Math.atan(Math.hypot(gx,gz));
 }
 if(cross===null)return {status:'unresolved',reason:'两条路线之间没有可由合理坡度接通的受力点'};
 const pass=runner(cross/last),c=Math.cos(yaw),sn=Math.sin(yaw);
 const points=[press,finish,pass].map(v=>[v.x*c-v.z*sn,v.z*c+v.x*sn]);
 const span=i=>[Math.min(...points.map(q=>q[i])),Math.max(...points.map(q=>q[i]))];
 const [x0,x1]=span(0),[z0,z1]=span(1),w=x1-x0+.36,d=z1-z0+.55;
 // 已定尺寸的桥板不能偷偷延长；尺度未给时也避免造出跨越几十米的巨板。
 if(hasSize&&(w>board.w*scale+.02||d>board.d*scale+.02)||!hasSize&&Math.max(w,d)>6)
  return {status:'unresolved',reason:'施力轨迹与通行轨迹超出支撑面可承接的跨度',spanM:Math.max(w,d)};
 const cx=(x0+x1)/2,cz=(z0+z1)/2;
 // 只有几何真正成立才写回共享场景，未找到解的时候保留原白模与关键帧。
 const draft={...board};
 if(!hasSize){draft.w=Math.max(.5,w)/scale;draft.d=Math.max(1.35,d)/scale;draft.h=Math.min(board.h,.085/scale);}
 draft.x=c*cx+sn*cz;draft.z=c*cz-sn*cx;draft.yaw=yaw/radians;
 const drop=timing&&timing.distanceM<=.45?timing.distanceM:Math.min(.12,draft.d*scale*.065),ang=new Euler().setFromQuaternion(new Quaternion().setFromEuler(new Euler(pitch,yaw,0,'YXZ')),'XYZ');
 // 经过者和施力物分别取样各自接触时刻，两点都要落在支撑面的可用范围。
 const requiredBase=v=>v.y+drop-draft.h*scale/Math.cos(pitch)+Math.tan(pitch)*((v.x-draft.x)*sn+(v.z-draft.z)*c);
 draft.y=(requiredBase(pressedLoad)+requiredBase(pass))/2;
 const zero=t=>[t,0,0,0,ang.x/radians,ang.y/radians-draft.yaw,ang.z/radians],held=[pressed/last,0,-drop,0,ang.x/radians,ang.y/radians-draft.yaw,ang.z/radians];
 const pressGap=supportSurfaceGap(draft,pressedLoad,held),crossGap=supportSurfaceGap(draft,pass,held);
 if(Math.max(pressGap,crossGap)>.055)return {status:'unresolved',reason:'受力时轮脚未贴住实际支撑面',pressureGapM:pressGap,crossingGapM:crossGap};
 const lift=draft.y-requiredBase(press)+drop;
 followLowering(scene,s,cart,lift,begin,pressed,last);
 Object.assign(board,draft);
 (s.fixtureKeys??={})[board.id]=[zero(0),...(begin?[zero(begin/last)]:[]),held,[1,...held.slice(1)]];
 s.fixtureCarry=[...new Set([...(s.fixtureCarry||[]),board.id])];
 return {status:'staged',touchFrame:begin,pressureFrame:pressed,crossFrame:cross,pressureGapM:pressGap,crossingGapM:crossGap,loweringM:drop};
}
function useExistingSupport(p,scene,s,row,anchor){
 const board=scene.blocks.find(b=>b.id===row.support),stored=anchor.s.fixtureKeys[board.id],base=stored[0],held=stored.at(-1);
 const timing=boardMotion(s,board),last=s.frames-1,begin=clamp(Math.round(timing?timing.startSeconds*p.fps:last*row.at),0,last-2);
 const end=clamp(begin+(timing?Math.round(timing.durationSeconds*p.fps):anchor.result.pressureFrame-anchor.result.touchFrame),begin+1,last-1);
 const load=sampler(p,s,scene,row.load),runner=sampler(p,s,scene,row.traveller);
 if(!load||!runner)return {status:'unresolved',reason:'回看与画外动作缺少同一实体'};
 let distance=Infinity,cross=0;
 for(let f=end+1;f<=last;f++){const gap=supportSurfaceGap(board,runner(f/last),held);if(gap<distance){cross=f;distance=gap;}}
 const pressureGapM=supportSurfaceGap(board,load(end/last,true),held);
 const a=s.actions.find(a=>a.actor===row.traveller),role=p.roles.find(r=>r.id===row.traveller);
 if(pressureGapM<=.055&&distance>.005&&distance<=Math.min(.28,(role?.height||1)*.28)&&a&&!a.takeKeys&&!a.teleport&&!a.jumpHeight&&!a.rideOn&&!a.supportOffset&&cross>1&&cross<last-1){
  // 同一事件的两次排演必须踏过同一块板。接触点的小误差在遮挡期内平顺靠上、离开，两个剪点和原动作轨不动。
  const t=cross/last,point=runner(t),offset=supportProjection(board,point,held).sub(point);
  a.supportOffset={at:t,in:Math.max(0,(cross-Math.round(p.fps*.35))/last),out:Math.min(1,(cross+Math.round(p.fps*.35))/last),delta:offset.toArray(),support:board.id};
  distance=supportSurfaceGap(board,runner(t),held);
  if(distance>.055)delete a.supportOffset;
 }
 if(pressureGapM>.055||distance>.055)return {status:'unresolved',reason:'画外轨迹未经过回看镜中同一块真实板面',pressureGapM,crossingGapM:distance};
 const car=scene.blocks.find(b=>b.motionCarrier&&b.motionActor===row.load),foot=load(begin/last,true);
 followLowering(scene,s,car,supportProjection(board,foot,base).y-foot.y,begin,end,last);
 (s.fixtureKeys??={})[board.id]=[[0,...base.slice(1)],...(begin?[[begin/last,...base.slice(1)]]:[]),[end/last,...held.slice(1)],[1,...held.slice(1)]];
 s.fixtureCarry=[...new Set([...(s.fixtureCarry||[]),board.id])];
 return {status:'staged',touchFrame:begin,pressureFrame:end,crossFrame:cross,pressureGapM,crossingGapM:distance,loweringM:anchor.result.loweringM};
}
export function stageSupportContacts(p){
 for(const scene of p.sets){
  const shots=p.shots.filter(s=>s.scene===scene.id);
  if(shots.some(s=>s.repairLocks?.acting||s.repairLocks?.camera))continue;
  const rows=shots.flatMap(s=>(s.supportContacts||[]).map(row=>({s,row})));
  for(const {s,row} of rows){
   const board=scene.blocks.find(b=>b.id===row.support);
   if(!board)continue;
   const press=(board.source||'').split(/压低|压下|压住|压着|踩下/,1)[0].split('。').at(-1);
   const loads=p.roles.filter(r=>s.actions.some(a=>a.actor===r.id)&&/(推车|花车|板车|箱车|矿车|餐车)$/.test(r.name.split(/[（(]/)[0].trim())&&press.includes(r.name.split(/[（(]/)[0].trim().slice(-2)));
   if(loads.length===1&&p.roles.find(r=>r.id===row.load)?.profile==='人')row.load=loads[0].id;
   if(inferredTimeCut(s.directorCard)&&showsSupportPressure(s)&&s.directorCard?.previs?.motions?.some(m=>m.distanceM>0&&/(?:板|桥|坡|台|梯)/.test(m.object)&&board.name.includes(m.object)))row.phase='受压通行';
  }
  for(const id of new Set(rows.map(({row})=>row.load)))cartFor(p,scene,id);
  const active=new Map(),anchors=new Map(),precomputed=new Map();
  const protectedBoards=new Set(shots.flatMap(s=>Object.keys(s.fixtureKeys||{})));
  // 同一件事可以先被遮住，再闪回复现。优先从可见那次求唯一板面，再复核画外路线；不能在两个镜头各挪一块“同名板”。
  for(const {s,row} of rows){
   if(row.phase!=='受压通行'||!inferredTimeCut(s.directorCard)||!showsSupportPressure(s)||protectedBoards.has(row.support)||anchors.has(row.support))continue;
   const result=installPressure(p,scene,s,row);
   precomputed.set(row,result);
   if(result.status==='staged')anchors.set(row.support,{s,result});
  }
  for(const {s,row} of rows){
   const key=[row.support,row.load,row.traveller].join('|');
   const existing=s.supportContactChecks?.find(v=>v.support===row.support&&v.load===row.load&&v.traveller===row.traveller&&v.phase===row.phase);
   if(existing){
    if(existing.status==='staged'&&existing.phase==='受压通行'){
     const {status,touchFrame,pressureFrame,crossFrame,pressureGapM,crossingGapM,loweringM}=existing;
     active.set(key,{id:s.id,result:{status,touchFrame,pressureFrame,crossFrame,pressureGapM,crossingGapM,loweringM}});
    }
    continue;
   }
   let result;
   if(row.phase==='受压通行'){
    const anchor=anchors.get(row.support);
    if(protectedBoards.has(row.support))result={status:'unresolved',reason:'保留现有布景关键帧'};
    else result=precomputed.get(row)||(anchor?useExistingSupport(p,scene,s,row,anchor):installPressure(p,scene,s,row));
    if(result.status==='staged'){
     active.set(key,{id:s.id,result});anchors.set(row.support,anchor||{s,result});
     let index=shots.indexOf(s);
     while(index>0&&p.shots.indexOf(shots[index])-p.shots.indexOf(shots[index-1])===1&&!shots[index].jumpCut&&!shots[index].continuityBreak)index--;
     const first=shots[index];
     if(first!==s&&!first.fixtureKeys?.[row.support]){
      (first.fixtureKeys??={})[row.support]=[[...s.fixtureKeys[row.support][0]]];
      first.fixtureCarry=[...new Set([...(first.fixtureCarry||[]),row.support])];
     }
    }
   }else{
    const prior=active.get(key);
    result=prior?{...prior.result,pressureShot:prior.id}:{status:'unresolved',reason:'未找到前镜已经发生的受力动作'};
   }
   (s.supportContactChecks??=[]).push({...row,...result});
  }
 }
}

function worldPair(stage,id,scene){
 const block=scene.blocks.find(b=>b.id===id);
 if(!block&&stage.cast[id]?.p.visible)return [stage.subjectPoint(id,.05),stage.subjectPoint(id,.90)];
 const node=block&&stage.set.children.find(n=>n.userData.fixture===id);
 return node?.visible?[node.localToWorld(new Vector3(0,.05*block.h,0)),node.localToWorld(new Vector3(0,.9*block.h,0))]:null;
}
function frameScore(cam,states){
 let value=Infinity;
 for(const {pair,board,edge,contact} of states){
  const groups=pair.map(ends=>ends.map(v=>v.clone().project(cam))),center=board.clone().project(cam);
  if([center,...groups.flat()].some(v=>Math.abs(v.x)>.90||Math.abs(v.y)>.9||v.z< -1||v.z>1))return -1;
  const heights=groups.map(([a,b])=>.5*Math.hypot(a.x-b.x,a.y-b.y));
  const separation=groups[0][0].distanceTo(groups[1][0]);
  if(!contact&&separation<(edge?.065:.20)||Math.max(...heights)>(contact?1:.72))return -1;
  if(!edge)value=Math.min(value,...heights);
 }
 return value;
}
export function fitContactReveal(p,s,stage){
 const row=s.supportContactChecks?.find(r=>r.status==='staged'&&(r.phase==='揭示落点'||r.phase==='受压通行'&&showsSupportPressure(s)));
 const replay=row?.phase==='受压通行';
 if(!row||!s.directorCamera)return false;
 const canReframe=s.move==='固定'&&!s.trackingId&&(!s.fixtureFocus||s.fixtureFocus===row.support)&&canFitActorFrame(s);
 row.readable=false;
 const scene=p.sets.find(set=>set.id===s.scene),support=scene.blocks.find(b=>b.id===row.support),screen=s.directorCard?.screen;
 const last=s.frames-1,first=screen?.revealAt??0,read=screen?.readFor||s.frames/p.fps;
 // 最后一帧也要能接：物理时长可能比导演预计更长，只测原读点会让后半镜人物滚出画框。
 const readTimes=[.08,.5,.92].map(q=>clamp((first+read*q)*p.fps/last,0,1));
 const actionTimes=replay?[row.touchFrame??row.pressureFrame,row.pressureFrame,row.crossFrame].map(f=>f/last):[];
 const times=[...new Set([0,...readTimes,...actionTimes,1])].sort((a,b)=>a-b);
 const states=[];let previousScore=Infinity;
 for(const t of times){
  stage.at(p,s,t,false);
  const pair=[row.load,row.traveller].map(id=>worldPair(stage,id,scene));
  const node=stage.set.children.find(n=>n.userData.fixture===support.id);
  if(!pair.every(Boolean)||!node)return false;
  const sample={pair,board:node.localToWorld(new Vector3(0,support.h,0)),edge:!readTimes.includes(t),contact:replay};
  states.push(sample);previousScore=Math.min(previousScore,frameScore(stage.cam,[sample]));
 }
 const wheelRoot=stage.set.children.find(n=>n.userData.fixture===row.load||n.userData.motionActor===row.load&&n.userData.motionCarrier);
 let wheel;wheelRoot?.traverse(n=>{if(n.userData.supportWheel)wheel=n;});
 function exposedWheel(){
  if(!wheel)return !/车轮|轮胎|轮底/.test(screen?.subject||'');
  // 不排除推车者、车架及货物。轮心在取景框内，前面仍可能是一整层白花。
  const point=wheel.getWorldPosition(new Vector3()),v=point.clone().project(stage.cam);
  if(Math.abs(v.x)>.92||Math.abs(v.y)>.9||Math.abs(v.z)>1)return false;
  const toward=point.clone().sub(stage.cam.position),ray=new Raycaster(stage.cam.position,toward.clone().normalize(),stage.cam.near,toward.length()+.005);
  const visible=h=>{for(let n=h.object;n;n=n.parent)if(!n.visible)return false;return true;};
  const surfaces=[...stage.set.children,...Object.values(stage.cast).filter(r=>r.p.visible).map(r=>r.p)];
  return ray.intersectObjects(surfaces,true).find(visible)?.object===wheel;
 }
 function actual(){
  for(const t of times){
   stage.at(p,s,t,false);
   const surface=fixtureReading(stage,support);
   if(cameraInsideScenery(stage)||!surface.inFrame||surface.clear<.22)return false;
   if(replay&&actionTimes.slice(0,2).includes(t)&&!exposedWheel())return false;
   for(const id of [row.load,row.traveller]){
    // 接触镜按动作先后验画面：触板时车轮必须露出，球绕到板面前方后才必须可见。
    if(replay&&(id===row.load&&wheel||id===row.traveller&&t<row.crossFrame/last))continue;
    if(stage.cast[id]?.p.visible&&stage.occluded(id))return false;
    const b=scene.blocks.find(b=>b.id===id);
    if(b&&fixtureReading(stage,b).clear<.36)return false;
   }
  }
  return true;
 }
 function passed(score){
  row.readable=true;row.minimumScreenHeight=score;
  row.verifiedFrames=[...new Set(times.map(t=>Math.round(t*last)))];
  if(replay&&wheel)row.wheelVerifiedFrames=[row.touchFrame??row.pressureFrame,row.pressureFrame];
  return true;
 }
 if(previousScore>=.048&&actual())return passed(previousScore);
 if(!canReframe)return false;
 const mid=states[Math.floor(states.length/2)],load=mid.pair[0][0].clone().lerp(mid.pair[0][1],.5),trav=mid.pair[1][0].clone().lerp(mid.pair[1][1],.5);
 const axis=trav.clone().sub(load);axis.y=0;
 if(axis.length()<.12&&replay){axis.copy(states.at(-1).pair[1][0]).sub(states[0].pair[1][0]);axis.y=0;}
 const length=Math.max(axis.length(),replay?support.d*support.scale:0);if(axis.length()<.1)return false;
 axis.normalize();const side=new Vector3(-axis.z,0,axis.x),original=s.cameras;
 const oldSide=Math.sign(new Vector3().fromArray(original[0].eye).sub(load).dot(side))||1;
 const probe=new PerspectiveCamera(35,stage.cam.aspect,stage.cam.near,stage.cam.far);const choices=[];
 const j=p.shots.indexOf(s);
 const cutFlags=()=>[j,j+1].flatMap(i=>{const a=p.shots[i-1],b=p.shots[i];return a&&b?[!!crossesAxis(a,b,p),!!reverseTravel(a,b)]:[];});
 const oldFlags=cutFlags();
 // 沿原拍摄侧借纵深压缩两个平面的距离，先用实物测量投影，再对候选做场内遮挡检测。
 for(const sideSign of replay?[oldSide,-oldSide]:[oldSide])for(const end of [-1,1])for(const angle of [3,8,13,19,28,43,65,88,112,144,165])for(const distance of [.42,.62,.85,1.2,1.7,2.8])for(const height of [.04,.10,.20,.36])for(const fraction of [.25,.48,.70,.87,1]){
  const aim=load.clone().lerp(trav,fraction),d=Math.max(2.5,length*distance);
  const eye=(end===-1?load:trav).clone().addScaledVector(axis,end*d*Math.cos(angle*radians)).addScaledVector(side,sideSign*d*Math.sin(angle*radians));eye.y+=.9+height*d;
  probe.position.copy(eye);probe.lookAt(aim);probe.updateMatrixWorld(true);
  for(const fov of [10,11,14,17,21,26,35,48,62]){
   probe.fov=fov;probe.updateProjectionMatrix();const score=frameScore(probe,states);
   if(score>=.046)choices.push({score,eye:eye.toArray(),aim:aim.toArray(),fov,view:[sideSign,end,angle,height].join('/')});
  }
 }
 choices.sort((a,b)=>b.score-a.score);
 // 同一方向加五档焦距常会遇到同一遮挡物。先试各观察侧最佳值，再补细微角度。
 const views=new Map();
 for(const c of choices)if(!views.has(c.view))views.set(c.view,c);
 try{
  for(const choice of [...views.values(),...choices.slice(0,240)]){
   s.cameras=original.map(c=>({...c,eye:choice.eye.slice(),aim:choice.aim.slice(),fov:choice.fov}));
   if(cutFlags().some((b,i)=>b&&!oldFlags[i])||!actual())continue;
   return passed(choice.score);
  }
 }catch(e){s.cameras=original;throw e;}
 s.cameras=original;row.readable=false;return false;
}
