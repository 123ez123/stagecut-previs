import assert from 'node:assert/strict';
import {dimensions,buildProductionReport,reviewVersion} from '../程序/production-review.js';
const checks=Object.fromEntries(Object.keys(dimensions).map(k=>[k,{status:'通过',evidence:'镜内帧已逐项检查'}]));
const p={shots:[{id:'A',name:'推门',frames:48}],visualReview:{version:reviewVersion,rows:[{id:'A',checks}]}},clear={frames:48,rows:[],uncovered:[]};
const metered=()=>({issues:[],readings:[]});
let review=(issues=[],c=clear,measure=metered)=>buildProductionReport(p,issues,c,measure);
assert.ok(review().accepted);
assert.ok(!review([],null).accepted);
assert.ok(!review([],{...clear,uncovered:['未采样模型']}).accepted);
p.visualReview.stale=true;assert.equal(review().open,6);delete p.visualReview.stale;
p.visualReview.version=1;assert.equal(review().open,6);p.visualReview.version=reviewVersion;
let rows=[{id:'A',level:'遮挡',msg:'杯子被手遮住'}];
let report=review(rows);assert.equal(report.open,1);assert.equal(report.shots[0].findings[0].area,'occlusion');
p.reviewSignoffs={[report.shots[0].findings[0].key]:'第12帧遮杯口、下一帧露出，是刻意延迟揭示。'};
assert.ok(review(rows).accepted);
assert.ok(!review([{...rows[0],severity:'repair'}]).accepted);
assert.ok(!review([],clear,()=>({issues:[{severity:'repair',object:'杯',message:'坐标异常'}],readings:[]})).accepted);
console.log('通过：旧审核、六项缺证、未查穿模及严重问题不会产生已验收结果；有依据的局部遮挡可签核。');

const long={fps:24,shots:[{id:'B',name:'顺流而下',frames:240,actions:[]}]};
const afloat=()=>({issues:[],readings:[{object:'木筏',meters:12,meanMps:1.2}]});
const inspectLong=()=>buildProductionReport(long,[],null,afloat).shots[0].findings.filter(f=>f.text.includes('连看路标'));
assert.equal(inspectLong().length,1);
long.shots[0].dialogue=[{text:'沿途说话',frame:20,samples:400000}];
assert.equal(inspectLong().length,0);

// 同样两米、相同镜长，提早停稳不应被“全镜均速相同”掩盖。
const {frameMeter}=await import('../程序/metric-samples.js');
const meter=(frames,fn,skip=()=>false)=>{
 const samples=frameMeter(24);
 for(let f=0;f<frames;f++)if(!skip(f))samples.add(f,[fn(f),0,0]);
 return samples.reading();
};
const row=(startSeconds,durationSeconds,distanceM=2)=>({object:'小推车',mode:'现实',startSeconds,durationSeconds,distanceM});
const cart={actor:'cart',action:'走'};
const stage={fps:24,roles:[{id:'cart',name:'小推车'}],shots:[{id:'C',name:'走廊',frames:97,actions:[cart],directorCard:{previs:{motions:[row(0,3.5)]}}}]};
const take=(sample,kind='角色',copies=1)=>buildProductionReport(stage,[],null,()=>({issues:[],readings:Array(copies).fill({object:'小推车',kind,...sample})})).shots[0].findings.filter(f=>f.text.includes('逐帧实测'));
const early=meter(97,f=>Math.min(f,48)/24);
assert.equal(early.stationarySeconds,2);assert.equal(early.meanMps,.5);assert.equal(early.movingMeanMps,1);
assert.ok(take(early)[0].text.includes('3.50 秒'));assert.ok(take(early)[0].text.includes('2.00 秒'));
const exact=meter(97,f=>Math.min(f,84)/42);assert.deepEqual(take(exact),[]);
const late=meter(97,f=>Math.min(48,Math.max(0,f-24))/24);
assert.equal(late.firstActiveFrame,24);assert.equal(late.lastActiveFrame,72);assert.ok(take(late).length);
const paused=meter(97,f=>Math.min(f,24)/24+Math.min(24,Math.max(0,f-48))/24);
assert.equal(paused.activeSegments,2);assert.deepEqual(take(paused),[]);
const reverse=meter(97,f=>f<=24?f/24:Math.max(0,2-f/24));assert.equal(reverse.reversals,1);assert.deepEqual(take(reverse),[]);
assert.deepEqual(take(meter(97,f=>f/24,f=>f===10)),[]);
assert.deepEqual(take(early,'随载具'),[]);assert.deepEqual(take(early,'道具·世界轨迹'),[]);
assert.deepEqual(take(early,'角色',2),[]);
stage.shots[0].directorCard.previs.motions=[row(0,1,1),row(2,1,1)];assert.deepEqual(take(early),[]);
stage.shots[0].directorCard.previs.motions=[{...row(0,3.5),mode:'特殊'}];assert.deepEqual(take(early),[]);
stage.shots[0].directorCard.previs.motions=[row(0,3.5)];stage.shots[0].takeWindows={};assert.deepEqual(take(early),[]);
console.log('通过：等距离、等全镜均速仍发现起动和停稳偏差；排除多段、往返、采样缺口、附着物、重名、特殊运动及子剪镜头');

// 特殊速度只免除现实限速，不能令镜头里必须有的实体自动消失。
const {missingPropMotions}=await import('../程序/motion-representation.js');
const placedProp={id:'S009',scene:'canal',prop:{name:'彩色糖纸船'}};
const absent={id:'S011',scene:'canal',directorCard:{previs:{motions:[
 {object:'彩色糖纸船',mode:'特殊',distanceM:1.75,durationSeconds:4.25},
 {object:'彩色糖纸船',mode:'现实',distanceM:.23,durationSeconds:.75},
 {object:'星河',mode:'特殊',distanceM:3,durationSeconds:1}
]}}};
const example={shots:[placedProp,absent],sets:[{id:'canal'}]};
assert.equal(missingPropMotions(example,absent).length,1);
assert.match(missingPropMotions(example,absent)[0],/彩色糖纸船/);
assert.deepEqual(missingPropMotions(example,{...absent,scene:'别的场次'}),[]);
assert.deepEqual(missingPropMotions(example,{...absent,prop:placedProp.prop}),[]);
assert.deepEqual(missingPropMotions({...example,sets:[{id:'canal',blocks:[{name:'彩色糖纸船（白模）'}]}]},absent),[]);
