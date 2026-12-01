// 预览解码与导出都使用 48kHz 的时间尺。保留录音原文件，避免每次保存或移动时重复压缩。
export function chooseRecording(){
 return new Promise(resolve=>{
  const picker=document.createElement('input');
  picker.type='file';picker.accept='.wav,.mp3,.m4a,.aac,.ogg,.flac';
  picker.onchange=()=>resolve(picker.files[0]||null);
  picker.oncancel=()=>resolve(null);
  picker.click();
 });
}
export async function readRecording(file){
 if(!file.size||file.size>32*1024*1024)throw Error('请选择小于 32 MB 的录音文件。');
 const bytes=await file.arrayBuffer();
 const context=new OfflineAudioContext(1,1,48000);
 let decoded;
 try{decoded=await context.decodeAudioData(bytes.slice(0));}
 catch{throw Error('无法读取这段录音，请选择可播放的 WAV、MP3 或 M4A 文件。');}
 if(!decoded.length)throw Error('录音没有可播放的采样。');
 const view=new Uint8Array(bytes),chunks=[];
 for(let i=0;i<view.length;i+=0x6000)chunks.push(btoa(String.fromCharCode(...view.subarray(i,i+0x6000))));
 return {clip:chunks.join(''),samples:Math.round(decoded.duration*48000),voiceProvider:'imported',voice:file.name};
}
export function replaceRecording(line,data,shotFrames){
 // 保留原来的入点、轨道、静音和音量。替换成短录音时，使原剪口落在新文件长度之内。
 Object.assign(line,data);
 const frames=Math.ceil(data.samples/2000);
 line.trimHead=Math.max(0,Math.min(line.trimHead||0,frames-1));
 line.trimTail=Math.max(0,Math.min(line.trimTail||0,frames-line.trimHead-1));
 if((line.frame||0)+frames-line.trimHead-line.trimTail>shotFrames)line.throughCut=true;
 for(const k of ['model','emotionSource','voicePending','replaceLocalVoice','reuseVoiceIndex','wpm'])delete line[k];
}
