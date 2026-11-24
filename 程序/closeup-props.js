import {Box3, Sphere, Vector3} from 'three';

// 局部简模只存在于镜头数据里。场景、俯视图和导出都按当前镜头读取。
export const closeupPresets={
 '手和前臂':[.086,.065,.34],
 '脚':[.095,.075,.25],
 '鞋子':[.11,.10,.28]
};

export function sceneBlocks(scene,shot){
 const shared=scene?.blocks||[],local=shot.closeupProps;
 return local?.length?[...shared,...local]:shared;
}

export function clearCloseupFocus(shot){
 const part=shot.closeupProps?.find(b=>b.id===shot.fixtureFocus);
 if(!part)return;
 delete shot.fixtureFocus;
 if(shot.viewSubject===part.name)delete shot.viewSubject;
}

export function placeCloseup(scene,shot,kind,camera){
 const [w,h,d]=closeupPresets[kind];
 const [x,y,z]=camera.aim,offset=new Vector3().fromArray(camera.eye).sub(new Vector3(x,y,z));
 offset.y=0;
 if(!offset.lengthSq())offset.z=1;
 offset.normalize().multiplyScalar(.48);
 const floor=scene.floorOffset||0,blocks=sceneBlocks(scene,shot);
 let n=1;while(blocks.some(b=>b.name===kind+n))n++;
 const round=v=>Number(v.toFixed(3));
 return {id:crypto.randomUUID(),kind,name:kind+n,w,h,d,x:round(x+offset.x),y:round(kind==='手和前臂'?Math.max(floor+.15,y-h/2):floor),
  z:round(z+offset.z),yaw:0,scale:1,color:'#d3c5b2'};
}

export function frameCloseup(stage,block){
 const node=stage.set.children.find(n=>n.userData.fixture===block.id);
 const model=node?.userData.parts?.solid;
 if(!model)throw Error('本镜尚未显示这个道具。');
 model.updateWorldMatrix(true,true);
 const {center,radius}=new Box3().setFromObject(model,true).getBoundingSphere(new Sphere());
 const angle=block.yaw*Math.PI/180,side=new Vector3(Math.cos(angle),0,-Math.sin(angle));
 if(side.dot(stage.cam.position.clone().sub(center))<0)side.negate();
 // 从斜上方看，手掌和前臂的轮廓能同时留在画面里。
 side.y=.64;side.normalize();
 const fov=38,distance=Math.max(.15,radius/Math.sin(fov*Math.PI/360)*1.18);
 return {eye:center.clone().addScaledVector(side,distance).toArray(),aim:center.toArray(),fov,roll:0};
}
