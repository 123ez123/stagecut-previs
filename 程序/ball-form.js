import {motion} from "./motion.js";
// 体态要延续过反应镜和场景切换。先用剧本确认谁真的会缩球，再按每一镜可见的动作改变状态。
const curl='(?:缩成|蜷成|团成|卷成|收成)(?:了)?(?:一[颗个团只])?(?:小)?球';
const escaped=value=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
function named(role,text,verb){
 const actor=escaped(role.name),pattern=new RegExp(actor+'([^。！？；，、\\n]{0,12}?)(?:'+verb+')','g');
 return [...text.matchAll(pattern)].some(match=>!/(?:不会|没有|未曾|不再|并未|想象|假装)/.test(match[1]));
}
export function stageBallForms(p){
 const script=p.script||'';
 const capable=p.roles.filter(role=>role.name&&named(role,script,curl));
 for(const role of capable){
  if(role.model||role.silhouette||role.framingAnchor||!['人','幻想'].includes(role.profile))continue;
  let curled=false,angle=0,diameter=.62;
  for(const s of p.shots){
   const a=s.actions.find(item=>item.actor===role.id);
   if(!a)continue;
   const card=s.directorCard;if(!card)continue;
   const cue=(a.poseCues||[]).map(k=>k.name).join('，');
   const visible=[s.name,card.screen?.change,card.blocking,card.previs?.checks?.blocking,cue].filter(Boolean).join('。');
   const subject=[card.screen?.subject,card.screen?.change,card.blocking].join('。');
   const owner=card.screen?.actor===role.name||capable.length===1&&subject.includes(role.name);
   const negated=/(?:不再|没有|都没|并未|未曾)[^。！？；，]{0,4}(?:缩|蜷|团|卷)/.test(visible);
   const enter=!negated&&(named(role,visible,curl+'|(?:又|再次)?缩(?:了)?回去')||
    owner&&/(?:缩球|收成球|缩成[^。；，]{0,12}球|缩回壳|收身后.{0,6}滚|收头收腿)/.test(visible));
   const release=/(?:扶[他她]?起|起身后|从.{0,8}(?:扣点|球中|壳中)展开|(?:躯干|身体|身子)(?:完全|全部)?展开|展体|重新站起|保持舒展)/;
   // “某人展开，抓桩”和“某人展开一块布”不同。只认该演员自己的全身体态，绝不因开壳缝提前站起。
   const leave=owner&&(release.test(visible)||named(role,visible,'(?:完全)?展开(?=[，。；、]|$)'));
   const before=curled;
   if(leave)curled=false;else if(enter)curled=true;
   if(!before&&!curled)continue;
   const keys=a.scaleKeys;
   if(!before&&curled&&keys&&keys[1]<keys[0])diameter=keys[1];
   // 有独立模型、已有作者轨迹或锁表演时照用原件。身份状态仍向后传，不能因为一镜锁定而丢失形态。
   if(a.takeKeys||a.rideOn||s.repairLocks?.acting||a.ballForm?.manual)continue;
   const event=a.poseCues?.find(k=>(leave?/(?:展体|展身|躯干展开|展开身体|起身|展直|舒展)/:/(?:收头|缩球|收身)/).test(k.name));
   const frames=Math.max(1,s.frames-1);
   const reveal=Math.max(0,(card.screen?.revealAt||0)*p.fps-5)/frames;
   const releaseVisible=/(?:扶[他她]?起|身(?:子|体).*展开)/.test(card.screen?.change||'');
   const at=event?Math.max(0,event.signal+event.delay)/frames:leave&&!releaseVisible?.06:reveal;
   const begin=Math.min(.99,at);
   // 使用动作轨中已给的发力时间：扣缝->展体->抓稳是多个阶段，不能在五帧内跳回直立。
   const duration=event?.attack>0?event.attack:5;
   a.ballForm={from:before,to:curled,at:begin,span:Math.min(1-begin,duration/frames),diameter,angle};
   // 采用实际地面行程累计滚角。静止的反应镜不转，跳到后镜也能直接重建方向。
   if(curled&&a.start&&a.end){
    const d=motion(p,s,a).distance;
    angle=(angle+d/Math.max(.025,role.height*diameter/2))%(Math.PI*2);
   }else if(!curled)angle=0;
  }
 }
}
export function ballAmount(form,t){
 if(!form)return 0;
 if(form.from===form.to)return +form.to;
 const u=Math.min(1,Math.max(0,(t-form.at)/Math.max(.001,form.span)));
 return form.from?1-u*u*(3-2*u):u*u*(3-2*u);
}
