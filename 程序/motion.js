import {span} from './audio-timeline.js';
// 所有运动均在场景米制坐标中计算，播放与导出共享同一条轨迹。
import {takeMotion} from './keytrack.js';
import {physics,minimumFrames} from './performance.js';
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const fps=24;
function point(a,role,u){
 const [x,z]=a.start,[ex,ez]=a.end;
 const bend=a.via?2*u*(1-u):0;
 const y=role.float?Math.max(.02,role.lift+(a.liftKeys?.[0]||0)*(1-u)+(a.liftKeys?.[1]||0)*u):0;
 return [x+(ex-x)*u+bend*((a.via?.[0]??0)-(x+ex)/2),y,z+(ez-z)*u+bend*((a.via?.[1]??0)-(z+ez)/2)];
}
const delta=(p,q)=>p.map((v,i)=>v-q[i]);
const length=v=>Math.hypot(...v);
const dot=(p,q)=>p.reduce((sum,v,i)=>sum+v*q[i],0);
let paths=new WeakMap();
function track(a,r){
 const signature=[...a.start,...a.end,...(a.via||[]),...(a.liftKeys||[]),r.float,r.lift].join('/');
 const hit=paths.get(a);if(hit?.signature===signature)return hit;
 const divisions=a.via?96:1,dist=[0],points=[point(a,r,0)];
 let curve=0;
 for(let i=1;i<=divisions;i++){
   const pos=point(a,r,i/divisions),v=delta(pos,points[i-1]),ds=length(v);dist.push(dist[i-1]+ds);
   if(i>1&&ds>1e-7){
     const prev=delta(points[i-1],points[i-2]),old=length(prev);
     if(old>1e-7)curve=Math.max(curve,Math.acos(clamp(dot(prev,v)/(old*ds),-1,1))/((old+ds)/2));
   }
   points.push(pos);
 }
 const last=points.length-1;
 const path={signature,dist,total:dist[last],curve,entry:delta(points[1],points[0]),exit:delta(points[last],points[last-1]),divisions};
 paths.set(a,path);return path;
}
function limits(a,r,path){
 const preset=physics(r);
 const running=a.action==='跑'||a.action==='跳越';
 const nominal=a.targetMps??((r.float?r.floatMps:running?r.runMps:r.walkMps)??(r.float?1.8:running?preset.run:preset.walk));
 const fullAccel=Math.min(r.accel??(r.float?2.2:preset.acc),preset.acc*3);
 // 弯道分出一部分加速度给转向，避免控制点很近的急弯仍高速通过。
 return {v:Math.min(clamp(nominal*(a.speed||1),.05,preset.cap),path.curve>.001?Math.sqrt(.6*fullAccel/path.curve):Infinity),acc:fullAccel*(path.curve>.001?.8:1)};
}
function edgeSpeed(p,s,a,r,path,enter){
 if((enter?a.holdIn:a.holdOut)>0)return 0;
 const own=limits(a,r,path),manual=enter?a.enterMoving:a.leaveMoving;
 if(manual===false)return 0;
 const rolling=a.enterMoving&&a.leaveMoving;
 const free=rolling?own.v:Math.min(own.v,Math.sqrt(own.acc*path.total));
 const pinned=enter?a.entryMps:a.exitMps;
 if(Number.isFinite(pinned))return Math.min(pinned,free);
 const natural=manual===true?Math.min(free,path.total*fps/Math.max(1,s.frames)):0;
 const index=p.shots.indexOf(s),other=p.shots[index+(enter?-1:1)];
 if(!other||s.scene!==other.scene)return natural;
 const b=other.actions.find(v=>v.actor===a.actor);
 if(!b||b.teleport||(enter?b.holdOut:b.holdIn)>0||(enter?b.leaveMoving:b.enterMoving)===false)return 0;
 const otherPath=track(b,r),otherLimits=limits(b,r,otherPath);
 const x=enter?path.entry:path.exit,y=enter?otherPath.exit:otherPath.entry;
 const endpoints=enter?[a.start,b.end]:[a.end,b.start];
 if(Math.hypot(endpoints[0][0]-endpoints[1][0],endpoints[0][1]-endpoints[1][1])>.12||!length(x)||!length(y)||dot(x,y)/(length(x)*length(y))<.92)return 0;
 // 同一角色跨连续剪点用双方可达到的同一速度；遇到掉头、断位或明确停留才刹车。
 return Math.min(free,otherLimits.v,b.enterMoving&&b.leaveMoving?otherLimits.v:Math.sqrt(otherLimits.acc*otherPath.total),
   path.total*fps/Math.max(1,s.frames),otherPath.total*fps/Math.max(1,other.frames));
}
function travel(d,acc,u,v,cap){
 const peak=Math.min(cap,Math.sqrt(Math.max(0,acc*d+(u*u+v*v)/2)));
 const rampUp=Math.max(0,(peak-u)/acc),rampDown=Math.max(0,(peak-v)/acc);
 const rampDistance=(peak+u)*rampUp/2+(peak+v)*rampDown/2;
 const cruise=Math.max(0,d-rampDistance)/Math.max(peak,1e-8);
 return {peak,rampUp,rampDown,cruise,time:rampUp+cruise+rampDown};
}
export function motion(p,s,a){
 const seat=a.rideOn&&s.actions.find(b=>b.actor===a.rideOn.actor&&!b.rideOn);
 if(seat){
  // 骑手由座位带动。沿用载具的速度、加速段和时长，而非以人的奔跑上限重算。
  const carrier=motion(p,s,seat),r=p.roles.find(v=>v.id===seat.actor);
  function attach(fn,t){const v=fn(t),[dx,dy,dz]=a.rideOn.offset,yaw=(seat.start[2]+(seat.end[2]-seat.start[2])*t)*Math.PI/180;
   return {...v,position:[v.position[0]+r.height*(dx*Math.cos(yaw)+dz*Math.sin(yaw)),v.position[1]+r.height*dy,v.position[2]+r.height*(dz*Math.cos(yaw)-dx*Math.sin(yaw))]};}
  return {...carrier,at:t=>attach(carrier.at,t),frameAt:t=>attach(carrier.frameAt,t),label:'随载具移动'};
 }

 if(a.teleport){
  const role=p.roles.find(r=>r.id===a.actor);
  const limit=Math.max(0,s.frames-1),switchAt=clamp(a.teleport.frame,0,limit);
  // 一次瞬移只有出发点和到达点；两点之间没有行驶速度，不能套用跑步最短时长。
  const at=t=>{
    // 以最近整帧取两态，快门多次取样也不会在切换帧把出发点叠成残影。
    const end=Math.round(t*limit+1e-7)>=switchAt?1:0;
    return {position:point(a,role,end),fraction:end,speed:0};
  };
  const gap=length(delta(point(a,role,1),point(a,role,0)));
  return {at,frameAt:at,distance:0,gap,seconds:limit/fps,time:0,begin:switchAt/fps,minFrames:1,entry:0,exit:0,cap:0,peak:0,acc:0,label:'瞬移'};
 }
 if(a.takeKeys?.length>1)return takeMotion(s,a);
 const role=p.roles.find(r=>r.id===a.actor),path=track(a,role),d=path.total;
 const {v,acc}=limits(a,role,path);
 const u=edgeSpeed(p,s,a,role,path,true),w=edgeSpeed(p,s,a,role,path,false);
 // 连续运动的出镜点正好属于下一镜首帧。上一镜提前一帧采样，避免剪点重复同一位置而突然停顿。
 const seconds=Math.max(0,(s.frames-1+(w>0?1:0))/fps);
 const start=seconds*(a.holdIn||0),available=Math.max(0,seconds*(1-(a.holdIn||0)-(a.holdOut||0)));
 let profile=travel(d,acc,u,w,v);
 const minFrames=(w>0?0:1)+Math.ceil((profile.time/Math.max(.1,1-(a.holdIn||0)-(a.holdOut||0)))*fps-1e-8);
 // 两个剪点都在移动时将多余时间分给巡航；只有停止端允许留白。
 if(u>0&&w>0&&available>profile.time+.0001){
   let lo=Math.max(u,w),hi=profile.peak;
   for(let i=0;i<28;i++){const m=(lo+hi)/2;if(travel(d,acc,u,w,m).time>available)lo=m;else hi=m;}
   profile=travel(d,acc,u,w,hi);
 }
 const begin=start+(w>0&&u===0?Math.max(0,available-profile.time):0);
 const {peak,rampUp,rampDown,cruise,time}=profile;
 function at(t){
   const local=clamp(t*seconds-begin,0,time);
   let dist,speed;
   if(local<rampUp){speed=u+acc*local;dist=(u+speed)*local/2;}
   else if(local<rampUp+cruise){speed=peak;dist=(u+peak)*rampUp/2+peak*(local-rampUp);}
   else{const left=time-local;speed=w+acc*left;dist=d-(w+speed)*left/2;}
   if(t*seconds<begin||t*seconds>begin+time)speed=0;
   dist=clamp(dist,0,d);
   let lo=0,hi=path.divisions;
   while(hi-lo>1){const mid=(lo+hi)>>1;if(path.dist[mid]<dist)lo=mid;else hi=mid;}
   const fraction=(lo+(dist-path.dist[lo])/Math.max(1e-9,path.dist[hi]-path.dist[lo]))/path.divisions;
   return {position:point(a,role,fraction),fraction:d>1e-7?dist/d:0,speed};
 }
 const label=d<.005?'原地':role.float?'悬浮移动':a.action==='跑'&&peak<2?'短距起动':a.action==='跑'?'快速移动':'移动';
 const frameAt=t=>at(w>0?t*(s.frames-1)/s.frames:t);
 return {at,frameAt,distance:d,seconds,peak,time,begin,acc,minFrames,entry:u,exit:w,label,cap:v};
}
export function conform(p,{recordInitial=false}={}){
 const adjusted=new Set();
 // 保存初次排演前的剪点，方便导演核对哪些动作超过了导演单预留的时长。
 const original=recordInitial&&!p.initialTiming&&p.planDraft?p.shots.map(s=>s.frames):null;
 // 某镜延长可能降低相邻剪点衔接速度，复核到所有镜头均可按物理参数到达。
 for(let pass=0;pass<Math.max(4,p.shots.length+1);pass++){
   let changed=false;
   for(const s of p.shots){
     const need=Math.max(s.frames,...s.actions.map(a=>Math.max(motion(p,s,a).minFrames,minimumFrames(a,p.roles.find(r=>r.id===a.actor)))),...(s.dialogue||[]).filter(l=>!Number.isInteger(l.timelineFrame)&&!l.manualFrame&&!l.throughCut).map(l=>(l.frame||0)+span(l).frames+(l.throughCut?0:4)));
     if(need>14400)throw Error(s.id+' 的路线超出 10 分钟单镜上限，请缩短路线或提高角色速度。');
     if(need>s.frames){s.frames=need;adjusted.add(s.id);changed=true;}
   }
   if(!changed)break;
 }
 if(original && adjusted.size){
   const rows=p.shots.flatMap((s,i)=>original[i]!==s.frames?[{id:s.id,from:original[i],to:s.frames}]:[]);
   p.initialTiming={planned:original.reduce((a,b)=>a+b,0),actual:p.shots.reduce((a,s)=>a+s.frames,0),rows};
 }
 return [...adjusted];
}
