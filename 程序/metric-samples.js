// 连续两帧中心点位移÷帧间秒数，即该帧间的平均速度；峰值帧号为区间末帧（从零开始）。
// 停留秒数仅统计小于等于 0.01 米/秒的可见帧间，过滤浮点微动；遇到隐藏、切镜不跨空缺计量。
export function frameMeter(fps){
 let previous=null,lastFrame=-2,intervals=0,still=0,meters=0,peakMps=0,peakFrame=0,groundDistance=0,peakGround=0;
 return {
  add(frame,pt){
   if(previous&&frame===lastFrame+1){
    const dx=pt[0]-previous[0],dy=pt[1]-previous[1],dz=pt[2]-previous[2];
    const d=Math.hypot(dx,dy,dz),horizontal=Math.hypot(dx,dz),v=d*fps;
    meters+=d;groundDistance+=horizontal;peakGround=Math.max(peakGround,horizontal*fps);
    intervals++;if(v<=.01)still++;
    if(v>peakMps){peakMps=v;peakFrame=frame;}
   }
   previous=pt.slice(0,3);lastFrame=frame;
  },
  reading(){
   const durationSeconds=intervals/fps;
   return {meters,durationSeconds,meanMps:durationSeconds?meters/durationSeconds:0,
    stationarySeconds:still/fps,peakMps,peakFrame,groundDistance,peakGround};
  }
 };
}
