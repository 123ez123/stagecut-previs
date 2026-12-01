export const signalEventColor=kind=>kind==='亮红灯'?'red':kind==='亮绿灯'?'green':kind==='亮黄灯'?'amber':kind==='熄灯'?'off':null;
export function litSignal(lamps){
 return ['amber','red','green'].find(color=>lamps[color]?.visible)||'off';
}
export function isSignalFixture(b){
 return b.signal===true||b.kind==='信号灯'||/信号灯|红绿灯|交通灯|发车灯|起跑灯|起步灯|放行灯|闸灯|指示灯/.test(b.name);
}
export function signalState(p,s,label,t,initial='red'){
 // 从取样帧倒查同一场景最后一次亮灯，支持回放、乱序逐帧导出和跨场返回。
 for(let i=p.shots.indexOf(s),limit=t;i>=0;i--,limit=1){
  const shot=p.shots[i];if(shot.scene!==s.scene)continue;
  let latest=-1,color;
  for(const e of shot.events||[]){
   const next=signalEventColor(e.kind);
   if(next&&e.target===label&&e.at<=limit+1e-9&&e.at>=latest){latest=e.at;color=next;}
  }
  if(color)return color;
  const entry=shot.entrySignals?.[label];
  if(entry==='green'||entry==='amber'||entry==='red'||entry==='off')return entry;
 }
 return initial;
}
