// 运动遮挡要有先后。只在明确写出“横过来的实物把某人挡住”时，试拍先见后藏的原观察侧。
import {Vector3,Raycaster} from 'three';
import {canFitActorFrame} from './actor-framing.js';
import {crossesAxis} from './qa.js';
import {reverseTravel} from './cut_axis.js';
import {cameraInsideScenery} from './wheel-visibility.js';
function visible(hit){for(let n=hit.object;n;n=n.parent)if(!n.visible)return false;return true;}
export function fitMovingCover(p,s,stage){
 const screen=s.directorCard?.screen;if(!s.directorCamera||!canFitActorFrame(s)||!Number.isFinite(screen?.revealAt)||s.frames<2||!/(?:完全|逐渐|终于)?(?:挡住|遮住|遮没)/.test(screen.change||''))return false;
 const rows=p.shots.filter(sh=>sh.scene===s.scene).flatMap(sh=>sh.supportContacts||[]);
 const row=rows.find(r=>{
  const source=p.roles.find(role=>role.id===r.load)?.name?.split(/[（(]/)[0],trav=p.roles.find(role=>role.id===r.traveller)?.name;
  return source&&trav&&screen.change.includes(source)&&screen.change.includes(trav)&&s.actions.some(a=>a.actor===r.traveller);
 });if(!row)return false;
 const carrier=stage.set.children.find(n=>n.userData.motionActor===row.load&&n.userData.motionCarrier);
 if(!carrier)return false;
 const blocks=stage.set.children.filter(n=>n.userData.motionActor===row.load);
 const first=[.03,.20],last=[.87,1],lastTime=Math.max(.35,Math.min(.90,screen.revealAt*p.fps/(s.frames-1)));
 const after=[...new Set([lastTime,...last])];
 function inView(t,covered){
  stage.at(p,s,t,false);
  if(cameraInsideScenery(stage))return false;
  const travel=stage.cast[row.traveller];if(!travel?.p.visible)return false;
  // 两个实物采样都应在画框内。看不见画外的人不能证明车从面前挡住了人。
  for(const y of [.24,.74]){
   const v=stage.subjectPoint(row.traveller,y),screen=v.clone().project(stage.cam);
   if(Math.abs(screen.x)>.90||Math.abs(screen.y)>.91||Math.abs(screen.z)>1)return false;
   const dir=v.clone().sub(stage.cam.position),dist=dir.length();
   const ray=new Raycaster(stage.cam.position,dir.normalize(),stage.cam.near,dist-.025);
   const near=ray.intersectObjects([...stage.set.children,...Object.entries(stage.cast).filter(([id,n])=>id!==row.traveller&&n.p.visible).map(([,n])=>n.p)],true).find(visible);
   if(!covered&&near)return false;
   if(covered){if(!near)return false;let n=near.object;while(n&&!blocks.includes(n))n=n.parent;if(!n)return false;}
  }
  return true;
 }
 const matches=()=>first.every(t=>inView(t,false))&&after.every(t=>inView(t,true));
 if(matches()){s.movingCover={load:row.load,traveller:row.traveller,visible:first,covered:after};return true;}
 const original=s.cameras,idx=p.shots.indexOf(s);
 const axis=()=>[idx,idx+1].flatMap(i=>p.shots[i]&&p.shots[i-1]?[!!crossesAxis(p.shots[i-1],p.shots[i],p),!!reverseTravel(p.shots[i-1],p.shots[i])]:[]);
 const previous=axis(),samples=[0,1].map(t=>{stage.at(p,s,t,false);return {body:stage.subjectPoint(row.traveller,.50),eye:stage.cam.position.clone(),observer:stage.cast[s.focus]?.p.visible?stage.subjectPoint(s.focus,.66):null};});
 stage.at(p,s,.93,false);
 const body=stage.subjectPoint(row.traveller,.50),cargo=blocks.find(b=>!b.userData.motionCarrier)||carrier;
 const spec=p.sets.find(set=>set.id===s.scene).blocks.find(b=>b.id===cargo.userData.fixture);
 if(!spec)return false;
 const displacement=samples[1].eye.clone().sub(samples[0].eye);
 const cargoMatrix=cargo.matrixWorld.clone();
 for(const height of [.55,.28,.79])for(const across of [0,-.22,.22])for(const dist of [1.44,1.8,2.35,3.2,1.20])for(const composition of [.22,0,.42]){
  const anchor=new Vector3(across*spec.w,height*spec.h,0).applyMatrix4(cargoMatrix);
  const sight=anchor.clone().sub(body);if(sight.lengthSq()<.02)continue;
  if(samples[1].observer&&sight.dot(samples[1].observer.clone().sub(body))<=0)continue;
  const end=body.clone().addScaledVector(sight,dist);
  const align=(state,i)=>{const target=state.body.clone();if(state.observer)target.lerp(state.observer,composition);return {...original[i],eye:(i?end:end.clone().sub(displacement)).toArray(),aim:target.toArray()};};
  s.cameras=samples.map(align);
  if(axis().some((bad,i)=>bad&&!previous[i]))continue;
  if(matches()){s.movingCover={load:row.load,traveller:row.traveller,visible:first,covered:after};return true;}
 }
 s.cameras=original;return false;
}
