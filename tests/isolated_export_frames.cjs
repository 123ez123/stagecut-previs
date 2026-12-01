// 在真实 Chromium 中比较整集、单镜交付、生成镜头包及 JSON 重开所使用的原始画面。
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const app=path.resolve(__dirname,'../程序');
const {build}=require(path.join(app,'node_modules/esbuild'));
const {chromium}=require('../desktop/node_modules/playwright');
(async()=>{
 const script=await build({stdin:{resolveDir:app,contents:`
 import {Stage} from './stage.js';
 import {isolateExportShot} from './export-shot.js';
 import {validate} from './qa.js';
 import sample from './sample.json';
 window.run=async(input)=>{
  const p=input||structuredClone(sample);
  if(!input){
   const s=p.shots[0],scene=p.sets.find(v=>v.id===s.scene),r=p.roles[0];
   r.profile='赛车';scene.name='封闭测试场';scene.blocks=[{id:'deck',name:'压板',kind:'平台',x:0,y:0,z:0,w:2,h:.25,d:2,yaw:0,scale:1,color:'#2f85b0'}];
   p.shots=['A','B','C'].map((id,i)=>({...structuredClone(s),id,frames:48,actions:[{actor:r.id,action:'跑',speed:1,start:[(i-1)*14,0,90],end:[i*14,0,90]}],focus:r.id}));
   p.shots[0].fixtureKeys={deck:[[1,0,-.18,0,-30,0,0]]};p.shots[0].fixtureCarry=['deck'];
   p.shots[0].dialogue=[{speaker:r.name,text:'越过剪点的一句',frame:46,samples:10000,clip:'test.wav'}];
  }
  const index=input?p.shots.findIndex(s=>s.id==='S013'):1;
  const one=structuredClone(p);isolateExportShot(one,index);
  const pack=JSON.parse(JSON.stringify(one));pack.generationPack={includeDialogue:false};
  const reopened=validate(JSON.parse(JSON.stringify(one))),states=[p,one,pack,reopened];
  const stage=new Stage(document.createElement('div'),{offscreen:true});stage.resize(480,270);
  try{
   const results=[];
   for(const q of states){
    const s=q===p?q.shots[index]:q.shots[0];stage.prepare(q,s);await stage.ready;
    const rows=[];
    for(const t of [0,.5,1]){
     stage.at(q,s,t);
     const bytes=await (await stage.jpg()).arrayBuffer();
     const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).join('.');
     const f=stage.set.children.find(o=>o.userData.fixture===(input?'fixture-9':'deck'));
     rows.push({digest,deck:f.rotation.x,road:!!stage.set.getObjectByName('赛道路面'),wheel:stage.cast[s.focus]?.axles?.children[0]?.getObjectByName('hub')?.rotation.x});
    }
    results.push(rows);
   }
   return {results,count:one.shots.length,voice:one.shots[0].dialogue?.map(d=>[d.frame,d.trimHead]),neighborsHaveAudio:one.visualNeighbors.before.some(s=>s.dialogue)};
  }finally{stage.dispose();}
 };`},bundle:true,write:false});
 const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
 try{
  const page=await browser.newPage();await page.route('http://localhost/',route=>route.fulfill({body:'<p></p>',contentType:'text/html'}));await page.goto('http://localhost/');
  await page.addScriptTag({content:script.outputFiles[0].text});
  const input=process.argv[2]?JSON.parse(fs.readFileSync(process.argv[2],'utf8')):null;
  const result=await page.evaluate(p=>window.run(p),input),[whole,...singles]=result.results;
  assert.equal(result.count,1);assert.equal(result.neighborsHaveAudio,false);
  assert.ok(whole.every(r=>Math.abs(r.deck)>.4),'必须取到上镜的倾角');
  if(!input){assert.ok(whole.every(r=>r.road));assert.ok(Math.abs(whole[0].wheel)>.1);assert.deepEqual(result.voice,[[0,2]]);}
  for(const frames of singles)assert.deepEqual(frames,whole);
  console.log('通过：整集、单镜、生成包及重开后三帧 JPEG 字节一致；木板俯仰',whole[0].deck,'弧度。');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
