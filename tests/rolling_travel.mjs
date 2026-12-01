import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
const root=new URL('../程序/',import.meta.url),require=createRequire(new URL('package.json',root));
const {outputFiles}=await require('esbuild').build({stdin:{resolveDir:fileURLToPath(root),contents:"export {conform,motion} from './motion.js';"},bundle:true,platform:'node',format:'esm',write:false});
const {conform,motion}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
const role={id:'stone',name:'阿砾',profile:'幻想',height:.9,float:false};
function spec(id,scene,event,meters,planned){
 return {id,scene,frames:48,dialogue:[],events:[],directorCard:{seconds:2,screen:{subject:role.name,change:event,revealAt:0},previs:{motions:[
 {object:role.name,mode:'现实',distanceM:planned,startSeconds:0,durationSeconds:2}]}},actions:[{actor:role.id,action:'走',start:[0,0,0],end:[0,meters,0],speed:1}]};
}
const p={fps:24,script:'阿砾缩成一颗球，沿山路滚到河边。',roles:[role],sets:[],shots:[
 spec('initial','坡顶','阿砾缩成球。',0,0),spec('pass','半山','球从镜头旁滚过。',10,10),
 spec('short','岸边','阿砾经过树根。',.8,20)]};
const manual=structuredClone(p);
conform(p,{bindDirectorWindows:true});
const pass=p.shots[1],runner=pass.actions[0],leg=motion(p,pass,runner);
assert.equal(pass.frames,48);assert.equal(leg.entry,5);assert.equal(leg.exit,5);assert.equal(leg.peak,5);
assert(Math.abs(leg.at(.5).position[2]-5)<1e-6);
const miss=p.shots[2].actions[0];assert.deepEqual([miss.rollingTravel.state,miss.rollingTravel.actualM,miss.rollingTravel.expectedM],['distance-mismatch',.8,20]);assert.equal(miss.end[1],.8);
// 手调速度和锁表演都优先，同场改一条镜头也不能连带改写当前工程其他人的体态。
runner.targetMps=1;assert.equal(motion(p,pass,runner).cap,1);
manual.shots[1].repairLocks={acting:true};conform(manual,{bindDirectorWindows:true});
assert(!manual.shots[1].actions[0].rollingTravel);
const single=structuredClone(manual);delete single.shots[0].actions[0].ballForm;
conform(single,{bindDirectorWindows:true,onlyShot:single.shots[1]});assert(!single.shots[0].actions[0].ballForm);
console.log('真实米制滚速、错距留证、手调和单镜隔离通过');
