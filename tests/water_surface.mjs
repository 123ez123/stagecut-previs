import assert from 'node:assert/strict';
import {stageWaterSurfaces} from '../程序/water-surface.js';
import {buildSilhouette,silhouetteBounds} from '../程序/silhouettes.js';
const water={id:'water',name:'船台外河面',kind:'其他',x:0,z:2,y:0,w:.6,h:.6,d:.6,yaw:0,scale:1};
const pier={id:'dock',name:'木栈桥',kind:'平台',x:0,z:-2,y:0,w:3,h:.6,d:4,yaw:0,scale:1};
const project={sets:[{id:'s',assets:[],blocks:[pier,water]}],roles:[{id:'v',name:'渡船',profile:'幻想',rule:'Y以水面为零点，原点在船尾。'}],
 shots:[{scene:'s',directorCard:{blocking:'小船正在离岸。'},actions:[{actor:'v',start:[0,1,0],end:[0,5,0]}]}]};
for(const override of [{color:'#5c6a00'},{whitebox:[{}]},{yaw:30},{h:2},{scope:'shot'},{x:0,z:-1}]){
 const p=structuredClone(project);Object.assign(p.sets[0].blocks[1],override);assert.deepEqual(stageWaterSurfaces(p),[]);
}
const locked=structuredClone(project);locked.shots[0].repairLocks={camera:true};assert.deepEqual(stageWaterSurfaces(locked),[]);
const bare=structuredClone(project);bare.shots[0].directorCard={blocking:'仓内两人对话'};assert.deepEqual(stageWaterSurfaces(bare),[]);
const old=structuredClone(pier);assert.deepEqual(stageWaterSurfaces(project),['water']);assert.deepEqual(pier,old);
assert.equal(water.z-water.d/2,0);assert(water.z+water.d/2>5);assert.equal(water.y+water.h,0);assert.equal(project.roles[0].silhouette,'ferry');
assert.deepEqual(stageWaterSurfaces(project),[]);
const hull=silhouetteBounds(buildSilhouette('ferry','#888888').group);
assert(Math.abs(hull.min.z)<.001);assert(hull.max.z>2);assert.equal(hull.max.y,1);
console.log('水域边界、指定水平面、船尾基点、锁定、作者材质和自定义模型均通过。');
