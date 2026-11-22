// 帧窗口保留源表演的真实相位；两个镜头分别拥有自己的曲线和参数，手调其中一镜不影响另一镜。
import {motion} from './motion.js';
import {perform} from './performance.js';
import {keySample} from './keytrack.js';
import {Vector3} from 'three';
import {cameraEye,cameraProgress} from './camera-path.js';

const clone=structuredClone;
const mix=(x,y,u)=>x+(y-x)*u;
const cameraFields=['cameras','camHoldIn','camHoldOut','camRisePct','camFallPct','camEase','camEaseChosen','cameraPath','cameraBend','move','support','trackingId','trackFixture','viewRig','lookLock','shutter'];
const environmentFields=['events','prop','fixtureKeys','fixtureVisibility','coastCue','fieldCue','lightExit','entryDamage'];
function pick(obj,fields){return Object.fromEntries(fields.filter(k=>Object.hasOwn(obj,k)).map(k=>[k,obj[k]]));}
function signature(obj){return JSON.stringify(obj);}
function atSource(record,u){return mix(record.start,record.end,u)/Math.max(1,record.frames-1);}
function trim(record,start,end,total){
 return {...record,start:mix(record.start,record.end,start/Math.max(1,total-1)),end:mix(record.start,record.end,end/Math.max(1,total-1))};
}
function section(shot,part){
 const fields=part==='camera'?cameraFields:environmentFields;
 const local=pick(shot,fields),stored=shot.takeWindows?.[part];
 return stored && signature(local)===stored.baseline?stored:{start:0,end:shot.frames-1,frames:shot.frames,source:local};
}
function actorSignature(a){const {takeWindow,...rest}=a;return signature(rest);}
function originalActor(p,shot,actor){
 const stored=actor.takeWindow;
 if(stored && actorSignature(actor)===stored.baseline)return stored;
 const {takeWindow,...source}=actor;
 // 地面动作原本向相邻镜查询出入速度，分切前冻结该边界条件。
 const speeds=motion(p,shot,actor);
 return {start:0,end:shot.frames-1,frames:shot.frames,source:{...source,entryMps:speeds.entry,exitMps:speeds.exit}};
}
export function stageSection(p,shot,t,part){
 if(!shot.takeWindows?.[part])return {p,shot,t};
 const record=section(shot,part);
 if(!('baseline' in record))return {p,shot,t};
 const virtual={...shot,...record.source,frames:record.frames};
 // 在项目中的原剪辑位置查找上游事件，首帧前的旧状态依旧可见。
 const shots=p.shots.slice();const i=shots.indexOf(shot);if(i>=0)shots[i]=virtual;
 return {p:{...p,shots},shot:virtual,t:atSource(record,t)};
}
export function stageActor(p,shot,a,t){
 const w=a.takeWindow;
 if(!w || actorSignature(a)!==w.baseline)return {p,shot,a,t};
 const actions=shot.actions.map(v=>v.takeWindow?.source||v);
 return {p,shot:{...shot,frames:w.frames,actions},a:w.source,t:atSource(w,t)};
}
function actorAt(p,s,a,frame){
 const t=frame/Math.max(1,s.frames-1),v=stageActor(p,s,a,t);
 const r=p.roles.find(role=>role.id===a.actor),m=motion(v.p,v.shot,v.a);
 const sample=perform(v.a,r,v.shot,v.t,m);
 const authored=v.a.takeKeys?keySample(v.a,v.t*(v.shot.frames-1)/v.shot.frames):null;
 return [sample.pos.position[0],sample.pos.position[2],sample.pos.position[1]+sample.altitude,authored?.[4]??sample.yaw,
  authored?.[5]??mix(...(v.a.lean||[0,0]),sample.pos.fraction),authored?.[6]??mix(...(v.a.bank||[0,0]),sample.pos.fraction),
  authored?.[7]??mix(...(v.a.look||[0,0]),sample.head),authored?.[8]??mix(...(v.a.lookUp||[0,0]),sample.head),authored?.[9]??0];
}
function cutActor(p,s,a,start,count){
 const data=clone(a),w=trim(originalActor(p,s,a),start,start+count-1,s.frames);
 delete data.takeWindow;delete data.takeTiming;
 const frames=[0];for(let f=6;f<count;f+=6)frames.push(f);if(frames.at(-1)!==count)frames.push(count);
 // 这些局部关键点供属性面板和手动修改。原样播放使用保存的源曲线，不降低采样精度。
 data.takeKeys=frames.map(f=>[f/count,...actorAt(p,s,a,Math.min(s.frames-1,start+f))]);
 const first=data.takeKeys[0],last=data.takeKeys.at(-1);
 data.start=[first[1],first[2],first[4]];data.end=[last[1],last[2],last[4]];
 data.groundLevels=[0,0];delete data.jumpHeight;delete data.via;delete data.holdIn;delete data.holdOut;
 for(const [k,column] of [['lean',5],['bank',6],['look',7],['lookUp',8]])data[k]=[first[column],last[column]];
 for(const cue of data.poseCues||[])cue.signal-=start;
 data.takeWindow={...w,source:clone(w.source),baseline:actorSignature(data)};
 return data;
}
function cameraAt(s,t){
 const u=cameraProgress(s,t),[a,b]=s.cameras;
 return {eye:cameraEye(s,u,new Vector3()).toArray(),aim:a.aim.map((n,i)=>mix(n,b.aim[i],u)),fov:mix(a.fov,b.fov,u)};
}
function fragment(p,s,from,count){
 const out=clone(s);out.frames=count;out.actions=s.actions.map(a=>cutActor(p,s,a,from,count));
 const end=from+count-1,cam=trim(section(s,'camera'),from,end,s.frames),env=trim(section(s,'scene'),from,end,s.frames);
 const source={...s,...cam.source};
 out.cameras=[cameraAt(source,atSource(cam,0)),cameraAt(source,atSource(cam,1))];
 const first=from/Math.max(1,s.frames-1),last=end/Math.max(1,s.frames-1);
 for(const k of ['events','soundCues'])out[k]=(s[k]||[]).filter(e=>e.at>=first&&e.at<=last).map(e=>({...e,at:(e.at-first)/Math.max(1e-6,last-first)}));
 out.takeWindows={camera:{...cam,source:clone(cam.source),baseline:signature(pick(out,cameraFields))},scene:{...env,source:clone(env.source),baseline:signature(pick(out,environmentFields))}};
 return out;
}
export function splitReaction(p,index,at,listener){
 const s=p.shots[index],r=p.roles.find(v=>v.id===listener);
 if(!r || !s.actions.some(a=>a.actor===listener))throw Error('请选择本镜在场的听者');
 if(!Number.isInteger(at)||at<1||at>=s.frames)throw Error('请把播放头放在本镜内的剪点');
 const first=fragment(p,s,0,at),second=fragment(p,s,at,s.frames-at);
 const offset=p.shots.slice(0,index).reduce((n,v)=>n+v.frames,0);
 first.dialogue=(s.dialogue||[]).map(line=>({...line,timelineFrame:line.timelineFrame??offset+(line.frame||0)}));
 second.dialogue=[];second.id='S-'+crypto.randomUUID().slice(0,8);second.focus=listener;
 second.name=r.name+'的反应';second.intent='看'+r.name+'听到这一句时的反应';second.move='固定';second.support='平稳';second.lens=second.scale='近景';
 for(const k of ['viewRig','trackingId','trackFixture','fixtureFocus','requiredOnScreen','cameraBend','camHoldIn','camHoldOut','shutter','directorCard'])delete second[k];
 second.cameraPath='直线';delete second.takeWindows.camera;
 return [first,second];
}
