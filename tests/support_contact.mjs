import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
const root=new URL('../程序/',import.meta.url),require=createRequire(new URL('package.json',root));
const {outputFiles}=await require('esbuild').build({stdin:{resolveDir:fileURLToPath(root),contents:`
 export {stageSupportContacts,supportSurfaceGap} from './support-contact.js';
 export {fixturePose,inheritedFixture} from './fixture-motion.js'; export {Vector3} from 'three';`},bundle:true,platform:'node',format:'esm',write:false});
const {stageSupportContacts,supportSurfaceGap,fixturePose,inheritedFixture,Vector3}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
const phase='受压通行',scene='码头',link={phase,support:'bridge',load:'barrow',traveller:'porter',at:.14};
const carrier={id:'barrow',name:'推车（含随车遮挡层）',height:1.1,profile:'幻想',color:'#cc7744'};
const runner={id:'porter',name:'搬运员',height:1.7,profile:'人',color:'#547cce'};
const a={actor:'porter',action:'走',start:[-.6,0,12],end:[1,5,12],speed:1,groundLevels:[.25,0]};
const load={actor:'barrow',action:'走',start:[-1.3,1,90],end:[.6,1,90],speed:1};
const sh={id:'开桥',scene,frames:90,actions:[load,a],supportContacts:[link]};
const reveal={id:'过桥后',scene,frames:60,actions:[{...a,start:[1,5,12],end:[1.4,8,12]},{...load,start:load.end}],supportContacts:[{...link,phase:'揭示落点'}]};
const board={id:'bridge',name:'栈桥活动板',kind:'平台',x:7,y:0,z:8,yaw:0,w:3,d:2,h:.3,scale:1};
function project(){return structuredClone({fps:24,roles:[runner,carrier],shots:[sh,reveal],sets:[{id:scene,name:scene,blocks:[board]}]});}
const p=project(),original=JSON.stringify(p.shots.map(s=>s.actions));stageSupportContacts(p);
const [first,second]=p.shots,check=first.supportContactChecks[0],fresh=p.sets[0].blocks;
assert.equal(check.status,'staged');assert(check.crossFrame>check.pressureFrame);
assert(check.pressureGapM<.055&&check.crossingGapM<.055&&check.loweringM>0);
assert.equal(second.supportContactChecks[0].pressureShot,first.id);
assert.deepEqual(inheritedFixture(p,second,'bridge')[0].slice(1),first.fixtureKeys.bridge.at(-1).slice(1));
assert.equal(fresh.filter(b=>b.motionCarrier).length,1);assert.equal(fresh.filter(b=>b.supportId).length,1);
assert.equal(original,JSON.stringify(p.shots.map(s=>s.actions)));
const frame=fixturePose(first.fixtureKeys.bridge,1);
assert(supportSurfaceGap(fresh[0],new Vector3(fresh[0].x,8,fresh[0].z),frame)>6,'平面重合但悬空必须检出');
const once=JSON.stringify(p);stageSupportContacts(p);assert.equal(JSON.stringify(p),once);
const locked=project();locked.shots[1].repairLocks={camera:true};const frozen=JSON.stringify(locked);stageSupportContacts(locked);assert.equal(JSON.stringify(locked),frozen);
const impossible=project();impossible.shots[0].actions[1].start[0]+=90;impossible.shots[0].actions[1].end[0]+=90;stageSupportContacts(impossible);assert.equal(impossible.shots[0].supportContactChecks[0].status,'unresolved');assert.deepEqual(impossible.sets[0].blocks[0],board);
console.log('接触、受压时序、第三者通行、跨镜继承、重复执行、安全回退通过');
const named=project();named.roles.push({id:'pusher',name:'推车的管理员',height:1.6,profile:'人'});
named.shots[0].actions.push({...a,actor:'pusher'});named.shots[0].directorCard={entry:'首帧回到先前被货厢遮挡的一刻',
 screen:{subject:'车轮、活动桥板和通过的接缝',change:'车轮压低的桥板让人通过',revealAt:1.45,readFor:.6},
 previs:{motions:[{object:'栈桥活动板',distanceM:.18,startSeconds:.2,durationSeconds:.35}]}};
stageSupportContacts(named);
const replay=named.shots[0],rc=replay.supportContactChecks[0],rack=named.sets[0].blocks.find(b=>b.motionCarrier);
assert.equal(rc.touchFrame,5);assert.equal(rc.pressureFrame-rc.touchFrame,8);assert.equal(rc.loweringM,.18);
assert.equal(rack.motionActor,'barrow');assert(replay.fixtureKeys[rack.id].some(k=>k[2]>.1));
