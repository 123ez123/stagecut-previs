import {Vector3} from 'three';
import {airIntent} from './prop-action.js';
const gravity=9.81,clamp=(x,min,max)=>Math.max(min,Math.min(max,x)),v=(x=0,y=0,z=0)=>new Vector3(x,y,z);
function anchor(stage,id,kind){
 const r=stage.cast[id];if(!r?.p.visible)return null;
 return kind==='foot'?r.p.localToWorld(v(.12,.055,.10)):kind==='pocket'?r.body.localToWorld(v(.13,.43,.02)):r.contact.getWorldPosition(v());
}
export function stagePropAir(p,stage){
 const fps=p.fps||24;
 const cues=p.shots.map(s=>{const intent=airIntent(s);if(!intent||s.prop.restOn||s.prop.airMotion)return null;
  const n=s.frames-1,at=clamp(Math.round(intent.atSeconds!==null?intent.atSeconds*fps:(s.prop.at??.5)*n),0,n);
  stage.at(p,s,at/Math.max(1,n),false);
  const owner=intent.kind==='release'?s.prop.fromActor:s.prop.toActor;
  const point=anchor(stage,owner,intent.foot?'foot':'hand');if(!point)return null;
  return {s,at,point,owner,...intent};
 });
 let count=0;
 const write=(cue,data)=>{cue.s.prop.airMotion={kind:cue.kind,at:cue.at/(cue.s.frames-1||1),owner:cue.owner,foot:cue.foot,
  ...(cue.pocketAt!==null?{pocketAt:clamp(cue.pocketAt*fps/(cue.s.frames-1||1),0,1)}:{}),...data};count++;};
 for(let i=0;i<cues.length;i++){
  const c=cues[i];if(!c||c.s.prop.airMotion)continue;
  const next=cues[i+1];
  if(c.kind==='release'&&next?.kind==='catch'&&!next.s.jumpCut&&c.s.scene===next.s.scene&&
    (c.s.prop.id||c.s.prop.name)===(next.s.prop.id||next.s.prop.name)){
   const frames=c.s.frames-c.at+next.at;
   const shared={start:c.point.toArray(),end:next.point.toArray(),seconds:frames/fps};
   write(c,{...shared,offsetSeconds:-c.at/fps});write(next,{...shared,offsetSeconds:(c.s.frames-c.at)/fps});continue;
  }
  if(c.kind==='catch'){
   // 剪走的时间不编造物体悬浮。再次入画只还原导演写出的最后一次下落，并准确落到接取者的手。
   const seconds=Math.max(1,c.at)/fps;
   const from=c.point.clone().add(v(0,.5*gravity*seconds*seconds+1.2*seconds,0));
   write(c,{start:from.toArray(),end:c.point.toArray(),seconds,offsetSeconds:0});continue;
  }
  const actor=c.s.actions.find(a=>a.actor===c.owner);
  const direction=actor?v(actor.end[0]-actor.start[0],0,actor.end[1]-actor.start[1]):v();
  if(direction.lengthSq()<.002)direction.set(Math.sin((actor?.end[2]||0)*Math.PI/180),0,Math.cos((actor?.end[2]||0)*Math.PI/180));
  direction.normalize();
  const text=[c.s.directorCard?.blocking,c.s.directorCard?.screen?.change].join('。');
  if(/身后|往后|向后/.test(text))direction.negate();
  const authored=c.s.directorCard?.previs?.motions?.filter(m=>m.object===c.s.prop.name&&m.startSeconds>=(c.at-1)/fps&&m.durationSeconds>0);
  const speed=authored?.[0]?authored[0].distanceM/authored[0].durationSeconds:2.5;
  const seconds=Math.max(1,c.s.frames-c.at)/fps;
  const finish=c.point.clone().addScaledVector(direction,speed*seconds);
  finish.y+=Math.max(.8,speed*.5)*seconds-.5*gravity*seconds*seconds;
  write(c,{start:c.point.toArray(),end:finish.toArray(),seconds,offsetSeconds:-c.at/fps,hideBelow:c.point.y-.65});
 }
 return count;
}
export function samplePropAir(stage,s,t,fps){
 const prop=s.prop,k=prop?.airMotion;if(!k||prop.restOn||s.events?.some(e=>e.forProp))return;
 const position=stage.prop.position,hand=anchor(stage,k.owner,k.foot?'foot':'hand');
 if(k.kind==='release'&&t<=k.at){if(hand)position.copy(hand);return;}
 if(k.kind==='catch'&&t>=k.at){
  if(hand)position.copy(hand);
  if(k.pocketAt!=null&&k.pocketAt>k.at){
   const u=clamp((t-k.at)/(k.pocketAt-k.at),0,1),pocket=anchor(stage,k.owner,'pocket');
   if(pocket)position.lerp(pocket,u*u*(3-2*u));
  }return;
 }
 const dt=clamp(t*(s.frames-1)/fps+k.offsetSeconds,0,k.seconds),u=dt/Math.max(.001,k.seconds);
 position.fromArray(k.start).lerp(v(...k.end),u);
 // 两个镜头取同一条按秒计算的抛物线。相邻帧的时间差严格为 1/fps。
 position.y+=.5*gravity*dt*(k.seconds-dt);
 stage.prop.rotation.z=.65*Math.sin(Math.PI*u);
 if(Number.isFinite(k.hideBelow)&&position.y<k.hideBelow)stage.prop.visible=false;
}
