// 时间线以 24 帧计时。原始录音留在工程里，首尾裁剪、音量和静音可随时还原。
export const sourceFrames=line=>Math.ceil((line.samples||0)/2000);
export function span(line){
 const full=sourceFrames(line),head=Math.max(0,Math.min(full-1,line.trimHead||0));
 const tail=Math.max(0,Math.min(full-head-1,line.trimTail||0));
 return {head,tail,frames:Math.max(0,full-head-tail)};
}
export const volume=line=>line.muted?0:10**((line.gainDb||0)/20);
export function voiceLane(host,s,{edit,decode,preview,stop,seek,status}){
 host.replaceChildren();
 const lines=s.dialogue||[], el=(tag,txt)=>{const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;return n;};
 const header=el('div');header.className='voiceTitle';header.append(el('b','对白音轨'),el('small',s.id+'　·　'+lines.length+' 句'));host.append(header);
 if(!lines.length){host.append(el('small','本镜无对白'));return;}
 const update=(line,key,value)=>edit(()=>{line[key]=value;},{visual:false,retime:false});
 lines.forEach((line,i)=>{
  const {head,tail,frames}=span(line),total=sourceFrames(line),row=el('div');row.className='voiceRow';
  const who=el('b',line.speaker),lane=el('div'),clip=el('button'),wave=el('canvas'),label=el('span',line.text);
  lane.className='voiceLane';clip.className='voiceClip'+(line.muted?' off':'');clip.dataset.line=i;clip.title=line.text+'　·　拖动调整入点，单击编辑';clip.setAttribute('aria-label',line.speaker+' '+line.text);lane.append(clip);row.append(who,lane);host.append(row);
  const width=100*frames/s.frames;clip.style.left=(100*line.frame/s.frames)+'%';clip.style.width=Math.min(100,width)+'%';clip.append(wave,label);
  if(!line.clip){label.textContent='待配音 · '+line.text;clip.disabled=true;return;}
  wave.width=400;wave.height=34;wave.setAttribute('aria-hidden','true');
  decode(line.clip).then(buf=>{
   if(!wave.isConnected)return;
   const ctx=wave.getContext('2d'),data=buf.getChannelData(0),from=Math.floor(head*buf.sampleRate/24),to=Math.min(data.length,Math.ceil((total-tail)*buf.sampleRate/24));
   ctx.strokeStyle='#9edaca';ctx.beginPath();for(let x=0;x<wave.width;x++){
    const a=Math.floor(from+(to-from)*x/wave.width),b=Math.floor(from+(to-from)*(x+1)/wave.width);let peak=0;
    for(let k=a;k<b;k++)peak=Math.max(peak,Math.abs(data[k]));
    ctx.moveTo(x,17-16*peak);ctx.lineTo(x,17+16*peak);
   }ctx.stroke();
  }).catch(()=>{wave.title='无法解码这句录音';});
  const open=()=>{
   host.querySelector('.voiceEdit')?.remove();const panel=el('div');panel.className='voiceEdit';row.after(panel);
   const btn=(name,fn)=>{const b=el('button',name);b.onclick=fn;panel.append(b);return b;};
   btn('试听',()=>preview(line).catch(e=>status(e.message)));btn('停止',stop);
   const field=(key,title,value,min,max,apply)=>{const tag=el('label',title),box=el('input');box.type='number';box.step='1';box.min=min;box.max=max;box.value=value;box.dataset.voice=key;
    box.onchange=()=>{if(!box.value.trim()||!Number.isFinite(box.valueAsNumber)){box.value=value;return;}apply(Math.max(min,Math.min(max,Math.round(box.valueAsNumber))));};tag.append(box);panel.append(tag);};
   const change=(key,v)=>{update(line,key,v);host.querySelector('[data-line="'+i+'"]')?.click();};
   field('frame','入点（帧）',line.frame,0,Math.max(0,s.frames-frames),v=>change('frame',v));
   field('trimHead','剪句首（帧）',head,Math.max(0,total-tail-(s.frames-line.frame)),total-tail-1,v=>change('trimHead',v));
   field('trimTail','剪句尾（帧）',tail,Math.max(0,total-head-(s.frames-line.frame)),total-head-1,v=>change('trimTail',v));
   field('gainDb','音量（dB）',line.gainDb||0,-48,12,v=>change('gainDb',v));
   btn(line.muted?'取消静音':'静音此句',()=>change('muted',!line.muted));panel.append(el('small',line.text));
  };
  let dragged=false;
  clip.onclick=()=>{if(dragged){dragged=false;return;}open();};
  clip.onpointerdown=e=>{
   if(e.button!==0)return;stop();dragged=false;
   const origin=e.clientX,w=lane.getBoundingClientRect().width,start=line.frame;let pos=start;clip.setPointerCapture(e.pointerId);
   clip.onpointermove=ev=>{const dx=ev.clientX-origin;if(Math.abs(dx)<4&&!dragged)return;dragged=true;pos=Math.max(0,Math.min(s.frames-frames,start+Math.round(dx*s.frames/w)));clip.style.left=100*pos/s.frames+'%';};
   clip.onpointerup=()=>{clip.onpointermove=clip.onpointercancel=clip.onpointerup=null;if(dragged&&pos!==start){update(line,'frame',pos);seek(pos);}};
   clip.onpointercancel=()=>{clip.onpointermove=clip.onpointercancel=clip.onpointerup=null;clip.style.left=100*start/s.frames+'%';dragged=false;};
  };
 });
}
