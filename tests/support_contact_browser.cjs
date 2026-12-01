// 车轮的按下、向另一侧越板、切回现在，用浏览器的真实舞台取样；前镜有意挡住车轮时不能抢先换机位。
const path=require('node:path'),assert=require('node:assert/strict');
const {build}=require('../程序/node_modules/esbuild'),{chromium}=require('../desktop/node_modules/playwright');
(async()=>{
 const app=path.resolve(__dirname,'../程序');
 const js=await build({stdin:{resolveDir:app,contents:`
 import {fitMovingCover} from './moving-cover.js';import {Stage} from './stage.js';import {stageSupportContacts,fitContactReveal,supportSurfaceGap} from './support-contact.js';
 import {inferredTimeCut} from './director-time.js';import {bridgeCuts} from './continuity.js';import {Vector3} from 'three';import {fixturePose} from './fixture-motion.js';import sample from './sample.json';
 window.trial=async()=>{
  const p=structuredClone(sample),template=p.shots[0],area={id:'仓库',name:'拆卸场',kind:'empty',blocks:[],assets:[]};
  const board={id:'bridge',name:'卸货桥板',kind:'平台',x:0,y:0,z:0,yaw:0,w:2,d:2,h:.14,scale:1,source:'矿车压下卸货桥板。小鹿顺着桥板通过。'};
  p.roles=[{id:'car',name:'矿车（含车载货物）',height:1,profile:'幻想',float:false,color:'#efb044'},{id:'runner',name:'小鹿',height:.86,profile:'幻想',float:false,color:'#3973b7'},{id:'driver',name:'司机',height:1.7,profile:'人',float:false,color:'#28a28f'}];p.sets=[area];area.blocks.push(board);
  function shot(id,hidden){
   const s={...structuredClone(template),id,scene:area.id,frames:60,prop:null,dialogue:[],events:[],move:'固定',lens:'中景',scale:'中景',focus:'runner',directorCamera:true};
   s.cameras=[0,1].map(()=>({eye:[0,2,120],aim:[0,.5,0],fov:40}));
   s.actions=[{actor:'car',action:'走',start:[-.95,.8,90],end:[.55,.8,90],speed:1},{actor:'runner',action:'走',start:[-.26,-.7,0],end:[.7,2.8,0],speed:1},{actor:'driver',action:'走',start:[-1.8,.8,90],end:[-.3,.8,90],speed:1}];
   s.directorCard={framing:'MS',entry:hidden?'看向出口。':'首帧回到先前被货厢遮挡的一刻。',carry:hidden?'反应后见来路。':'切回当下。',screen:{actor:'',subject:hidden?'货厢外侧':'矿车车轮、桥板受压端和小鹿过板的接缝',change:hidden?'货厢把小鹿完全挡住':'车轮压出斜面，经过者跨过板面',revealAt:1.4,readFor:.55},previs:{motions:[{object:'卸货桥板',mode:'现实',startSeconds:.2,durationSeconds:.35,distanceM:.18}]}};
   return s;
  }
  const hidden=shot('B02',true),replay=shot('B05',false),live=shot('B08',true);p.shots=[hidden,replay,live];
  hidden.actions[1].start=[0,5,180];hidden.actions[1].end=[0,4,180];live.actions[1].start=[0,4,180];
  replay.supportContacts=[{phase:'揭示落点',support:board.id,load:'driver',traveller:'runner',at:.6}];
  const expected=[...replay.actions[1].start];bridgeCuts(p);if(!replay.jumpCut||!live.jumpCut||expected.join()!==replay.actions[1].start.join())throw Error('插叙剪点被黏回连续时间');
  stageSupportContacts(p);
  const stage=new Stage(document.createElement('div'),{offscreen:true});stage.resize(640,360);stage.prepare(p,replay);await stage.ready;
  const hiddenCam=JSON.stringify(hidden.cameras),fixed=fitContactReveal(p,replay,stage),row=replay.supportContactChecks[0];
  if(fitContactReveal(p,hidden,stage)||hiddenCam!==JSON.stringify(hidden.cameras))throw Error('前面有意遮住的镜头被改变');
  const gaps=[row.touchFrame,row.pressureFrame].map(f=>{
    const t=f/(replay.frames-1);stage.at(p,replay,t,false);
    const carrier=stage.motionCarriers.get('car');let wheel;carrier.traverse(n=>{if(n.userData.supportWheel)wheel=n;});
    return supportSurfaceGap(board,wheel.localToWorld(new Vector3(0,-1,0)),fixturePose(replay.fixtureKeys[board.id],t));});
  // 同一条矿车轨穿过取景线，开头须能看见小鹿，收尾须由矿车自身挡住；拿移到画外蒙混过关会失败。
  const cover=shot('C03',true);
  cover.directorCard.screen={change:'矿车逐渐挡住小鹿',revealAt:1.9};
  cover.focus='runner';cover.actions[0].start=[-2,1,90];cover.actions[0].end=[0,1,90];
  cover.actions[1].start=[0,-.5,0];cover.actions[1].end=[0,-.5,0];
  cover.actions[2].start=[8,8,0];cover.actions[2].end=[8,8,0];
  cover.cameras=[0,1].map(()=>({eye:[0,1.4,4],aim:[0,.48,-.5],fov:32}));
  p.shots=[cover,replay];stage.prepare(p,cover);await stage.ready;
  const matched=fitMovingCover(p,cover,stage);
  const covered=[.1,1].map(t=>{stage.at(p,cover,t,false);return !stage.project('runner',.66).visible||stage.occluded('runner');});
  stage.r.dispose();stage.r.forceContextLoss();return {matched,covered,fixed,readable:row.readable,phase:row.phase,load:row.load,gaps,negative:inferredTimeCut({entry:'人物回头看向先前进来的门。'})};
 };`},bundle:true,write:false});
 const b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
 try{const pg=await b.newPage();await pg.addScriptTag({content:js.outputFiles[0].text});const r=await pg.evaluate(()=>trial());console.log(r);assert(r.matched);assert.deepEqual(r.covered,[false,true]);assert(r.fixed&&r.readable&&!r.negative);assert.equal(r.load,'car');assert.equal(r.phase,'受压通行');assert(r.gaps.every(g=>g<.055));}finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
