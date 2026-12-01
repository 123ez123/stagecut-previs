// 真正建立 Three.js 布景并截取像素，复现“导演单通过，画面却只剩墙”的问题。
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const app=path.resolve(__dirname,'../程序');
const {chromium}=require('../desktop/node_modules/playwright');
const {build}=require('../程序/node_modules/esbuild');
(async()=>{
 const bundle=await build({stdin:{resolveDir:app,contents:`
  import {Stage} from './stage.js';import {coverage} from './coverage.js';import {inspect} from './qa.js';
  import sample from './sample.json';
  import {occupiedVenues,openVenue} from './occupied-venue.js';
  import {missingInsertPart} from './framing-target.js';
  window.trial=async (mode)=>{
   const p=structuredClone(sample),s=p.shots[0],r=p.roles[0],b=p.roles[1];
   p.shots=[s];p.sets=[{id:s.scene,name:'坡顶照相亭',kind:'empty',assets:[],blocks:[]}];p.roles=[r,b];r.color='#d02e25';b.color='#2866dd';
   const wall={id:'wall',kind:'墙',name:'亭壁',w:8,h:5,d:.25,scale:1,x:0,y:0,z:2,yaw:0,color:'#888888'};
   if(mode!=='远景')p.sets[0].blocks.push(wall);
   s.frames=48;s.move='固定';s.lens='双人';s.scale='中景';s.focus=r.id;s.prop=null;s.events=[];s.dialogue=[];
   s.actions=p.roles.map((r,i)=>({actor:r.id,action:'停留',start:[i*.9,0,0],end:[i*.9,0,0],speed:1}));
   const c={eye:[0,1.1,mode==='远景'?110:3.1],aim:[0,1.1,0],fov:42};
   s.cameras=[c,structuredClone(c)];s.directorCamera=true;
   const title=r.name+'与'+b.name;
   s.directorCard={framing:mode==='远景'?'WS':'TWO_SHOT',screen:{actor:r.name,subject:title,change:mode==='故意遮挡'?'亭壁遮住两人':'两人互看',revealAt:0,readFor:1.7}};
   if(mode==='锁定')s.repairLocks={camera:true};
   const stage=new Stage(document.createElement('div'),{offscreen:true});stage.resize(512,288);stage.prepare(p,s);await stage.ready;
   function snap(){
    stage.at(p,s,.5,true);
    const canvas=document.createElement('canvas');canvas.width=512;canvas.height=288;
    const g=canvas.getContext('2d');g.drawImage(stage.r.domElement,0,0);
    const data=g.getImageData(0,0,512,288).data;let red=0,blue=0;
    for(let i=0;i<data.length;i+=4){if(data[i]>data[i+1]*1.5&&data[i]>data[i+2]*1.4)red++;if(data[i+2]>data[i]*1.55&&data[i+2]>data[i+1]*1.18)blue++;}
    return {red,blue,image:canvas.toDataURL('image/png')};
   }
   const before=snap(),cameraBefore=JSON.stringify(s.cameras);
   const detail={...s,directorCard:{framing:'ECU',screen:{actor:r.name,subject:'脚爪扣进板缝'}}};
   if(!missingInsertPart(p,detail)||missingInsertPart(p,{...detail,closeupProps:[{id:'foot',kind:'脚',name:'左脚'}]}))throw Error('局部模型检查错误');
   const seam={...detail,closeupProps:[{id:'floor',kind:'地面',name:'光脚扣住的两板接缝'}]};
   if(!missingInsertPart(p,seam))throw Error('地面描述不能充当脚部简模');
   const venue={...p.sets[0],blocks:[{id:'house',kind:'楼体',name:'照相亭主体',w:10,h:9,d:8,scale:1,x:0,y:0,z:0,yaw:0,source:'照相亭'}]};
   const spec={scene:venue.name,name:'照相亭主体',kind:'楼体',sizeMeters:[],x:0,z:0,yaw:0,source:'照相亭'};
   const input={...p,planDraft:{outline:{fixtures:[spec]}}};
   if(occupiedVenues(input,venue).length!==1)throw Error('未发现演员在实心楼内');
   for(const edited of [{x:20},{w:8},{name:'街边楼房'}])if(occupiedVenues(input,{...venue,blocks:[{...venue.blocks[0],...edited}]}).length)throw Error('改动了导演未指定的楼体');
   if(occupiedVenues({...input,shots:[]},venue).length)throw Error('空建筑被改动');
   spec.sizeMeters=[10,9,8];if(occupiedVenues(input,venue).length)throw Error('覆盖了明确给定的尺寸');
   openVenue(venue.blocks[0]);if(venue.blocks[0].whitebox.length!==5||occupiedVenues(input,venue).length)throw Error('场地重复转换');
   const reviewBefore=inspect(p,stage).filter(r=>r.code==='actor-window-unreadable').length;
   const report=await coverage(p,stage,{firstRehearsal:true});const after=snap();
   const reviewAfter=inspect(p,stage).filter(r=>r.code==='actor-window-unreadable').length;
   stage.r.dispose();stage.r.forceContextLoss();
   return {before,after,report,changed:cameraBefore!==JSON.stringify(s.cameras),reviewBefore,reviewAfter};
  };`},bundle:true,write:false});
 const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
 try{
  const page=await browser.newPage();await page.setContent('<body></body>');await page.addScriptTag({content:bundle.outputFiles[0].text});
  for(const mode of ['双人遮挡','远景','锁定','故意遮挡']){
   const v=await page.evaluate(mode=>window.trial(mode),mode);
   for(const label of ['before','after']){
    if(process.env.STAGECUT_QA_ARTIFACTS){const dir=process.env.STAGECUT_QA_ARTIFACTS;fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,mode+'-'+label+'.png'),Buffer.from(v[label].image.split(',')[1],'base64'));}
    delete v[label].image;
   }
   console.log(mode,JSON.stringify(v));
   if(mode==='双人遮挡'||mode==='远景'){
    assert.equal(v.reviewBefore,1);assert.equal(v.reviewAfter,0);assert.equal(v.changed,true);
    assert(v.after.red>100&&v.after.blue>100,'两个演员的表面都应在实际输出里可辨');
   }else {assert.equal(v.changed,false);assert.equal(v.reviewAfter,mode==='锁定'?1:0);}
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
