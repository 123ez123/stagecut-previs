// 单镜交付只输出选中的画面与声音。保留相邻镜的排演数据，供渲染器还原木板落位、
// 连续运动、赛道路形、视线及灯光；录音、参考文件、审片结果均不放进这些旁镜。
import {dialogueWindow} from './audio-timeline.js';

const neighboringFields=[
 'id','scene','frames','actions','events','fixtureKeys','fixtureCarry','entrySignals','jumpCut','continuityBreak',
 'focus','source','performance','intent','entry','exit','directorCamera'
];
function neighboringShot(shot){
 const result=Object.fromEntries(neighboringFields.filter(k=>Object.hasOwn(shot,k)).map(k=>[k,shot[k]]));
 if(shot.directorCard)result.directorCamera=true;
 return result;
}
export function isolateExportShot(project,index){
 const shots=project.shots,selected=shots[index];
 if(shots.length>1){
  project.visualNeighbors={id:selected.id,before:shots.slice(0,index).map(neighboringShot),after:shots.slice(index+1).map(neighboringShot)};
 }
 const first=shots.slice(0,index).reduce((sum,s)=>sum+s.frames,0);
 selected.dialogue=dialogueWindow(project,first,first+selected.frames);
 project.shots=[selected];project.title+=' · '+selected.id;delete project.visualReview;
}

const expanded=new WeakMap();
export function visualTimeline(project){
 const context=project.visualNeighbors;
 if(!context||project.shots.length!==1||context.id!==project.shots[0].id)return project;
 const selected=project.shots[0];
 let prior=expanded.get(project);
 if(!prior||prior.context!==context||prior.selected!==selected){
  prior={context,selected,shots:[...context.before,selected,...context.after],view:{}};
  expanded.set(project,prior);
 }
 // 共享当前可编辑的本镜、角色和场景。旁镜只用于取样，不插回剪辑时间线。
 return Object.assign(prior.view,project,{shots:prior.shots,visualNeighbors:undefined});
}
