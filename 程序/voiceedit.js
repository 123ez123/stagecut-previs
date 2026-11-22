import {span,volume,sourceFrames,dialogueEvents} from './audio-timeline.js';
export {span,volume};
const el=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;if(cls)n.className=cls;return n;};
const clamp=(n,min,max)=>Math.max(min,Math.min(Math.max(min,max),n));
const peaksCache=new Map();
async function drawWave(canvas,line,decode){
 if(!line.clip)return;
 const {head,frames}=span(line),id=line.clip;
 // 缓存全源峰值；拖动剪点只裁波形，不反复遍历 / 解码数百万个采样。
 let promise=peaksCache.get(id);
 if(!promise){
  promise=decode(id).then(buf=>{
   const pcm=buf.getChannelData(0),count=Math.max(1,Math.min(4096,Math.ceil(pcm.length/128))),peaks=new Float32Array(count);
   for(let i=0;i<pcm.length;i++) {const k=Math.floor(i*count/pcm.length);peaks[k]=Math.max(peaks[k],Math.abs(pcm[i]));}
   return peaks;
  });
  peaksCache.set(id,promise);if(peaksCache.size>150)peaksCache.delete(peaksCache.keys().next().value);
 }
 const peaks=await promise;if(!canvas.isConnected)return;
 const ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
 const full=sourceFrames(line);
 ctx.strokeStyle='#b1e9cc';ctx.beginPath();
 for(let x=0;x<w;x++){
  const first=Math.floor((head+x/w*frames)*peaks.length/full);
  const last=Math.min(peaks.length,Math.ceil((head+(x+1)/w*frames)*peaks.length/full));let peak=0;
  for(let i=first;i<last;i++)peak=Math.max(peak,peaks[i]);
  ctx.moveTo(x,h*(.5-.48*peak));ctx.lineTo(x,h*(.5+.48*peak));
 }ctx.stroke();
}
let selection=null,lastProject=null, waveObserver=null;
export function ensembleTrack(host,project,{edit,decode,preview,stop,seek,frame,scale,snap,status}){
 const scrollTop=host.scrollTop;waveObserver?.disconnect();host.replaceChildren();
 const scroller=document.getElementById('cutScroller'),controls=document.getElementById('voiceEditPanel'),ruler=document.getElementById('editRuler');
 const total=project.shots.reduce((n,s)=>n+s.frames,0),entries=dialogueEvents(project),tracks=[...new Set([...(project.dialogueTracks||[]),...entries.map(e=>e.track)])];
 // 只解码视窗附近的波形。百镜工程在初次进入时仍可立即拖动时间线。
 const pendingWave=new WeakMap();
 waveObserver=new IntersectionObserver(records=>{
  for(const r of records){if(!r.isIntersecting)continue;const task=pendingWave.get(r.target);waveObserver.unobserve(r.target);if(task)task();}
 },{root:scroller,rootMargin:'96px'});
 const cuts=[0];for(const s of project.shots)cuts.push(cuts.at(-1)+s.frames);
 if(lastProject!==project){selection=null;lastProject=project;}
 const setPosition=(e,at)=>{if(Number.isInteger(e.line.timelineFrame)||at<e.offset||at+e.frames>e.offset+e.shot.frames)e.line.timelineFrame=at;else{e.line.frame=at-e.offset;e.line.manualFrame=true;}};
 const commit=fn=>edit(fn,{visual:false,retime:false});
 function editor(){
  controls.replaceChildren();const e=entries.find(e=>e.line===selection);controls.hidden=!e;if(!e)return;
  const {line}=e;
  const btn=(text,title,fn)=>{const b=el('button',text);b.title=title;b.setAttribute('aria-label',title);b.onclick=fn;controls.append(b);return b;};
  const info=el('b',line.speaker+' · '+line.text);info.title=line.text;controls.append(info);
  btn('▶','试听这句',()=>preview(line).catch(err=>status(err.message))).disabled=!line.clip;
  btn('■','停止试听',stop);
  function field(name,key,value,min,max,apply){
   const l=el('label',name),input=el('input');Object.assign(input,{type:'number',min,max,step:1,value});input.dataset.voice=key;
   input.onchange=()=>{if(!Number.isFinite(input.valueAsNumber)){input.value=value;return;}commit(()=>apply(clamp(Math.round(input.valueAsNumber),min,max)));};l.append(input);controls.append(l);
  }
  field('入点 f','frame',e.start,0,Math.max(0,total-e.frames),v=>setPosition(e,v));
  if(line.clip){
   field('句首 f','trimHead',e.head,Math.max(0,e.head-e.start),sourceFrames(line)-e.tail-1,v=>{setPosition(e,e.start+v-e.head);line.trimHead=v;});
   field('句尾 f','trimTail',e.tail,Math.max(0,sourceFrames(line)-e.head-total+e.start),sourceFrames(line)-e.head-1,v=>line.trimTail=v);
   field('增益 dB','gainDb',line.gainDb||0,-48,12,v=>line.gainDb=v);
  }
  const linked=!Number.isInteger(line.timelineFrame),link=btn(linked?'随镜':'独立','切换随镜移动或固定在时间线',()=>commit(()=>{
   if(linked)line.timelineFrame=e.start;
   else{line.frame=e.start-e.offset;line.manualFrame=true;delete line.timelineFrame;}
  }));link.disabled=!linked&&(e.start<e.offset||e.end>e.offset+e.shot.frames);
  const l=el('label','轨道'),which=el('select');which.setAttribute('aria-label','对白轨道');
  for(const name of tracks)which.add(new Option(name,name,name===e.track,name===e.track));which.onchange=()=>commit(()=>line.track=which.value);l.append(which);controls.append(l);
  btn(line.muted?'开启':'静音','切换此句静音',()=>commit(()=>line.muted=!line.muted));
  btn('×','关闭对白参数',()=>{selection=null;for(const n of host.querySelectorAll('.selected'))n.classList.remove('selected');editor();});
 }
 const tickStep=[1,6,12,24,48,120,240,600,1440,2880,7200].find(n=>n*scale>=58 && total/n<2000)||Math.ceil(total/1200);
 ruler.replaceChildren();
 for(let f=0;f<total;f+=tickStep){const t=el('span',Math.floor(f/24/60)+':'+String(Math.floor(f/24)%60).padStart(2,'0')+(tickStep<24?'.'+String(f%24).padStart(2,'0'):''));t.style.left=f*scale+'px';ruler.append(t);}
 ruler.onclick=ev=>seek(clamp(Math.round((ev.clientX-ruler.getBoundingClientRect().left)/scale),0,total-1));
 const lanes=new Map();
 function rowFor(track,sub){
  const row=el('div',undefined,'mixRow'),label=el('span',track+(sub?' '+(sub+1):''),'mixLabel'),lane=el('div',undefined,'mixLane');
  row.dataset.track=track;row.append(label,lane);host.append(row);
  return {lane,end:0};
 }
 for(const e of entries){
  const group=lanes.get(e.track)||[];let row=group.find(r=>r.end<=e.start);
  if(!row){row=rowFor(e.track,group.length);group.push(row);lanes.set(e.track,group);}
  row.end=e.end;
  const {line}=e,clip=el('button',undefined,'mixClip'+(line.muted?' muted':'')+(e.line===selection?' selected':'')),wave=el('canvas'),name=el('span',(line.clip?'':'待配 · ')+line.text,'mixText');
  const head=el('i',undefined,'mixHandle head'),tail=el('i',undefined,'mixHandle tail');head.title='拖动剪句首';tail.title='拖动剪句尾';
  clip.dataset.audio=e.key;clip.dataset.line=e.key.split('.')[1];clip.style.left=e.start*scale+'px';clip.style.width=Math.max(2,Math.min(e.frames,total-e.start)*scale)+'px';
  clip.title=line.speaker+' · '+line.text;clip.setAttribute('aria-label',clip.title);
  wave.width=Math.max(24,Math.min(640,Math.ceil(e.frames*scale)));wave.height=24;
  clip.append(wave,name);if(line.clip)clip.append(head,tail);row.lane.append(clip);
  pendingWave.set(clip,()=>drawWave(wave,line,decode).catch(()=>{clip.title+='（波形暂不可用）';}));waveObserver.observe(clip);
  function select(){selection=e.line;for(const n of host.querySelectorAll('.selected'))n.classList.remove('selected');clip.classList.add('selected');editor();}
  clip.onclick=select;
  clip.onpointerdown=down=>{
   if(down.button!==0)return;
   down.preventDefault();stop();
   const firstX=down.clientX,firstY=down.clientY,originScroll=scroller.scrollLeft,kind=down.target===head?'head':down.target===tail?'tail':'move';
   const full=sourceFrames(line);let state,drag=false,timer,ev=down;
   clip.setPointerCapture(down.pointerId);
   function update(){
    const delta=Math.round((ev.clientX-firstX+scroller.scrollLeft-originScroll)/scale);
    const snapTo=n=>{if(ev.altKey||!snap())return n;let best=n,distance=5/scale;for(const c of [frame(),...cuts]){if(Math.abs(c-n)<distance){distance=Math.abs(c-n);best=c;}}return best;};
    let start=e.start,h=e.head,t=e.tail,track=e.track;
    if(kind==='move'){
     start=clamp(snapTo(e.start+delta),0,total-e.frames);
     track=document.elementFromPoint(ev.clientX,ev.clientY)?.closest('.mixRow')?.dataset.track||track;
    }else if(kind==='head'){
     const newStart=clamp(snapTo(e.start+delta),Math.max(0,e.start-h),e.end-1);h+=newStart-e.start;start=newStart;
    }else{const newEnd=clamp(snapTo(e.end+delta),e.start+1,Math.min(total,e.end+t));t-=newEnd-e.end;}
    state={start,h,t,track};clip.style.left=start*scale+'px';clip.style.width=Math.max(2,(full?full-h-t:e.frames)*scale)+'px';
    const dest=[...host.querySelectorAll('.mixRow')].find(n=>n.dataset.track===track);
    clip.style.transform='translateY('+((dest?.offsetTop||0)-row.lane.parentElement.offsetTop)+'px)';
    clip.dataset.position=start+' f';clip.classList.add('dragging');
   }
   clip.onpointermove=move=>{
    ev=move;if(!drag && Math.hypot(ev.clientX-firstX,ev.clientY-firstY)<4)return;
    if(!drag){drag=true;timer=setInterval(()=>{const r=scroller.getBoundingClientRect();if(ev.clientX>r.right-16){scroller.scrollLeft+=14;update();}else if(ev.clientX<r.left+16){scroller.scrollLeft-=14;update();}},40);}
    update();
   };
   const finish=cancel=>{
    clearInterval(timer);clip.onpointermove=clip.onpointercancel=clip.onpointerup=null;
    clip.style.transform='';clip.classList.remove('dragging');delete clip.dataset.position;
    clip.style.left=e.start*scale+'px';clip.style.width=Math.max(2,e.frames*scale)+'px';
    if(cancel)return;
    if(!drag){select();return;}
    selection=e.line;commit(()=>{
     if(kind==='move'){line.timelineFrame=state.start;line.track=state.track;}
     else{setPosition(e,state.start);line.trimHead=state.h;line.trimTail=state.t;}
    });
   };
   clip.onpointerup=()=>finish(false);clip.onpointercancel=()=>finish(true);
  };
 }
 // 依轨名聚合行，同轨重叠的句子自动占用子行；普通用户不需要预设角色数量。
 for(const t of tracks){
  const group=lanes.get(t)||[rowFor(t,0)];for(const r of group)host.append(r.lane.parentNode);
 }
 if(!tracks.length)host.append(el('span','暂无对白','mixEmpty'));
 editor();host.scrollTop=scrollTop;
}
