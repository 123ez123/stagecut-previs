// 使用另一部短片的两个不同镜号，通过生产排演入口验证动态局部能存档、被渲染并独立于前后镜。
const path=require('node:path'),assert=require('node:assert/strict');
const {build}=require('../程序/node_modules/esbuild');
const {chromium}=require('../desktop/node_modules/playwright');
(async()=>{
 const app=path.resolve(__dirname,'../程序');
 const code=await build({stdin:{resolveDir:app,contents:`
 import {Stage} from './stage.js';import {coverage} from './coverage.js';import {validate} from './qa.js';
 import {insertIntent} from './detail-insert.js';import {fixturePose} from './fixture-motion.js';
 import {validWhitebox} from './whitebox.js';import {fixtureReading} from './framing-target.js';import {Box3,Vector3} from 'three';
 import sample from './sample.json';
 window.check=async()=>{
  const p=structuredClone(sample),role=p.roles[0],s=p.shots[0];role.name='阿青';role.profile='幻想';
  p.roles=[role];p.sets=[{id:s.scene,name:'船厂',kind:'empty',blocks:[],assets:[]}];
  s.actions=[{actor:role.id,action:'停留',start:[0,0,0],end:[0,0,0],speed:1}];s.prop=null;s.events=[];s.dialogue=[];
  s.focus=role.id;s.move='固定';s.lens='细节';s.scale='特写';s.directorCamera=true;s.frames=75;
  s.cameras=[0,1].map(()=>({eye:[0,.35,1.8],aim:[0,.35,0],fov:38}));
  function shot(id,subject,change){
   return {...structuredClone(s),id,viewSubject:subject,directorCard:{framing:'ECU',screen:{subject,change,revealAt:1.9,readFor:.7}}};
  }
  const shell=shot('B08','阿青的甲片与悬住的爪尖','爪尖先停住，两侧甲壳随后分开');
  const toe=shot('B14','阿青的裸足与排水槽','脚趾钩住槽沿');
  const wide={...shot('B19','阿青招手','远处有人开门'),lens:'中景',scale:'中景',directorCard:{framing:'MS',screen:{subject:'演员',change:'远处有人开门'}}};
  const eye=shot('B06','阿青背甲壳缝里露出的一只眼睛','原本看不见眼睛的壳缝露出一只眼');
  const rescue={...structuredClone(wide),id:'B30',directorCard:{beat:3,owner:role.name,framing:'TWO_SHOT',screen:{subject:'阿青与伙伴',change:'手拽住伙伴，在船尾站稳。',evidence:'阿青用手拽住伙伴。'}}};
  const pan=structuredClone(rescue);pan.id='B40';pan.directorCard.beat=4;pan.directorCard.screen.revealAt=2.2;
  pan.directorCard.previs={checks:{rhythm:'0.9秒扣缝，1.35秒开始上摇，随后拉稳同伴',camera:'脚爪扣住后沿上身摇到同伴'}};
  const partner={...structuredClone(role),id:'partner',name:'阿白',color:'#d798ab'};p.roles.push(partner);
  pan.scene='dock';p.sets.push({id:'dock',name:'码头',kind:'empty',blocks:[{id:'post',kind:'自定义白模',name:'系船缆桩',w:.2,h:1.5,d:.2,x:.35,y:0,z:.19,yaw:0,scale:1,color:'#6f675a',whitebox:[{shape:'方盒',center:[0,.5,0],size:[1,1,1]}]}],assets:[]});
  pan.actions.push({actor:'partner',action:'停留',start:[-.43,.04,0],end:[-.43,.04,0],speed:1});
  pan.directorCard.blocking='阿青一手攥住缆桩，另一只手拉住阿白前臂。';
  const evidence={source:'脚爪扣进两块木板的接缝。阿青用手拽住伙伴。'};
  p.shots=[eye,shell,toe,wide,rescue,pan];p.planDraft={outline:{beats:[{},{},evidence,evidence]}};
  const stage=new Stage(document.createElement('div'),{offscreen:true});stage.resize(480,270);
  const guard=[{repairLocks:{camera:true}},{closeupProps:[{id:'made-by-user'}]},{viewRig:{eyes:true}}].every(fields=>!insertIntent(p,{...toe,...fields}));
  if(insertIntent(p,shot('OTHER','脚掌和板缝','奔跑的脚尚未扣住板缝便滑开')))throw Error('误把踩空做成扣紧');
  if(insertIntent(p,shot('OTHER2','壳缝旁的门','壳缝旁的门打开')))throw Error('误把开门做成开壳');
  const report=await coverage(p,stage,{firstRehearsal:true});validate(JSON.parse(JSON.stringify(p)));
  function png(s,t){stage.at(p,s,t,true);return stage.r.domElement.toDataURL('image/png');}
  if(eye.detailInsert?.kind!=='shell-eye'||eye.closeupProps.some(b=>b.id.endsWith('-claw')))throw Error('露眼镜未通过 '+JSON.stringify({actual:eye.detailInsert,intent:insertIntent(p,eye),report}));
  // 小体型角色的瞳孔和眼睑也必须能够实际保存到工程。
  const tiny=structuredClone(p);tiny.roles[0].height=.38;const tinyEye=shot('TINY','阿青背甲壳缝里露出的一只眼睛','壳缝露出一只眼');tiny.shots=[tinyEye];
  await coverage(tiny,stage,{firstRehearsal:true});validate(JSON.parse(JSON.stringify(tiny)));
  if(!tinyEye.closeupProps?.some(b=>b.id.endsWith('-pupil')))throw Error('小体型角色缺少可保存的眼部白模');
  const lid=eye.closeupProps.find(b=>b.id.endsWith('-lid')),pupil=eye.closeupProps.find(b=>b.id.endsWith('-pupil'));
  stage.at(p,eye,.33,false);if(fixtureReading(stage,pupil).clear>.15)throw Error('敲击尚未完成时提前露眼');
  stage.at(p,eye,1,false);if(!lid||fixtureReading(stage,pupil).clear<.62)throw Error('睁眼后瞳孔仍不可读');
  if(!rescue.detailInsert?.leadEnd||rescue.detailInsert.leadEnd>=.35)throw Error('多人镜未保留足够关系时长');
  const untouched={...rescue,detailInsert:undefined,closeupProps:[],fixtureKeys:{},fixtureVisibility:{}};
  const late=png(rescue,.85),expected=png(untouched,.85),early=png(rescue,0);
  if(early===png(untouched,0)||late!==expected)throw Error('近点后未回到原机位和表演');
  const pd=pan.detailInsert;if(!pd||pd.keyFrames[2]!==22||Math.round(pd.leadEnd*(pan.frames-1))!==32||Math.abs(pd.blendEnd*(pan.frames-1)/24-2.2)>.05)throw Error('忽略导演指定的扣紧/上摇时间');
  function cam(source,t){stage.at(p,source,t,false);return stage.cam.position.clone();}
  const p0=cam(pan,pd.leadEnd),p1=cam(pan,pd.leadEnd+1/(pan.frames-1)),p2=cam(pan,pd.blendEnd),p3=cam({...pan,detailInsert:undefined},pd.blendEnd);
  if(p1.distanceTo(p0)>.05||p2.distanceTo(p3)>.0001)throw Error('上摇跳机位或没有回到关系机位');
  stage.at(p,pan,.95,false);if(pd.gripPair?.anchor!=='post'||pd.gripPair?.partner!=='partner'||!pd.gripView)throw Error('双手接点没有按角色和实物绑定');
  stage.at(p,pan,pd.gripPair.at,false);
  const one=stage.cast[role.id].contactLimbs.partner[2].getWorldPosition(new Vector3()),two=stage.cast.partner.contactLimbs.pulled[2].getWorldPosition(new Vector3());
  if(one.distanceTo(two)>.001)throw Error('两个角色的手没有接触');
  const post=stage.set.children.find(n=>n.userData.fixture===pd.gripPair.anchor);
  const anchor=post.worldToLocal(stage.cast[role.id].contactLimbs.anchor[2].getWorldPosition(new Vector3()));
  if(Math.min(Math.abs(Math.abs(anchor.x)-.1),Math.abs(Math.abs(anchor.z)-.1))>.001)throw Error('攥桩手没落在实体表面');
  if(!stage.set.children.find(n=>n.userData.fixture===pd.witness).visible)throw Error('制停后脚爪在画中被删除');
  const result={guard,isolated:!wide.closeupProps,shape:[],pixels:[],read:[],count:p.shots.length};
  for(const s of [shell,toe]){
   const d=s.detailInsert;if(!d)throw Error('未生成 '+s.id);const key=d.keyFrames,lo=key[1],end=key[2];
   const points=(frame,id)=>{stage.at(p,s,frame/(s.frames-1),false);const node=stage.set.children.find(n=>n.userData.fixture===id);return node.getWorldPosition(new Vector3());};
   result.shape.push(s.closeupProps.every(b=>validWhitebox({name:b.name,size:[b.w,b.h,b.d],parts:b.whitebox})));
   result.read.push(key.every(frame=>{stage.at(p,s,frame/(s.frames-1),false);return fixtureReading(stage,s.closeupProps.find(b=>b.id===d.witness)).clear>=.62;}));
   result.pixels.push(png(s,0)!==png(s,1));
   if(s===shell){
    const gap=f=>points(f,d.surfaces[1]).distanceTo(points(f,d.surfaces[0]));
    result.opened=gap(end)-gap(lo);
    result.held=points(lo,d.witness).distanceTo(points(end,d.witness))<1e-5;
   }else{
    const pos=points(end,d.witness),block=s.closeupProps.find(b=>b.id===d.witness),board=s.closeupProps.find(b=>b.id===d.surfaces[0]);
    const node=stage.set.children.find(n=>n.userData.fixture===block.id);
    // 三个爪的末节真实网格均须进入槽宽，最低点低于板面，掌心仍留在板面上。
    const tips=node.userData.parts.solid.children.slice(-3),boards=d.surfaces.map(id=>stage.set.children.find(n=>n.userData.fixture===id));
    const edges=boards.map((b,i)=>b.localToWorld(new Vector3(0,board.h,board.d*(i?-.5:.5))).z);
    const surfaceY=boards[0].localToWorld(new Vector3(0,board.h,0)).y;
    result.contact=tips.every(tip=>{const box=new Box3().setFromObject(tip,true);return box.min.z>Math.min(...edges)-1e-5&&box.max.z<Math.max(...edges)+1e-5&&box.min.y<surfaceY;});
    result.footHeld=pos.distanceTo(points(s.frames-1,d.witness))<1e-5;
   }
   const copy=structuredClone(p),restored=copy.shots.find(v=>v.id===s.id);
   const a=png(s,end/(s.frames-1));stage.at(copy,restored,end/(s.frames-1),true);
   if(a!==stage.r.domElement.toDataURL('image/png'))throw Error('保存重开画面不一致');
  }
  result.fresh=report.filter(v=>v.detailInsert).length;
  stage.dispose();return result;
 };`},bundle:true,write:false});
 const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
 try{
  const page=await browser.newPage();await page.addScriptTag({content:code.outputFiles[0].text});const v=await page.evaluate(()=>window.check());
  assert.equal(v.count,6);assert.equal(v.fresh,5);assert(v.opened>.04);assert(v.contact&&v.held&&v.footHeld);
  assert(v.guard&&v.isolated&&[...v.pixels,...v.read,...v.shape].every(Boolean));console.log('三维局部首拍通过',v);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
