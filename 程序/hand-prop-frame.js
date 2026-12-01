import {Box3,Raycaster,Vector3,WebGLRenderTarget} from 'three';
import {isSignalTransfer} from './signal-transfer.js';
import {cameraInsideScenery} from './wheel-visibility.js';

export function handPropWindow(p,s){
 const card=s.directorCard,w=card?.screen,name=s.prop?.name;
 if(!s.directorCamera||!name||s.prop.offscreen||isSignalTransfer(p,s)||!['CU','ECU','POV'].includes(card?.framing)||
    !w?.subject?.includes(name)||!(w.readFor>0)||!Number.isFinite(w.revealAt)||w.revealAt<0)return null;
 const last=s.frames-1;if(last<1||w.revealAt*(p.fps||24)>last+1)return null;
 // 只有本件道具本身应当消失才豁免；“盒盖遮住盒内物件”仍要求盒盖可见。
 const escaped=name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
 const conceal=new RegExp('(?:遮住|挡住|遮没|藏住|藏起|隐藏|看不见|看不到)(?:了|整个|整只|全部|完整的)?'+escaped+
  '(?!的?(?:下部|上部|一部|一半|边缘|底部))|'+escaped+'(?:完全|整个|逐渐|彻底)?(?:消失|不(?:再)?可见|藏入|退(?:出|到)画外|没有露出|被[^。；，]{0,10}(?:完全遮住|挡住|遮没))');
 const instructions=[w.subject,w.change,card.previs?.checks?.occlusion].filter(Boolean).join('。').split(/[。；，,;]/);
 if(instructions.some(text=>conceal.test(text)&&!/不(?:能|要|会|许)?遮|勿遮|避免遮|不能挡|不要挡|不得挡|确保[^。]{0,12}可见/.test(text)))return null;
 const frames=[.1,.5,.9].map(q=>Math.round((w.revealAt+q*w.readFor)*(p.fps||24)));
 return [...new Set(frames.map(f=>Math.max(0,Math.min(last,f))))];
}

const samples=new WeakMap();
function surfaceSamples(mesh){
 const g=mesh.geometry;let points=samples.get(g);if(points)return points;
 const xyz=g.getAttribute('position'),indices=g.index,count=Math.floor((indices?.count??xyz.count)/3);
 points=[];
 // 在实体三角面上取点。对细环、钥匙和空心物件，外包框中心可能根本没有可见材质。
 for(let i=0,n=Math.min(9,count);i<n;i++){
  const offset=3*Math.floor((i+.5)*count/n),pt=new Vector3();
  for(let k=0;k<3;k++)pt.add(new Vector3().fromBufferAttribute(xyz,indices?indices.getX(offset+k):offset+k));
  points.push(pt.multiplyScalar(1/3));
 }
 samples.set(g,points);return points;
}
function visible(hit){for(let n=hit.object;n;n=n.parent)if(!n.visible)return false;return true;}
// 离屏做两次同机位取样，只有道具开关不同。真实可见的像素才会变化，演员、布景和
// 空心道具都使用正常深度测试。无 WebGL 时仍可用下方的几何射线做预审。
function renderedProp(stage){
 const width=160,height=90,r=stage.r,old=r.getRenderTarget();
 const probe=stage.handPropProbe??={target:new WebGLRenderTarget(width,height),on:new Uint8Array(width*height*4),off:new Uint8Array(width*height*4)};
 const capture=buffer=>{r.render(stage.world,stage.cam);r.readRenderTargetPixels(probe.target,0,0,width,height,buffer);};
 try{
  r.setRenderTarget(probe.target);capture(probe.on);stage.prop.visible=false;capture(probe.off);
 }finally{stage.prop.visible=true;r.setRenderTarget(old);}
 let count=0,minX=width,maxX=-1,minY=height,maxY=-1;
 for(let y=1;y<height-1;y++)for(let x=1;x<width-1;x++){
  const i=(y*width+x)*4,a=probe.on,b=probe.off;
  if(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])<10)continue;
  count++;minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);
 }
 return count>=7&&Math.max(maxX-minX+1,maxY-minY+1)>=5;
}
export function readHandProp(stage){
 if(!stage.prop.visible)return {readable:false};
 stage.prop.updateWorldMatrix(true,true);const box=new Box3(),points=[];
 stage.prop.traverseVisible(m=>{
  if(!m.isMesh)return;
  box.expandByObject(m,true);
  if(!stage.hasWebGL)for(const pt of surfaceSamples(m))points.push(pt.clone().applyMatrix4(m.matrixWorld));
 });
 if(box.isEmpty())return {readable:false};
 const center=box.getCenter(new Vector3()),size=box.getSize(new Vector3()).length(),base={center,size,readable:false};
 const projected=center.clone().project(stage.cam);
 if(Math.abs(projected.x)>.93||Math.abs(projected.y)>.9||Math.abs(projected.z)>1||cameraInsideScenery(stage))return base;
 if(stage.hasWebGL)return {...base,readable:renderedProp(stage)};

 const blockers=[stage.set,...Object.values(stage.cast).filter(r=>r.p.visible).map(r=>r.p)];
 const forward=stage.cam.getWorldDirection(new Vector3()),eye=stage.cam.position,seen=[];
 for(const pt of points){
  const screen=pt.clone().project(stage.cam);
  if(Math.abs(screen.x)>.98||Math.abs(screen.y)>.96||Math.abs(screen.z)>1)continue;
  const dir=pt.clone().sub(eye),dist=dir.length();dir.normalize();
  // 把近裁面到道具之间实际显示的人物和布景都当遮挡。贴着道具的手指允许挡住局部。
  const ray=new Raycaster(eye,dir,stage.cam.near/Math.max(.001,dir.dot(forward)),dist-.0005);
  if(!ray.intersectObjects(blockers,true).some(visible))seen.push(screen);
 }
 if(seen.length<Math.max(3,points.length*.12))return base;
 const extent=new Box3().setFromPoints(seen).getSize(new Vector3());
 // 以画面短边占比衡量真实露出的部分，避免一个亮点被当成已拍清的特写。
 return {...base,readable:Math.max(extent.x*stage.cam.aspect,extent.y)/2>=.048};
}

