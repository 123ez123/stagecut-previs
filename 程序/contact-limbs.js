// 小范围白模表演：一手抓布景、一手拉同伴时，本帧的肩、手和支点要真正相连。
import {Vector3} from 'three';
const up=new Vector3(0,1,0),v=(x,y,z)=>new Vector3(x,y,z);
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function span(render,start,end,radius){
 const direction=end.clone().sub(start);
 render.position.copy(start).lerp(end,.5);render.scale.set(radius,Math.max(.001,direction.length()),radius);
 if(direction.lengthSq()>.000001)render.quaternion.setFromUnitVectors(up,direction.normalize());
}
function limb(rig,slot,color,box){
 rig.contactLimbs??={};if(!rig.contactLimbs[slot]){
  const make=()=>box(rig.p,color,0,0,0,1,1,1);
  rig.contactLimbs[slot]=[make(),make(),make()];
 }
 return rig.contactLimbs[slot];
}
function link(rig,slot,color,startWorld,endWorld,weight,side,box){
 const nodes=limb(rig,slot,color,box);for(const n of nodes)n.visible=weight>0;
 if(weight<=0)return;
 const start=rig.p.worldToLocal(startWorld.clone()),goal=rig.p.worldToLocal(endWorld.clone());
 const rest=start.clone().add(v(side*.05,-.15,.06));
 // 在接点前从自己的肩侧抬起，中途肘稍弯。抓实之后，端点保持贴着同伴或桩缘。
 const end=rest.lerp(goal,weight),joint=start.clone().lerp(end,.52);joint.y-=.055;joint.z-=.025;
 span(nodes[0],start,joint,slot==='leg'?.084:.068);span(nodes[1],joint,end,slot==='leg'?.072:.058);
 nodes[2].position.copy(end);nodes[2].scale.set(.080,.065,.075);
}
export function applyContactLimbs(stage,p,s,t,box){
 const plan=s.detailInsert?.gripPair;
 // 只重置上一帧投影出的角色；普通镜头不会给每个人新建手脚。
 for(const rig of stage.lastContactRigs||[])for(const set of Object.values(rig.contactLimbs||{}))for(const n of set)n.visible=false;
 stage.lastContactRigs=null;
 if(!plan||t<=s.detailInsert.leadEnd)return;
 const a=stage.cast[s.detailInsert.actor],b=stage.cast[plan.partner];
 const post=stage.set.children.find(n=>n.userData.fixture===plan.anchor),spec=p.sets.find(v=>v.id===s.scene)?.blocks.find(v=>v.id===plan.anchor);
 const foot=stage.set.children.find(n=>n.userData.fixture===s.detailInsert.witness);
 const ar=p.roles.find(r=>r.id===s.detailInsert.actor),br=p.roles.find(r=>r.id===plan.partner);
 if(!a?.body.visible||!b?.p.visible||!post||!spec||!foot||a.body.scale.y<.07)return;
 const shoulder=(r,side)=>r.body.localToWorld(v(side*.16,.65,.015));
 const side=plan.side,as=shoulder(a,side),bs=shoulder(b,-side),as2=shoulder(a,-side);
 const grip=post.worldToLocal(as.clone());
 grip.set(clamp(grip.x,-spec.w*.5,spec.w*.5),clamp(grip.y,.02,spec.h*.94),clamp(grip.z,-spec.d*.5,spec.d*.5));
 const postPoint=post.localToWorld(plan.anchorPoint?v(...plan.anchorPoint):grip),partnerPoint=as2.clone().lerp(bs,.52);
 const weight=clamp((t-s.detailInsert.leadEnd)/Math.max(.01,plan.at-s.detailInsert.leadEnd),0,1);
 const smooth=weight*weight*(3-2*weight);
 stage.lastContactRigs=[a,b];
 link(a,'anchor',ar.color,as,postPoint,smooth,side,box);
 link(a,'partner',ar.color,as2,partnerPoint,smooth,-side,box);
 link(b,'pulled',br.color,bs,partnerPoint,smooth,-side,box);
 const hip=a.body.localToWorld(v(side*.065,.23,0)),toe=foot.getWorldPosition(v(0,0,0));
 toe.y+=ar.height*.09;link(a,'leg',ar.color,hip,toe,smooth,side,box);
}
