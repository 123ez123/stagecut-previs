// 缓缓推车：拍摄必须落实导演写下的 3.5 秒，用实拍帧核对时间与距离。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const program=new URL('../程序/',import.meta.url),require=createRequire(new URL('package.json',program));
const built=await require('esbuild').build({stdin:{contents:"export {motion,conform} from './motion.js';export {guardRevision} from './repair-history.js';",resolveDir:fileURLToPath(program)},bundle:true,platform:'node',format:'esm',write:false});
const {motion,conform,guardRevision}=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].contents).toString('base64'));

function hallway(){
 const make=actor=>({actor,action:'走',speed:1,start:[0,0,0],end:[0,2,0]});
 const roles=['阿禾','小推车'].map((name,i)=>({name,id:'r'+i,profile:'人',float:false,height:1.6}));
 const motions=roles.map(r=>({object:r.name,mode:'现实',distanceM:2,startSeconds:0,durationSeconds:3.5}));
 return {roles,shots:[{frames:96,actions:roles.map(r=>make(r.id)),directorCard:{seconds:4,previs:{motions}}}]};
}
function plans(p){
 const s=p.shots[0];return s.actions.map(a=>motion(p,s,a));
}
function assertPush(p){
 conform(p,{recordInitial:true,bindDirectorWindows:true});
 const s=p.shots[0],both=plans(p);
 for(const plan of both){
  assert.equal(plan.time,3.5);assert.equal(plan.begin,0);
  let last=plan.frameAt(0);
  for(let f=1;f<s.frames;f++){
   const next=plan.frameAt(f/(s.frames-1));
   assert(Math.abs(next.speed-last.speed)<=plan.acc/24+.00001);
   if(f<=84)assert(next.fraction>last.fraction,'抵达之前须持续移动');
   else assert.equal(next.speed,0);
   last=next;
  }
  assert(Math.abs(plan.frameAt(84/(s.frames-1)).fraction-1)<1e-6);
 }
 return both;
}
if(process.argv[2]){const saved=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));assertPush(saved.data||saved);}

let p=hallway();
// 原版工程重新打开不会自动重排，用户选择按导演单重新拍摄才绑定时间窗。
conform(p,{recordInitial:true});assert.equal(p.shots[0].actions[0].directorMotion,undefined);assert(plans(p)[0].time<2.1);
assertPush(p);
const reopened=JSON.parse(JSON.stringify(p));conform(reopened,{recordInitial:true});assert.equal(plans(reopened)[0].time,3.5);
p.shots[0].actions[0].speed=2;assert(plans(p)[0].time<2);assert.equal(plans(p)[1].time,3.5);
p.shots[0].actions[0].speed=1;p.shots[0].frames=144;assert(plans(p)[0].time<2.1);
p=hallway();p.shots[0].directorCard.previs.motions[0].startSeconds=.25;
conform(p,{recordInitial:true,bindDirectorWindows:true});assert.equal(plans(p)[0].begin,.25);assert.equal(plans(p)[0].time,3.5);
p.shots[0].actions[0].action='跑';assert.equal(plans(p)[0].begin,0);
p=hallway();p.shots[0].directorCard.previs.motions[0].durationSeconds=.1;
conform(p,{recordInitial:true,bindDirectorWindows:true});assert(plans(p)[0].time>1.9);
p=hallway();p.shots[0].frames=720;p.shots[0].directorCard.seconds=30;p.shots[0].directorCard.previs.motions[0].durationSeconds=29;
conform(p,{recordInitial:true,bindDirectorWindows:true});assert(plans(p)[0].time<2.1);
p=hallway();p.shots[0].directorCard.previs.motions.push({...p.shots[0].directorCard.previs.motions[0]});
conform(p,{recordInitial:true,bindDirectorWindows:true});assert.equal(p.shots[0].actions[0].directorMotion,undefined);
console.log('通过：推车逐帧持续3.5秒，手调、改剪点、多段与不可达时间均保留原运动规则。');

// 单镜重拍可以参照前后场，不得以一次重排改写旁边一个故意极短的镜头。
p=hallway();const neighbor=structuredClone(p.shots[0]);neighbor.frames=1;neighbor.id='已有剪点';p.shots.push(neighbor);
const before=JSON.stringify(neighbor);
conform(p,{onlyShot:p.shots[0],bindDirectorWindows:true});assert.equal(plans(p)[0].time,3.5);assert.equal(JSON.stringify(neighbor),before);
const original=p.shots[0],proposal=structuredClone(original);
original.frames=110;original.actions[0].speed=1.7;original.actions[0].targetMps=.9;
proposal.frames=142;proposal.actions[0].start[0]=2;proposal.actions[0].speed=.8;proposal.cameras=[{eye:[1,2,3]}];
const cameraOnly=guardRevision(original,proposal,{acting:false});
assert.deepEqual(cameraOnly.actions,original.actions);assert.equal(cameraOnly.frames,110);assert.deepEqual(cameraOnly.cameras,proposal.cameras);
const staging=guardRevision(original,proposal,{acting:true,timing:false});
assert.equal(staging.actions[0].start[0],2);assert.equal(staging.actions[0].speed,1.7);assert.equal(staging.actions[0].targetMps,.9);assert.equal(staging.frames,110);
const newTiming=guardRevision(original,proposal,{acting:true,timing:true});assert.equal(newTiming.frames,142);assert.equal(newTiming.actions[0].speed,.8);
original.actions[0].takeTiming={source:.2,play:.8};original.actions[0].takeKeys=[[0,0],[1,1]];
assert.throws(()=>guardRevision(original,proposal,{acting:true,timing:false}),/速度曲线/);
original.repairLocks={acting:true};const locked=guardRevision(original,proposal,{acting:true,timing:true});assert.deepEqual(locked.actions,original.actions);assert.equal(locked.frames,110);
console.log('通过：仅新插镜绑定，邻镜1帧剪点不变；纯摄影、原速与锁定表演独立受保护。');
