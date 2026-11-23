// 转弯由两段二次曲线拼接。检查剪点每侧的速度以及逐帧的物理可达性。
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const program=new URL('../程序/',import.meta.url),require=createRequire(new URL('package.json',program));
const built=await require('esbuild').build({stdin:{contents:"export {motion,conform} from './motion.js';",resolveDir:fileURLToPath(program)},bundle:true,platform:'node',format:'esm',write:false});
const {motion,conform}=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].contents).toString('base64'));
const role={id:'car',name:'蓝车',profile:'赛车',height:1.45,lift:0,float:false,accel:7};
const action=(start,end,via)=>({actor:'car',action:'跑',speed:1,targetMps:24,start:[...start,90],end:[...end,90],via});
const left=action([-20,0],[0,10],[-7,10]),right=action([0,10],[20,0],[7,10]);
const shot=(id,a)=>({id,scene:'course',actions:[a],frames:96,dialogue:[]});
let p={roles:[role],shots:[shot('A',left),shot('B',right)]};
const plans=()=>p.shots.map(s=>motion(p,s,s.actions[0]));
left.exitMps=4;conform(p);let [u,v]=plans();
assert.equal(u.exit,4);assert.equal(v.entry,4);assert(u.frameAt(1).speed>3.95);assert.equal(v.at(0).speed,4);
const gap=v.frameAt(0).position[0]-u.frameAt(1).position[0];assert(gap>.14&&gap<.19);
right.via=[0,17];[u,v]=plans();assert.equal(u.exit,0);assert.equal(v.entry,0);
right.via=[7,10];right.start=[1,10,90];[u,v]=plans();assert.equal(u.exit,0);assert.equal(v.entry,0);
right.start=[0,10,90];left.exitMps=80;right.entryMps=2;[u,v]=plans();assert.equal(u.exit,2);assert.equal(v.entry,2);
// 极短的相邻动作如果需要停车，前一镜不能在最后一帧交来不可刹停的车速。
p={roles:[role],shots:[shot('A',action([-20,0],[0,0])),shot('B',action([0,0],[.08,0]))]};
p.shots[0].actions[0].exitMps=24;p.shots[1].frames=2;p.shots[1].actions[0].leaveMoving=false;
conform(p);[u,v]=plans();assert.equal(u.exit,v.entry);assert(v.entry<=Math.sqrt(2*7*.08)+1e-9);
console.log('通过：弯道剪点速度一致，断位、急转、相反请求以及短距刹停均限制实际车速。');