export function fitFreshHandProp(p,s,stage,frames){
 if(!stage.hasWebGL||!frames||s.move!=='固定'||s.lens!=='细节'||s.directorCard.framing==='POV'||
  s.viewRig||s.lookLock||s.trackFixture||s.fixtureFocus||s.trackingId||s.cameraFollow||s.cameraLook||s.cameraParts||
  s.takeWindows||s.lockCameraAxis||s.lockCameraHold||s.cameraPath&&s.cameraPath!=='直线'||s.detailInsert||
  Object.values(s.repairLocks||{}).some(Boolean))return false;
 const original=s.cameras;if(JSON.stringify(original[0])!==JSON.stringify(original[1])||original.some(c=>c.aimTrim))return false;
 const at=f=>{stage.at(p,s,f/(s.frames-1),false);return readHandProp(stage);};
 const readings=frames.map(at);if(readings.every(x=>x.readable)||readings.some(x=>!x.center))return false;
 const protect=[0,.25,.5,.75,1].map(t=>Math.round(t*(s.frames-1))).filter(f=>at(f).readable);
 const center=new Box3().setFromPoints(readings.map(r=>r.center)).getCenter(new Vector3());
 const radius=Math.max(...readings.map(r=>r.size/2+center.distanceTo(r.center)));
 const baseDir=new Vector3().fromArray(original[0].eye).sub(new Vector3().fromArray(original[0].aim));
 if(baseDir.lengthSq()<.0001)return false;
 const yaw=Math.atan2(baseDir.x,baseDir.z),pitch=Math.atan2(baseDir.y,Math.hypot(baseDir.x,baseDir.z));
 const fit=Math.max(.10,radius/Math.tan(original[0].fov*Math.PI/360)/.46);
 // 保留固定焦距和原观察侧，优先只改瞄点。每个候选都须通过指定窗口及原先已经可见的帧。
 try{
  for(const distance of [baseDir.length(),fit,fit*1.6,fit*.72])
   for(const turn of [0,-18,18,-35,35])for(const rise of [0,18,-18,35,-35,-55]){
    const a=yaw+turn*Math.PI/180,b=Math.max(-1.35,Math.min(1.35,pitch+rise*Math.PI/180));
    const eye=center.clone().addScaledVector(new Vector3(Math.sin(a)*Math.cos(b),Math.sin(b),Math.cos(a)*Math.cos(b)),distance);
    s.cameras=original.map(c=>({...c,eye:eye.toArray(),aim:center.toArray()}));
    if(frames.every(f=>at(f).readable)&&protect.every(f=>at(f).readable))return true;
   }
 }catch(error){s.cameras=original;throw error;}
 s.cameras=original;return false;
}
