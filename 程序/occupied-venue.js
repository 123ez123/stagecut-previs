// 导演把“表演发生的亭/建筑”列为布景而未给尺寸时，目录会提供一整块楼体。
// 只处理由本次导演单生成、仍是原始默认尺寸且演员确实站在内部的场所。街边剪影保持实心。
import catalog from './catalog.json';
export function occupiedVenues(p,scene){
 const specs=p.planDraft?.outline?.fixtures||[],stock=catalog.fixtures['楼体'];
 if(!scene||!specs.length)return [];
 return (scene.blocks||[]).filter(b=>{
  const spec=specs.find(f=>f.scene===scene.name&&f.name===b.name&&f.kind==='楼体');
  const name=(b.name||'').replace(/(?:主体|外壳|本体|轮廓)$/,'').trim();
  if(!spec||spec.sizeMeters?.length||b.kind!=='楼体'||b.whitebox||!name||!scene.name.includes(name)||
     b.source!==spec.source||b.x!==spec.x||b.z!==spec.z||b.yaw!==spec.yaw||b.scale!==1||
     !stock.every((v,i)=>v===[b.w,b.h,b.d][i]))return false;
  const yaw=b.yaw*Math.PI/180,cos=Math.cos(yaw),sin=Math.sin(yaw);
  const inside=(point,y)=>{
   const dx=point[0]-b.x,dz=point[1]-b.z;
   return Math.abs(dx*cos-dz*sin)<b.w*.46&&Math.abs(dx*sin+dz*cos)<b.d*.46&&y>b.y&&y<b.y+b.h;
  };
  return p.shots.some(s=>s.scene===scene.id&&s.actions.some(a=>{
   const role=p.roles.find(r=>r.id===a.actor);
   if(a.continuityExtra||!role)return false;
   return [0,1].every(i=>inside(i?a.end:a.start,(a.groundLevels?.[i]||0)+(a.liftKeys?.[i]||0)+role.height*.65));
  }));
 });
}
export function openVenue(block){
 // 四根角柱和屋顶保留原地标、尺度和空间边界，让内部表演可见。沿用现成白模格式以兼容导出。
 const box=(x,y,z,w,h,d)=>({shape:'方盒',center:[x,y,z],size:[w,h,d]});
 block.whitebox=[box(0,.985,0,1,.03,1)];
 for(const x of [-.485,.485])for(const z of [-.485,.485])block.whitebox.push(box(x,.485,z,.03,.97,.03));
 block.kind='自定义白模';
}
