import {span} from './audio-timeline.js';

export function generatedReference(line){
 if(line.voiceProvider)return ['minimax','qwen-local','macos','espeak'].includes(line.voiceProvider);
 // 旧 eSpeak 工程没有来源字段；有明确来源时不能把导入文件名当成声库名。
 return /^cmn(?:\+|$)/.test(line.voice||'');
}
async function fingerprint(clip){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(clip));
 return Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('');
}
export async function referenceRequests(groups){
 const requests=[];
 for(const {s,lines} of groups){
  const dialogue=[];
  for(const line of lines){
   if(!s.dialogue.includes(line)||!generatedReference(line)||!line.clip||!line.text.trim())continue;
   // 给重复台词分别发号，并记下此时的音频。剪辑师随后换过录音时，旧任务应跳过这句。
   if(!line.voiceLineId||s.dialogue.some(other=>other!==line&&other.voiceLineId===line.voiceLineId))
    line.voiceLineId=crypto.randomUUID();
   dialogue.push({voiceLineId:line.voiceLineId,referenceInputHash:await fingerprint(line.clip),
    speaker:line.speaker,text:line.text,emotion:line.emotion,manualFrame:true,replaceLocalVoice:true});
  }
  if(dialogue.length)requests.push({id:s.id,frames:s.frames,tempo:s.tempo,dialogue});
 }
 return requests;
}
export const identifiedBatch=rows=>Array.isArray(rows)&&rows.length>0&&rows.every(s=>s.dialogue?.length&&
 s.dialogue.every(l=>typeof l.voiceLineId==='string'&&typeof l.referenceInputHash==='string'&&/^[0-9a-f]{64}$/.test(l.referenceInputHash)));

export async function installVoiceBatch(project,rows,{legacy=false,beforeChange}={}){
 const edits=[];let requested=0;
 for(const rendered of rows){
  const shot=project.shots.find(s=>s.id===rendered.id);
  for(const revised of rendered.dialogue){
   requested++;
   if(!shot||!revised.clip||!Number.isSafeInteger(revised.samples)||revised.samples<1)continue;
   const same=line=>line.speaker===revised.speaker&&line.text===revised.text;
   const candidates=(shot.dialogue||[]).filter(line=>same(line)&&(legacy||line.voiceLineId===revised.voiceLineId));
   // 旧任务没有句号，只在整份原稿版本匹配且这句话在镜中唯一时合入。
   if(candidates.length!==1||legacy&&rendered.dialogue.filter(same).length!==1)continue;
   const line=candidates[0],original=line.clip;
   if(!original||!generatedReference(line)||(!legacy&&await fingerprint(original)!==revised.referenceInputHash))continue;
   edits.push({shot,line,original,revised});
  }
 }
 let replaced=0,fallback=false;
 for(const {shot,line,original,revised} of edits){
  if(!project.shots.includes(shot)||!shot.dialogue.includes(line)||line.clip!==original||!generatedReference(line)||
    line.speaker!==revised.speaker||line.text!==revised.text)continue;
  // 只更新声音和声库信息。剪口用当前时间线的值，超过新录音长度时才收短。
  const keys=['clip','samples','voiceProvider','voice','model','wpm','emotion','emotionSource'];
  if(keys.every(key=>line[key]===revised[key])&&!line.voicePending)continue;
  if(!replaced)beforeChange?.();
  for(const key of keys){if(revised[key]!==undefined)line[key]=revised[key];else delete line[key];}
  delete line.voicePending;
  const cut=span(line);line.trimHead=cut.head;line.trimTail=cut.tail;
  const offset=project.shots.slice(0,project.shots.indexOf(shot)).reduce((n,s)=>n+s.frames,0);
  const start=Number.isInteger(line.timelineFrame)?line.timelineFrame-offset:(line.frame||0);
  if(start+cut.frames>shot.frames)line.throughCut=true;
  replaced++;if(line.voiceProvider==='espeak')fallback=true;
 }
 return {replaced,skipped:requested-replaced,fallback};
}
export function batchMessage(out){
 return '已替换 '+out.replaced+' 句'+(out.skipped?'，跳过 '+out.skipped+' 句':'');
}
