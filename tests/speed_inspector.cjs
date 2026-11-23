// 用真实 Three.js 摄影机和骑乘模型检查调速。只操作内存中的样片，用户剪点和工程不会被写入。
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),program=path.join(root,'程序');
const esbuild=require(path.join(program,'node_modules/esbuild'));
function check(p,{Stage,motion,keySample,takeFrameSample,setTimingPoint,renderSpeedInspector,cameraTravelSeconds,setCameraTravelSeconds}){
 const ok=(condition,why)=>{if(!condition)throw Error(why);};
 const eq=(a,b,msg)=>ok(Math.abs(a-b)<1e-6,msg+' ('+a+' / '+b+')');
 const same=(a,b)=>ok(JSON.stringify(a)===JSON.stringify(b),'保留原剪点或关键帧');
 const host=document.createElement('aside');document.body.append(host);
 const s=p.shots.find(v=>v.id==='C012'),car=s.actions.find(v=>v.actor==='bikeB'),rider=s.actions.find(v=>v.actor==='blue');
 const original=structuredClone(s),marks=p.shots.map(v=>v.frames),source=83,arrival=51;
 const stage=new Stage(document.createElement('div'),{offscreen:true});
 try{
  const render=f=>{stage.at(p,s,f/(s.frames-1),false);return stage.cam.position.clone();};
  const start=render(0),end=render(s.frames-1),before=render(arrival);
  const vehicleBefore=stage.cast.bikeB.p.position.clone();
  const poseBefore=takeFrameSample(s,rider,source/(s.frames-1));
  let who=car.actor,notes=[];
  function display(){
   renderSpeedInspector(host,{project:p,shot:s,actorId:who,frame:arrival,onActor:id=>{who=id;display();},
    edit:(fn,opts)=>{ok(opts.retime===false,'调速须保留剪点');fn();display();}});
  }
  const id=name=>host.querySelector('#'+name);
  const change=(key,v)=>{const el=id(key);ok(el,'存在控件 '+key);el.value=v;el.dispatchEvent(new Event('change'));};
  display();
  eq(Number(id('liveVehicleKph').value),Number(stage.cast.bikeB.p.userData.speedKph.toFixed(1)),'读数来自当前曝光帧的车速');
  change('camEase','自定义');change('camRisePct','45');
  const newEye=render(arrival);
  ok(newEye.distanceTo(before)>.05,'跟车镜头的真实摄影机中途位置发生变化');
  eq(render(0).distanceTo(start),0,'起幅位置');eq(render(s.frames-1).distanceTo(end),0,'落幅位置');
  const shotSpan=cameraTravelSeconds(s);change('cameraSeconds',shotSpan*.6);eq(cameraTravelSeconds(s),shotSpan*.6,'运镜时间');
  let invalid=false;try{setCameraTravelSeconds(s,shotSpan*2);}catch{invalid=true;}ok(invalid,'拒绝超过本镜时长的运镜');
  change('speedSubject','blue');ok(id('carrierSpeed'),'绑定的骑手可直接去载具速度');id('carrierSpeed').click();ok(who==='bikeB','选中真正驱动位移的车辆');
  change('timeSource',source);change('timePlay',arrival);id('setTime').click();
  const retimedPose=takeFrameSample(s,rider,arrival/(s.frames-1));
  for(const col of [4,5,6,7,8,9])eq(retimedPose[col],poseBefore[col],'载具调速同步骑手姿势');
  const target=keySample(original.actions.find(a=>a.actor===car.actor),source/s.frames);
  render(arrival);eq(stage.cast.bikeB.p.position.x,target[1],'车在指定帧到达原动作点 X');eq(stage.cast.bikeB.p.position.z,target[2],'车在指定帧到达原动作点 Z');
  ok(stage.cast.bikeB.p.position.distanceTo(vehicleBefore)>1,'车辆画面位移实际改变');
  const offset=stage.cast.bikeB.body.localToWorld(stage.cast.bikeB.p.position.clone().fromArray(rider.rideOn.offset));
  eq(stage.cast.blue.p.position.distanceTo(offset),0,'骑手仍贴合车座');
  notes.push('C012 运镜曲线改动 '+newEye.distanceTo(before).toFixed(2)+' 米，车辆动作提前 '+(source-arrival)+' 帧');
  id('clearTime').click();ok(!car.takeTiming,'恢复原速');change('takeSpeed',2);ok(Math.abs(car.takeTiming.source/car.takeTiming.play-2)<.05,'倍率更改动作点');
  const runner=s.actions.find(a=>a.actor==='runner'),index=s.actions.indexOf(runner);
  change('speedSubject','runner');change('timeSource',source);change('timePlay',arrival);id('setTime').click();
  const old=original.actions[index];
  const oldPt=motion(p,s,old).frameAt(source/(s.frames-1)).position;
  const newPt=motion(p,s,runner).frameAt(arrival/(s.frames-1)).position;
  oldPt.forEach((v,i)=>eq(v,newPt[i],'行人移动与输入的到达帧一致'));
  invalid=false;try{setTimingPoint(runner,s.frames,source,s.frames);}catch{invalid=true;}ok(invalid,'拒绝跨过剪点的动作帧');
  same(marks,p.shots.map(v=>v.frames));same(original.cameras,s.cameras);same(original.dialogue,s.dialogue);
  // 旧工程没有采样轨迹时，仍能按物理单位调速，过慢会被拒绝，调用方由撤销快照恢复。
  const ground={actor:'walker',start:[0,0,0],end:[0,4,0],action:'走',speed:1};
  const regular={id:'Z',scene:'room',frames:240,actions:[ground],cameras:original.cameras};
  const project={shots:[regular],roles:[{id:'walker',name:'行者',profile:'人',height:1.7}]};
  function populate(){
   renderSpeedInspector(host,{project,shot:regular,actorId:'walker',onActor(){},edit(fn){
    const saved=structuredClone(ground);
    try{fn();}catch(e){notes.push(e.message);Object.keys(ground).forEach(k=>delete ground[k]);Object.assign(ground,saved);}
    populate();
   }});
  }
  populate();change('personMps',.7);eq(motion(project,regular,ground).peak,.7,'普通人物轨迹真实限速');
  change('personMps',.05);eq(ground.targetMps,.7,'不可达的速度回退');ok(notes.at(-1).includes('来不及'),'显示超时原因');
  project.roles[0].profile='赛车';delete ground.targetMps;regular.frames=240;ground.end=[0,45,0];populate();change('vehicleKph',36);
  eq(ground.targetMps,10,'普通车辆单位换算');eq(motion(project,regular,ground).peak,10,'普通车辆真实速度');
  return notes;
 }finally{stage.dispose();}
}
const work=fs.mkdtempSync(path.join(os.tmpdir(),'stagecut-speed-'));
try{
 const symbols=`import {Stage} from './stage.js';import {motion} from './motion.js';import {takeFrameSample,keySample} from './keytrack.js';
 import {setTimingPoint,renderSpeedInspector,cameraTravelSeconds,setCameraTravelSeconds} from './speed-inspector.js';
 window.deps={Stage,motion,takeFrameSample,keySample,setTimingPoint,renderSpeedInspector,cameraTravelSeconds,setCameraTravelSeconds};`;
 esbuild.buildSync({stdin:{contents:symbols,resolveDir:program},bundle:true,minify:true,outfile:path.join(work,'test.js')});
 const sample=fs.readFileSync(path.join(root,'验收样片','最后一束灯','可编辑工程.json'),'utf8');
 fs.writeFileSync(path.join(work,'sample.js'),'window.project='+sample);
 fs.writeFileSync(path.join(work,'index.html'),'<!doctype html><meta charset="utf-8"><body><pre id="result"></pre><script src="sample.js"></script><script src="test.js"></script><script>try{result.textContent=JSON.stringify({ok:('+check.toString()+')(project,deps)})}catch(e){result.textContent=JSON.stringify({error:e.stack})}</script>');
 const chrome=process.env.CHROME_BIN||(process.platform==='darwin'?'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome':'chromium');
 const run=spawnSync(chrome,['--headless','--disable-background-networking','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--user-data-dir='+path.join(work,'chrome'),'--dump-dom','file://'+path.join(work,'index.html')],{encoding:'utf8',timeout:60000,maxBuffer:8e6});
 if(run.error||run.status!==0)throw run.error||Error(run.stderr.slice(-1500));
 const match=run.stdout.match(/<pre id="result">([\s\S]*?)<\/pre>/);
 assert(match,'有浏览器测试结果');const report=JSON.parse(match[1].replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&'));
 if(report.error)throw Error(report.error);console.log('通过',report.ok.join('。'));
}finally{fs.rmSync(work,{force:true,recursive:true,maxRetries:3,retryDelay:150});}
