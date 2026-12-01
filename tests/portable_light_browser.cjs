// 在真实浏览器按打乱的帧序取样，核对容器落点、启动帧和跨镜手灯的位置。
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const app=path.resolve(__dirname,'../程序'),{build}=require(path.join(app,'node_modules/esbuild'));
const {chromium}=require('../desktop/node_modules/playwright');
(async()=>{
 const bundle=await build({stdin:{resolveDir:app,contents:`
 import {Stage} from './stage.js';import {isolateExportShot} from './export-shot.js';import sample from './sample.json';
 window.check=async(p)=>{
 const native=!!p;
 if(!native){
  p=structuredClone(sample);const first=p.shots[0],owner=first.focus;
  const fixture=(id,name,x)=>({id,name,x,y:0,z:1.3,scale:1,w:.3,h:.4,d:.25,yaw:0,kind:'其他'});
  p.sets.find(v=>v.id===first.scene).blocks=[fixture('box','源盒',0),fixture('lamp','灯体',.4)];
  p.shots=[0,1].map(i=>({...structuredClone(first),id:'T'+i,frames:96,events:[],actions:[{actor:owner,speed:1,action:'停留',start:[0,0,0],end:[0,0,0]}],prop:{name:i?'灯体':'零件',fromActor:owner,toActor:owner,shape:'盒子',at:.16}}));
  p.shots[0].events=[{target:'源盒',kind:'取物',at:.16,forProp:true},{target:'灯体',kind:'放下',at:.6,forProp:true}];
 }
 const idx=native?5:0,s=p.shots[idx],after=p.shots[idx+1],blocks=p.sets.find(x=>x.id===s.scene).blocks;
 const name=after.prop.name,lamp=blocks.find(f=>f.name===name);lamp.signal=true;lamp.warmLight=true;
 s.events.push({target:name,kind:'亮黄灯',at:.68});
 const one=structuredClone(p);isolateExportShot(one,idx+1);
 const stage=new Stage(document.createElement('div'),{offscreen:true});stage.resize(400,225);
 try{
  async function read(q,shot,t){stage.prepare(q,shot);await stage.ready;stage.at(q,shot,t,true);const n=stage.set.children.find(m=>m.userData.label===name);return {xyz:stage.prop.position.toArray(),amber:n.visible&&n.userData.lamps.amber.visible,held:!!(stage.handLamp?.visible&&stage.prop.visible),miss:stage.prop.userData.unfinishedTransfer};}
  return {end:await read(p,s,1),start:await read(p,s,.01),dark:await read(p,s,.675),light:await read(p,s,.68),next:await read(p,after,0),alone:await read(one,one.shots[0],0)};
 }finally{stage.dispose();}
 };`},bundle:true,write:false});
 const br=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
 try{const pg=await br.newPage();await pg.addScriptTag({content:bundle.outputFiles[0].text});
  const input=process.argv[2]?JSON.parse(fs.readFileSync(process.argv[2])):null;
  const r=await pg.evaluate(p=>window.check(p),input);assert(!r.dark.amber&&r.light.amber&&r.end.amber);assert(r.next.held&&!r.next.amber);assert.deepEqual(r.next,r.alone);assert(!r.end.miss);
  const distance=Math.hypot(...r.start.xyz.map((x,i)=>x-r.end.xyz[i]));assert(distance>.03&&distance<1.5);
  console.log(JSON.stringify({开始:r.start.xyz,落位:r.end.xyz,实际位移米:distance,暗转暖:true,手持单镜继承:true}));
 }finally{await br.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
