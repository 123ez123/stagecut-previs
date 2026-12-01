import assert from 'node:assert/strict';
import {reviewActionFrames,directorWindowFrames,reviewStagingEvidence} from '../程序/review-action-window.js';
import {guardRevision} from '../程序/repair-history.js';
const s={id:'T',frames:48,actions:[],dialogue:[],directorCard:{screen:{revealAt:1.5,readFor:.25}}};
assert.deepEqual(directorWindowFrames(s,24),[34,36,39,42]);assert.equal(reviewActionFrames(s,24),null);
s.supportContactChecks=[{pressureFrame:15,crossFrame:25}];assert.deepEqual(reviewActionFrames(s,24),[13,15,25,27]);
s.detailInsert={keyFrames:[2,18,36]};assert.deepEqual(reviewActionFrames(s,24),[1,18,36,38]);
s.closeupProps=[{id:'k',kind:'脚',name:'近足'}];s.fixtureCarry=['plank'];s.supportContacts=[{support:'plank'}];
const patched=guardRevision(s,{id:'T',actions:[],dialogue:[]},{acting:false});
for(const k of ['fixtureCarry','detailInsert','supportContacts','supportContactChecks','closeupProps'])assert.deepEqual(patched[k],s[k]);
assert.equal(reviewStagingEvidence(s).localProps[0].name,'近足');

s.detailInsert={keyFrames:[12,19,31,46]};assert.deepEqual(reviewActionFrames(s,24),[12,19,31,46]);
delete s.detailInsert;s.supportContactChecks=[{phase:'揭示落点',pressureShot:'earlier',pressureFrame:7,crossFrame:11}];
assert.equal(reviewActionFrames(s,24),null);
s.detailInsert={keyTimes:[0,.25,.75,1],keyFrames:[0,3,9,12]};assert.deepEqual(reviewActionFrames(s,24),[0,12,35,47]);

s.detailInsert={keyTimes:[0,.10,.20,.25],leadEnd:.25};assert.deepEqual(reviewActionFrames(s,24),[0,11,12,30]);

delete s.detailInsert;s.supportContactChecks=[{phase:'受压通行',touchFrame:4,pressureFrame:11,crossFrame:14}];assert.deepEqual(reviewActionFrames(s,24),[3,4,11,14]);
