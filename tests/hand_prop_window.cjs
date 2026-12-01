// 在真实 WebGL 画面切换道具网格，计算道具实际改变的像素，独立于排演器的射线判断。
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const app=path.resolve(__dirname,'../程序'),{build}=require(path.join(app,'node_modules/esbuild'));
const {chromium}=require('../desktop/node_modules/playwright');
(async()=>{
 const built=await build({stdin:{resolveDir:app,contents:`
 import {Stage} from './stage.js';import {handPropWindow,readHandProp,fitFreshHandProp} from './hand-prop-frame.js';
 import {inspect} from './qa.js';import {coverage} from './coverage.js';import sample from './sample.json';
 window.run=async(native,id)=>{
  const p=native||structuredClone(sample);
  let s=native?p.shots.find(s=>s.id===id):p.shots[0];
  if(!native){
   p.shots=[s];const who=s.focus;
   s.name='正面表链';s.lens='细节';s.scale='特写';s.move='固定';s.directorCamera=true;s.frames=48;
   s.actions=[{actor:who,action:'停留',start:[0,0,0],end:[0,0,0],speed:1}];
   s.prop={name:'怀表',shape:'环形',fromActor:who,toActor:who,at:.5};s.events=[];s.dialogue=[];
   s.directorCard={framing:'ECU',screen:{subject:'手指旁的怀表',change:'怀表被举到眼前。',revealAt:.9,readFor:.9}};
   s.cameras=[0,1].map(()=>({eye:[3.4,1.4,1],aim:[3,1,0],fov:35}));
  }
  const stage=new Stage(document.createElement('div'),{offscreen:true});stage.resize(480,270);
  const frames=handPropWindow(p,s),log=()=>[...frames].map(f=>{
   stage.at(p,s,f/(s.frames-1),true); const read=readHandProp(stage),canvas=document.createElement('canvas');canvas.width=480;canvas.height=270;
   const ctx=canvas.getContext('2d',{willReadFrequently:true});
   const pixels=()=>{ctx.drawImage(stage.r.domElement,0,0);return ctx.getImageData(0,0,480,270).data;};
   const before=pixels();stage.prop.visible=false;stage.r.render(stage.world,stage.cam);const after=pixels();let changed=0;
   for(let i=0;i<before.length;i+=4)if(Math.abs(before[i]-after[i])+Math.abs(before[i+1]-after[i+1])+Math.abs(before[i+2]-after[i+2])>8)changed++;
   return {frame:f,readable:read.readable,pixels:changed};
  });
  stage.prepare(p,s);await stage.ready;const before=log(),original=JSON.stringify(s.cameras);
  if(!native){
   const geometry=new Stage(document.createElement('div'),{offscreen:true,geometryOnly:true});geometry.resize(480,270);
   try{
    geometry.at(p,s,.5,false);
    if(readHandProp(geometry).readable||fitFreshHandProp(p,s,geometry,frames))throw Error('纯几何模式误确认实际像素');
    const warning=inspect(p,geometry).find(x=>x.code==='hand-prop-window');
    if(warning?.severity!=='review')throw Error('纯几何预审没有保留人工复看');
   }finally{geometry.dispose();}
  }
  const hidden=structuredClone(s);hidden.directorCard.previs={checks:{occlusion:'衣襟完全遮住'+s.prop.name+'。'}};
  const manual=structuredClone(s);manual.repairLocks={camera:true};
  const pov=structuredClone(s);pov.viewRig={eyes:true};
  for(const test of [manual,pov])if(fitFreshHandProp(p,test,stage,frames)||JSON.stringify(test.cameras)!==original)throw Error('改写受保护机位');
  if(handPropWindow(p,hidden))throw Error('改写刻意隐藏的道具');
  hidden.directorCard.previs.checks.occlusion='不要遮住'+s.prop.name+'。';
  if(!handPropWindow(p,hidden))throw Error('误把可见性要求当成刻意遮挡');
  const wasFlagged=inspect(p,stage).some(x=>x.id===s.id&&x.code==='hand-prop-window');
  const fresh=await coverage(p,stage,{firstRehearsal:true}),after=log();
  const flagged=inspect(p,stage).some(x=>x.id===s.id&&x.code==='hand-prop-window');
  const same=JSON.stringify(s.cameras[0])===JSON.stringify(s.cameras[1]);stage.dispose();
  return {before,after,report:fresh.filter(x=>x.id===s.id),wasFlagged,flagged,same,cameras:s.cameras};
 };`},bundle:true,write:false});
 const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
 try{const page=await browser.newPage();await page.addScriptTag({content:built.outputFiles[0].text});
  const p=process.argv[2]?JSON.parse(fs.readFileSync(process.argv[2])):null;
  const result=await page.evaluate(([p,id])=>window.run(p,id),[p,process.argv[3]]);
  console.log(JSON.stringify(result));assert.ok(result.wasFlagged&&!result.flagged&&result.same);
  assert.ok(result.report.some(x=>x.framedHandProp));assert.ok(result.after.every(x=>x.readable&&x.pixels>=18));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
