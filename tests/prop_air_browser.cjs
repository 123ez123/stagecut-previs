// 用真实渲染器检查跨镜抛接、离场和收起；允许另传一份未经人工修改的原生排演工程做同路径验证。
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const app=path.resolve(__dirname,'../程序'),{build}=require(path.join(app,'node_modules/esbuild'));
const {chromium}=require('../desktop/node_modules/playwright');
(async()=>{
 const b=await build({stdin:{resolveDir:app,contents:`
 import {bridgeCuts} from './continuity.js';import {conform} from './motion.js';import {validate} from './qa.js';import {Stage} from './stage.js';import {coverage} from './coverage.js';import {propSurfaceEvent} from './prop-action.js';import {Vector3} from 'three';import sample from './sample.json';
 window.run=async native=>{
  let p=native||structuredClone(sample),ids;
  if(!native){
   const base=p.shots[0],a=p.roles[0].id,b=p.roles[1].id;
   const make=(id,subject,change,actor,events=[])=>({...structuredClone(base),id,frames:40,scene:base.scene,dialogue:[],events,
    actions:[a,b].map((actor,i)=>({actor,start:[i,0,0],end:[i,0,0],action:'停留',speed:1})),
    prop:{name:'信封',shape:'盒子',fromActor:actor,toActor:actor,at:.4},directorCard:{screen:{subject,change},previs:{checks:{rhythm:''}}}});
   const table={kind:'滑动',target:'桌板',at:.3};
   p.shots=[make('Q1','信封','邮差把信封向前扔出',a,[table]),make('Q2','信封','跑者接住信封',b),make('Q3','信封','跑者把信封扔开',b),
    make('Q4','跑者','跑者沿积水坐滑',b,[{kind:'滑动',target:'积水',at:.4}]),make('Q5','信封','邮差接住信封并塞进口袋',a)];
   p.shots[4].directorCard.previs.checks.rhythm='0.4秒接住，0.8秒塞进口袋';p.shots[3].prop=null;
   if(propSurfaceEvent({...p.shots[3],prop:{name:'口琴'},directorCard:{screen:{actor:'邮差',change:'邮差脚下一滑摔倒'}}}))throw Error('把人物滑倒误作道具落地');
   if(!propSurfaceEvent({...p.shots[0],directorCard:{screen:{change:'邮差把信封推过桌沿，信封沿桌板滑向对方'}}}))throw Error('桌面滑物语义丢失');
   const tableP=structuredClone(p),slide=make('T1','信封','邮差把信封沿桌面滑出',a,[table]),wait=make('T2','桌面','等待',a),pickup=make('T3','信封','跑者取走信封',b,[{...table,kind:'取物'}]);
   slide.prop.slideEnd=[.19,-.08];tableP.shots=[slide,wait,pickup];bridgeCuts(tableP);
   if(wait.prop.restOn!=='桌板'||pickup.prop.restOn||JSON.stringify(pickup.prop.surfacePoint)!=='[0.19,-0.08]')throw Error('滑桌—停留—取物承接回归');
   ids=p.shots.map(s=>s.id);p.planDraft=undefined;
  }else{p=validate(p);ids=[9,10,15,16,17].map(i=>p.shots[i-1].id);}
  bridgeCuts(p);conform(p,{recordInitial:true,bindDirectorWindows:true});
  const stage=new Stage(document.createElement('div'),{offscreen:true});stage.resize(480,270);
  await coverage(p,stage,{firstRehearsal:true});
  const shots=ids.map(id=>p.shots.find(s=>s.id===id)),pos=(s,t)=>{stage.at(p,s,t,true);return stage.prop.position.clone();};
  const [a,b,c,gap,d]=shots;
  const local=pos(b,1).distanceTo(stage.cast[b.prop.toActor].contact.getWorldPosition(new Vector3()));
  const dTail=pos(d,1),pocket=stage.cast[d.prop.toActor].body.localToWorld(new Vector3(.13,.43,.02));
  const recovered=validate(JSON.parse(JSON.stringify(p))),restored=recovered.shots.find(v=>v.id===d.id);
  stage.at(recovered,restored,1,true);if(stage.prop.position.distanceTo(dTail)>.0001)throw Error('关闭重开丢失落袋位置');
  const aEnd=pos(a,1),bStart=pos(b,0),bNext=pos(b,1/(b.frames-1));
  const pixel=(s,t)=>{const q=pos(s,t).project(stage.cam);return {onCamera:Math.abs(q.x)<=1&&Math.abs(q.y)<=1&&Math.abs(q.z)<=1,xy:[q.x,q.y].map(v=>+v.toFixed(2))};};
  const checked={kinds:shots.map(s=>s.prop?.airMotion?.kind||null),rest:shots.map(s=>s.prop?.restOn||null),
   gapProp:gap.prop?.name||null,local,pocket:dTail.distanceTo(pocket),cutMeters:aEnd.distanceTo(bStart),nextMeters:bStart.distanceTo(bNext),
   frameNumbers:[a,b,c,d].map(s=>Math.round(s.prop.airMotion.at*(s.frames-1))),flightProgress:bStart.distanceTo(pos(b,b.prop.airMotion.at)),
   sameFlight:JSON.stringify(a.prop.airMotion.start)===JSON.stringify(b.prop.airMotion.start)&&JSON.stringify(a.prop.airMotion.end)===JSON.stringify(b.prop.airMotion.end),
   rendered:[a,b,c,d].map(s=>pixel(s,s.prop.airMotion.at))};
  stage.dispose();return checked;
 };`},bundle:true,write:false});
 const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});try{
 const page=await browser.newPage();await page.addScriptTag({content:b.outputFiles[0].text});
 const v=await page.evaluate(p=>window.run(p),process.argv[2]?JSON.parse(fs.readFileSync(process.argv[2])):null);
 assert.deepEqual(v.kinds,['release','catch','release',null,'catch']);assert.ok(v.rest.every(x=>!x));assert.equal(v.gapProp,null);
 assert.ok(v.rendered.every(q=>q.onCamera));assert.ok(v.sameFlight&&v.local<1e-6&&v.pocket<1e-6&&v.flightProgress>.001);assert.ok(Math.abs(v.cutMeters-v.nextMeters)<.05);
 console.log('通过抛接、滑行归属与逐帧渲染',JSON.stringify(v));}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
