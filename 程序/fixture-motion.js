// 数组沿用工程原有格式：[镜内进度、左右、高度、前后、俯仰、偏航、侧倾]，位置单位米。
export function fixturePose(keys,t){
 if(!keys?.length)return [t,0,0,0,0,0,0];
 const hi=keys.findIndex(k=>k[0]>=t);
 if(hi<0)return [t,...keys.at(-1).slice(1)];
 if(hi===0)return [t,...keys[0].slice(1)];
 const a=keys[hi-1],b=keys[hi],u=(t-a[0])/(b[0]-a[0]||1);
 return [t,...a.slice(1).map((v,i)=>v+(b[i+1]-v)*u)];
}
export function inheritedFixture(project,shot,id){
 let at=project.shots.indexOf(shot);
 if(at<0)at=project.shots.findIndex(s=>s.id===shot.id);
 for(let i=at-1;i>=0&&project.shots[i].scene===shot.scene;i--){
  const prior=project.shots[i],keys=prior.fixtureKeys?.[id];
  if(keys?.length)return prior.fixtureCarry?.includes(id)?[[0,...keys.at(-1).slice(1)]]:null;
 }
 return null;
}
export function setFixtureKey(project,shot,id,frame,xyz,carry){
 const t=frame/Math.max(1,shot.frames-1);
 const previous=shot.fixtureKeys?.[id]||inheritedFixture(project,shot,id);
 const pose=fixturePose(previous,t);
 const keys=(shot.fixtureKeys?.[id]||[]).filter(k=>Math.round(k[0]*(shot.frames-1))!==frame);
 if(!keys.length&&t>0)keys.push(fixturePose(previous,0));
 keys.push([t,...xyz,...pose.slice(4)]);keys.sort((a,b)=>a[0]-b[0]);
 (shot.fixtureKeys??={})[id]=keys;
 shot.fixtureCarry=(shot.fixtureCarry||[]).filter(x=>x!==id);if(carry)shot.fixtureCarry.push(id);
}
