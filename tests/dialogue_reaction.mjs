import assert from 'node:assert/strict';
import {conformSpokenReactions,eyeOpenAt} from '../程序/dialogue-reaction.js';
import {reviewActionFrames} from '../程序/review-action-window.js';
const project=()=>({fps:24,roles:[{id:'listener',name:'听者',profile:'幻想'}],shots:[{
 id:'A',frames:52,actions:[{actor:'listener',poseCues:[{name:'轻眨一次重新睁开',signal:26,delay:3,attack:2,hold:1,release:3}]}],
 directorCard:{screen:{actor:'听者',change:'听者听完告别后轻眨一次',revealAt:1.22,readFor:.78,allowTail:false,
    lines:[{speaker:'说话者',text:'明早见。'}]}},dialogue:[{speaker:'说话者',text:'明早见。',clip:'ready',samples:72960,frame:11}]}]});
const p=project(),s=p.shots[0],audio=JSON.stringify(s.dialogue);
conformSpokenReactions(p);
assert.deepEqual(s.reactionTiming,{actor:'listener',audioEndFrame:48,startFrame:51,peakFrame:53,settledFrame:57,readFrames:19,fromFrames:52,toFrames:70});
assert.deepEqual(reviewActionFrames(s,24),[47,51,53,58]);
assert.deepEqual([47,51,53,58].map(f=>eyeOpenAt(s.actions[0].poseCues,f)),[1,1,.1,1]);
assert.equal(JSON.stringify(s.dialogue),audio);assert.equal(s.directorCard.screen.revealAt,1.22);
const once=structuredClone(p);conformSpokenReactions(p);assert.deepEqual(p,once);
for(const modify of [
 s=>s.directorCard.screen.change='听者听着音乐轻眨一次',
 s=>s.directorCard.screen.change='他没等说完就轻眨',
 s=>s.directorCard.screen.change='尾字落下之前轻眨一次',
 s=>s.directorCard.screen.change='听完之后始终不眨眼',
 s=>s.actions[0].poseCues[0].name='保持注视，不眨眼',
 s=>s.dialogue[0].manualFrame=true,
 s=>s.dialogue[0].timelineFrame=1,
 s=>s.dialogue[0].trimTail=2,
 s=>s.directorCard.screen.allowTail=true,
 s=>s.dialogue[0].clip=null,
 s=>s.repairLocks={acting:true},
 s=>s.actions[0].poseCues=[],
 s=>s.dialogue.push({...s.dialogue[0]}),
]){
 const q=project();modify(q.shots[0]);const original=structuredClone(q);conformSpokenReactions(q);assert.deepEqual(q,original);
}
const ordinary=project();ordinary.shots[0].directorCard.screen.change='听完这句后点头';ordinary.shots[0].actions[0].poseCues[0].name='点头';ordinary.shots[0].actions[0].poseCues[0].pitch=12;conformSpokenReactions(ordinary);assert.equal(ordinary.shots[0].frames,70);assert.equal(eyeOpenAt(ordinary.shots[0].actions[0].poseCues,53),null);
console.log('通过：实录后反应落帧、白模眨眼开合、审片关键帧、普通停顿与手调对白不受影响。');
