import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
const root=new URL('../程序/',import.meta.url),require=createRequire(new URL('package.json',root));
const {outputFiles}=await require('esbuild').build({stdin:{resolveDir:fileURLToPath(root),contents:"export {stageBallForms,ballAmount} from './ball-form.js';"},bundle:true,platform:'node',format:'esm',write:false});
const {stageBallForms,ballAmount}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
const role={id:'a',name:'团子',height:1,profile:'幻想',float:false};
const other={...role,id:'b',name:'团妈'};
const sh=(id,change,extra={})=>({id,scene:'街口',frames:72,directorCard:{screen:{subject:'团子',change,revealAt:1.5},blocking:''},
 actions:[role,other].map(r=>({actor:r.id,action:'走',start:[0,0,0],end:[0,2,0],speed:1})),...extra});
const p={fps:24,roles:[role,other],script:'团子缩成一颗球。团妈没有缩成球。',
 shots:[sh('一','团子缩成了球'),sh('二','团妈看车'),sh('三','团子从壳中展开'),sh('四','团子没有缩成球')]};
stageBallForms(p);
const [a,b,c,d]=p.shots.map(s=>s.actions[0].ballForm);
assert.deepEqual([a.from,a.to,b.from,b.to,c.from,c.to],[false,true,true,true,true,false]);assert(!d);
assert.equal(ballAmount(a,0),0);assert.equal(ballAmount(b,.8),1);assert.equal(ballAmount(c,1),0);assert(b.angle>0);
assert(p.shots.every(s=>!s.actions[1].ballForm));
const custom=structuredClone(p);for(const s of custom.shots)for(const a of s.actions)delete a.ballForm;
custom.roles[0].model='定制外形.glb';stageBallForms(custom);assert(custom.shots.every(s=>!s.actions[0].ballForm));
console.log('滚动态、跨镜、展开、否定原文和自定义模型验证通过');
const scoped=structuredClone(p);
for(const s of scoped.shots)for(const a of s.actions)delete a.ballForm;
const rescue=scoped.shots[2];rescue.frames=108;rescue.directorCard.screen.change='两人抓住把手。';rescue.directorCard.previs={checks:{blocking:'团子展开，拉住同伴。'}};
rescue.actions[0].poseCues=[{name:'指尖露出壳缝',signal:7,delay:0,attack:2},{name:'展体并握住同伴',signal:22,delay:0,attack:30}];
stageBallForms(scoped);const f=rescue.actions[0].ballForm;assert.equal(ballAmount(f,22/107),1);assert(ballAmount(f,37/107)>.49&&ballAmount(f,37/107)<.51);assert.equal(ballAmount(f,52/107),0);
