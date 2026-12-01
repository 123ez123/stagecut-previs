// 用真实三角面模拟经过斜板的角色，连续帧内同时有正常着板和深穿的反例。
import assert from 'node:assert/strict';
import * as T from '../程序/node_modules/three/build/three.module.js';
import {scanClearance} from '../程序/clearance.js';
import {buildProductionReport} from '../程序/production-review.js';
const world=new T.Scene(),set=new T.Group(),cam=new T.PerspectiveCamera();world.add(set,cam);cam.position.set(4,5,6);
const board=new T.Mesh(new T.BoxGeometry(2,.2,3));board.userData.fixture='deck';board.userData.label='斜板';
board.position.y=1;set.add(board);
const person=new T.Group(),torso=new T.Mesh(new T.BoxGeometry(1,1,1)),head=new T.Group();
head.position.y=2;person.add(torso,head);world.add(person);
const actor={p:person,torso,head,helmet:{visible:false}};
const st={cast:{A:actor},set,cam,world,prop:{visible:false},prepare(){},at(p,s,t){
 const f=Math.round(t*4);
 person.rotation.z=board.rotation.z=.2;
 const outward=new T.Vector3(0,1,0).applyQuaternion(board.quaternion);
 person.position.copy(board.position).addScaledVector(outward,.6-(f===3?.08:.012));
}};
const check={support:'deck',load:'B',traveller:'A',phase:'受压通行',at:.25,status:'staged',pressureFrame:0,crossFrame:2,pressureGapM:0,crossingGapM:0,loweringM:.1};
const shot={id:'S',name:'过板',scene:'bay',frames:5,actions:[{actor:'A'}],supportContactChecks:[check]};
const p={fps:24,shots:[shot],roles:[{id:'A',name:'过路者'}],sets:[{id:'bay',blocks:[],floorOffset:-5}]};
const calculate=async()=>await scanClearance(p,st,p.shots);
const scan=await calculate();
assert.deepEqual(scan.shotScans,[{id:'S',frames:5,uncovered:[]}]);
assert.deepEqual(scan.rows.map(r=>[r.start,r.end,!!r.plannedSupport]),[[0,0,false],[1,2,true],[3,4,false]]);
const approved=scan.rows[1].plannedSupport;assert.ok(Math.abs(approved.depthM-.012)<1e-6);assert.equal(approved.actionFrame,2);
const report=buildProductionReport(p,[],scan,()=>({issues:[],readings:[]})).shots[0];
assert.equal(report.stagedContacts.length,1);assert.equal(report.findings.filter(row=>row.kind==='contact').length,2);
for(const altered of [{phase:'揭示落点',pressureShot:'P'},{status:'unresolved'},{support:'elsewhere'},{traveller:'C'},{crossingGapM:.2}]){
 shot.supportContactChecks=[{...check,...altered}];const other=await calculate();assert.ok(other.rows.length);assert.ok(other.rows.every(row=>!row.plannedSupport));
}
console.log('通过：逐帧实测斜板顶面、具名对象与接触时刻，只将 1.2 厘米的受压浅触留作证据；8 厘米深穿、前后时间、其他角色和揭示镜照常复核。');
