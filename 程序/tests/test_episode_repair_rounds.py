import unittest
from copy import deepcopy
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import planner


class EpisodeRepairRounds(unittest.TestCase):
    def setUp(self):
        self.script='灯亮起，阿宁转过脸。'
        beat=dict(scene='屋内',source=self.script,change='转脸',tempo='平稳',reason='看灯',targetSeconds=5,
                  evidence='亮灯',decision='转脸',handoff='灯光',timeReason='五个动作')
        self.notes=dict(peakShots=['D004'],dramaticArc='从暗到亮',rhythm='亮起后转脸',transitions='停在灯上')
        self.find=lambda num,level='需改':dict(shot=f'D00{num}',level=level,observation='看清接点'+str(num),suggestion='修正入画的动作')
        self.book=dict(beats=[beat],fixtures=[],cast=[dict(name='阿宁',profile='人',colorName='湖蓝')],
                       directionPlan=dict(peakBeat=1,perspectiveBeats=[]),
                       episodeReview={**self.notes,'findings':[self.find(1,'实拍核对'),self.find(4)]},cardReview=[])
        self.book['cards']=[dict(id=f'D00{i}',beat=1,alsoCovers=[],framing='CU',view='依附人物',owner='阿宁',seconds=1,
             screen=dict(subject='阿宁的脸',change='阿宁望向灯光',evidence=self.script,actor='阿宁',revealAt=.2,readFor=.5,allowTail=False,holdQuote='',lines=[]),
             previs=dict(checks={k:'脸与灯' for k in planner.DIMENSIONS},motions=[]),**{k:self.script for k in planner.NOTES}) for i in range(1,6)]

    def replies(self,steps):
        pending=iter(steps)
        def ask(prompt,schema,verify,images,**kwargs):
            current,next_number=next(pending)
            if 'edits' in schema['properties']:
                card=deepcopy(self.book['cards'][current-1]);card['blocking']+='转头时合上灯罩。'
                return verify(dict(edits=[card],knowledge='亮熄',space='灯下',cut='转过来'))
            allowed=schema['properties']['findings']['items']['properties']['shot']['enum']
            self.assertEqual(allowed,[f'D00{i}' for i in range(max(1,current-1),min(5,current+1)+1)])
            self.assertIn('这是已完成总审后的局部复审',prompt)
            if current>=3:
                with self.assertRaises(ValueError):verify({**self.notes,'findings':[self.find(1)]})
            return verify({**self.notes,'findings':[self.find(next_number)] if next_number else []})
        return ask

    def test_accepts_existing_sheet_and_resumes_without_second_model_pass(self):
        original=deepcopy(self.book)
        with TemporaryDirectory() as checkpoint:
            with patch.object(planner,'ask_codex',side_effect=self.replies([(4,None),(4,3),(3,None),(3,None)])):
                result=planner.split_ai(self.script,'',approved=self.book,outline_only=True,checkpoint=checkpoint)
            self.assertEqual(self.book,original)
            self.assertEqual([n['shot'] for n in result['episodeReview']['findings']],['D001'])
            self.assertEqual([a['id'] for a,b in zip(result['cards'],original['cards']) if a!=b],['D003','D004'])
            with patch.object(planner,'ask_codex',side_effect=AssertionError('命中修订断点不得再次请求模型')):
                saved=planner.split_ai(self.script,'',approved=self.book,outline_only=True,checkpoint=checkpoint)
                self.assertEqual(saved['cards'],result['cards'])
                self.assertIsNone(planner.split_ai(self.script,'',approved=self.book,checkpoint=checkpoint,cached_preview=True))

    def test_bounded_at_three_and_preserves_real_remaining_blocker(self):
        ask=self.replies([(4,None),(4,3),(3,None),(3,2),(2,None),(2,1)])
        with patch.object(planner,'ask_codex',side_effect=ask):
            with self.assertRaisesRegex(ValueError,'D001.*三轮'):
                planner.split_ai(self.script,'',approved=self.book,outline_only=True)

    def test_same_card_is_not_progress(self):
        with patch.object(planner,'ask_codex',side_effect=lambda p,s,c,i,**opts:c(dict(edits=[deepcopy(self.book['cards'][3])],knowledge='同前',space='灯下',cut='仍旧'))) as ask:
            with self.assertRaisesRegex(ValueError,'D004.*未更改'):
                planner.split_ai(self.script,'',approved=self.book,outline_only=True)
            self.assertEqual(ask.call_count,1)
