// 只识别动作自身的设定，或“橙车突然甩尾”这类带明确主语的原文。
// “蓝车看见橙车甩尾”只算橙车。段落里邻车的特殊动作不能让所有人豁免。
export function directionIntent(a,r,s){
 const classify=text=>{
  if(/漂移|甩尾|侧滑|drift/i.test(text))return 'drift';
  if(/倒[车退行](?!镜)|后[撤退]|reverse/i.test(text))return 'reverse';
  if(/侧移|侧步|横移身体|横向移动|滑步|腾挪|strafe/i.test(text))return 'side';
  return null;
 };
 if(a.directionMode==='forward')return 'forward';
 if(['manual','手动'].includes(a.directionMode)||Number.isFinite(a.turnSeconds))return 'manual';
 const local=classify([a.directionMode,a.movementMode].join(' '));if(local)return local;
 const name=r.name||'';
 if(name){
  for(const text of [s?.source,s?.performance,s?.intent,s?.entry,s?.exit]){
   for(const segment of String(text||'').split(name).slice(1)){
    // 只允许短副词、介词或状态修饰语夹在主语和动作之间，拒绝别的动作和角色名。
    const match=segment.match(/^(?:正在|准备|已经|随即|开始|持续|突然|主动|轻轻|缓慢|迅速|迅猛|高速|低速|向后|向左|向右|猛地|故意|转为|做出|一个|一次|紧接着|继续|快速|慢慢|在弯心|在弯道中|同时|一起|和同伴|[又正也先再却便就才地]){0,5}(倒[车退行](?!镜)|后[撤退]|漂移|甩尾|侧滑|侧移|侧步|横移身体|横向移动|滑步|腾挪)/);
    if(match)return classify(match[1]);
   }
  }
 }
 // 没有写主语的本镜表演短指示只归给主角，不能同时改变陪演的方向。
 if(s?.focus===a.actor){
  const bare=String(s.performance||'').match(/^(?:正在|开始|继续|缓慢|迅速|突然|高速|低速|快速|慢慢|向后|向左|向右){0,3}(倒[车退行](?!镜)|后[撤退]|漂移|甩尾|侧滑|侧移|侧步)/);
  if(bare)return classify(bare[1]);
 }
 return 'forward';
}
