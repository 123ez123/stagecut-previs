// 同一“滑动”可以是人在滑、积水在倾倒或道具沿桌面移动；只有最后一种能把手持物留在支承面上。
const released=/离手|脱手|脱跟|脱落|飞(?:出|向|走|起|离|了)|向.{0,9}飞|离开.{0,7}(?:脚|手)|(?:鞋|物件).{0,4}彻底分开|(?:抛|掷|扔|甩)(?:开|出|向|走|掉)|弃/;
const caught=/接(?:住|实|稳|到)|接获|落进.{0,8}手|落入.{0,8}手/;
const pocket=/塞(?:入|进)|收(?:入|进)|装(?:入|进)|放(?:入|进)/;
const namedPocket=/腰口|裤腰|口袋|衣袋|裤袋|袋口/;
function mentions(text,prop){
 const label=String(prop?.name||'').split(/[（(]/)[0].split('的').at(-1);
 if(!label)return false;
 const short=label.match(/(?:皮鞋|鞋|帽|围巾|戒指|钥匙|信封|纸条|球|杯子|手机|手套|徽章|卡片|钱包)$/)?.[0];
 return text.includes(label)||!!short&&(text.includes(short)||short==='皮鞋'&&text.includes('鞋'));
}
export function airIntent(s){
 if(!s?.prop||s.prop.offscreen||s.repairLocks?.acting||!s.directorCard||s.prop.manualPlacement||s.events?.some(e=>e.forProp))return null;
 const c=s.directorCard,screen=c.screen||{},primary=[screen.subject,screen.change,s.name].filter(Boolean).join('。');
 const around=[c.blocking,c.previs?.checks?.blocking].filter(Boolean).join('。');
 if(!mentions(primary+'。'+around,s.prop))return null;
 const clauses=(primary+'。'+around).split(/[。；，、！？,;]/).filter(v=>mentions(v,s.prop)&&
  !/(?:没有|未能|没有能|没能|并未|没有来得及|没|未)(?:成功|及时)?(?:接|抛|扔|脱|飞)/.test(v));
 const out=clauses.some(v=>released.test(v)),landing=clauses.some(v=>caught.test(v));
 if(out===landing)return null;
 const kind=out?'release':'catch',events=String(c.previs?.checks?.rhythm||'').split(/[。；，、！？,;]/);
 const seconds=(words)=>{for(const line of events){
  if(!words.test(line))continue;
  const m=line.match(/([0-9]+(?:\.[0-9]+)?)\s*秒/);if(m)return +m[1];
 }return null;};
 return {kind,atSeconds:seconds(out?released:caught),foot:out&&/(?:脚跟|鞋底|脚踝|脚背|脱脚|离开.{0,7}脚)/.test(primary+'。'+around),
  pocketAt:!out&&pocket.test(primary+'。'+around)&&namedPocket.test(primary+'。'+around)?seconds(/抵腰|塞|入袋|收进/):null};
}
export function propSurfaceEvent(s){
 if(!s?.prop||s.prop.offscreen)return null;
 const events=(s.events||[]).filter(e=>['放下','取物','滑动'].includes(e.kind));
 if(!events.length)return null;
 const explicit=events.find(e=>e.forProp===true);if(explicit)return explicit;
 if(s.prop.airMotion||airIntent(s))return null;
 return events.find(e=>{
  if(e.kind!=='滑动')return true;
  if(s.prop.slideStart||s.prop.slideEnd)return true;
  // 有实体移动的独立布景（如倾倒的积水）有自己的轨迹，事件目标在这时就是施动者。
  const motions=s.directorCard?.previs?.motions||[];
  const action=[s.directorCard?.screen?.change,s.directorCard?.blocking].filter(Boolean).join('。');
  const names=[s.directorCard?.screen?.actor,...motions.map(m=>m.object)].filter(Boolean);
  const humanSlide=/滑倒|脚下一滑|脚底打滑|沿.{0,10}坐滑|坐着.{0,5}滑|身体.{0,5}滑|滑行|踩滑|脚下打滑/;
  const clauses=action.split(/[。；，,;]/);
  if(clauses.some(c=>humanSlide.test(c)&&(names.some(n=>c.includes(n))||/脚下|脚底|身体/.test(c)))&&
    !clauses.some(c=>mentions(c,s.prop)&&/(?:推|递|送|让).{0,12}滑|(?:桌面|台面)滑|沿.{0,5}(?:桌|台).{0,5}滑/.test(c)))return false;
  return !motions.some(m=>m.object===e.target&&m.object!==s.prop.name&&m.mode!=='静止'&&m.distanceM>0);
 })||null;
}

// 同一镜的“取出，再放入”需要两个实体接点。多件东西同时在动时只接受明确绑定到持物的事件。
export function surfaceTransfer(s){
 const item=s.prop;
 if(!item||item.manualPlacement||item.offscreen||item.airMotion||item.restOn||item.fromActor!==item.toActor)return null;
 const contact=(s.events||[]).filter(e=>['滑动','取物','放下'].includes(e.kind));
 const [take,place]=contact;
 if(contact.length!==2||take.kind!=='取物'||place.kind!=='放下'||take.target===place.target||!(take.at<place.at))return null;
 if(take.forProp&&place.forProp)return {take,place};
 if(contact.some(e=>e.forProp))return null;
 const motions=s.directorCard?.previs?.motions||[],moving=motions.filter(m=>m.distanceM>0);
 return moving.length>0&&moving.every(m=>m.object===item.name)?{take,place}:null;
}
