const defaults={
 bendHeight:[-15,15],yaw:[-180,180],scale:[.02,30],
 'block-w':[.01,80],'block-h':[.01,40],'block-d':[.01,80],'block-yaw':[-180,180],'block-scale':[.02,30],
 fixtureAxis0:[-30,30],fixtureAxis1:[-10,10],fixtureAxis2:[-30,30]
};
function bounds(id){
 if(!id.startsWith('cue_'))return defaults[id]||[-180,180];
 const cue=id.slice(4);
 if(['yaw','lean','bank','look','pitch'].includes(cue))return [-180,180];
 if(cue==='signal')return [-14400,14400];
 return [['attack','release'].includes(cue)?1:0,14400];
}

function enableWheelNudge(range){
 let pending=0,lastTime=0;
 range.title ||= '滚轮向上增加，向下减少；方向键微调';
 range.onwheel=event=>{
  if(range.disabled||event.defaultPrevented||event.ctrlKey||event.metaKey||event.altKey||
     event.shiftKey||!event.deltaY||Math.abs(event.deltaX)>Math.abs(event.deltaY))return;
  // 事件只挂在滑杆上。鼠标离开后，面板和时间线分别使用各自原有的滚动方式。
  event.preventDefault();
  const direction=Math.sign(event.deltaY);
  if(event.timeStamp-lastTime>220||Math.sign(pending)!==direction)pending=0;
  lastTime=event.timeStamp;
  // 普通滚轮一格只改一步；触控板的小像素增量先累计，缩放手势交还浏览器。
  pending+=event.deltaMode===0?event.deltaY:direction*32;
  if(Math.abs(pending)<32)return;
  pending=0;
  const previous=range.value;
  if(direction<0)range.stepUp();else range.stepDown();
  if(range.value===previous)return;
  range.dispatchEvent(new Event('input',{bubbles:true}));
  range.dispatchEvent(new Event('change',{bubbles:true}));
 };
 range.onpointerleave=()=>{pending=0;};
}

export function upgradeNumericControls(host){
 for(const input of host.querySelectorAll('input[type=number]:not([hidden])')){
  const previous=input.closest('.rangeField')?.querySelector('input[type=range]');
  if(previous){
   const value=document.createElement('output');value.htmlFor=previous.id;
   const show=v=>{value.value=v;previous.setAttribute('aria-valuetext',v);};
   previous.addEventListener('input',()=>show(previous.value));show(input.value);
   input.hidden=true;input.tabIndex=-1;input.after(value);continue;
  }
  const label=input.closest('label');
  if(!label||input.readOnly)continue;
  const fallback=bounds(input.id);
  const initial=Number(input.value);
  const min=input.min===''?fallback[0]:Number(input.min),max=input.max===''?fallback[1]:Number(input.max);
  const rawStep=Number(input.step),step=rawStep>0?rawStep:Math.max(.001,Math.min(.1,(max-min)/200));
  const range=document.createElement('input'),value=document.createElement('output'),control=document.createElement('span');
  range.type='range';range.id=input.id+'Slider';range.disabled=input.disabled||max<=min;
  range.min=String(Math.min(min,initial));range.max=String(Math.max(max,initial));
  // 用控件的原步长验证数值。允许保留旧工程中超过默认量程的输入。
  range.step=String(step);range.value=String(input.value===''?Math.max(min,Math.min(max,initial)):initial);
  range.setAttribute('aria-label',label.firstChild?.textContent?.trim()||input.id);
  value.htmlFor=range.id;control.className='inspectorSlider';
  function refresh(){
   value.value=input.value===''?'自动':input.value;
   range.setAttribute('aria-valuetext',value.value);
  }
  range.oninput=()=>{input.value=range.value;refresh();};
  const commit=()=>{
   const focused=document.activeElement===range;
   input.dispatchEvent(new Event('change',{bubbles:true}));
   if(focused)document.getElementById(range.id)?.focus({preventScroll:true});
  };
  range.onchange=commit;
  // 旧面板用数值字段来接秒数、帧号等校验。每次滑动结束才提交，撤销只退一次。
  input.hidden=true;input.tabIndex=-1;control.append(range,value);input.after(control);
  if(input.placeholder==='自动'){
   const automatic=document.createElement('button');automatic.type='button';automatic.textContent='自动';automatic.title='恢复自动计算';
   automatic.onclick=event=>{event.preventDefault();input.value='';refresh();commit();};control.append(automatic);
  }
  refresh();
 }
 for(const range of host.querySelectorAll('input[type=range]'))enableWheelNudge(range);
}
