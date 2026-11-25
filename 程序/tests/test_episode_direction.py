from pathlib import Path
import sys
import unittest

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from episode_direction import check_card_rhythm, check_shot_choices, group_budgets, review_episode, validate_direction
from planner import EPISODE_REVIEW_SCHEMA

SCRIPT = """第1场：控制室
人物：米拉
米拉等信号，手停在按钮上。
第2场：码头
人物：阿九
阿九看见备用灯亮，立即发令。"""


def outline():
    beats = [{'scene':'控制室','targetSeconds':6},{'scene':'码头','targetSeconds':3}]
    scenes = [dict(startBeat=i,endBeat=i,goal='等待',entryEmotion='担忧',exitEmotion='做出决定',carry='灯光') for i in (1,2)]
    rows = [dict(beat=i,pace=pace,intensity=i+2,reason='可以从动作看清',information='灯亮前不能确定',performance='表演留时间')
            for i,pace in [(1,'留白'),(2,'加速')]]
    plan = dict(throughline='从等待走到发令',peakBeat=2,peakReason='确认亮灯后发令',ending='留下一拍',scenes=scenes,paceBeats=rows)
    return dict(beats=beats,beatSources=[{'beat':1,'sceneLine':1},{'beat':2,'sceneLine':4}],directionPlan=plan)


def card(beat,seconds,**fields):
    return dict(id=f'D{beat:03}',beat=beat,seconds=seconds,alsoCovers=[],framing='MS',view='依附人物',
                owner='米拉',source='米拉等信号，手停在按钮上。',purpose='看清停手',knowledge='不知道结果',
                cut='手停时切',carry='进入另一场',previs={'checks':{'camera':'固定','rhythm':'停手后切'}})|fields


class EpisodeDirectionTests(unittest.TestCase):
    def test_peak_and_complete_pace_outline(self):
        book=outline()
        self.assertEqual(validate_direction(book['directionPlan'],book)['peakBeat'],2)
        book['directionPlan']['peakBeat']=1
        with self.assertRaisesRegex(ValueError,'最高情绪强度'):
            validate_direction(book['directionPlan'],book)
        book['directionPlan']['paceBeats'].pop()
        with self.assertRaisesRegex(ValueError,'不可漏拍'):
            validate_direction(book['directionPlan'],book)

    def test_rejects_long_same_rhythm_vague_cut_and_impossible_pov(self):
        book=outline()
        with self.assertRaisesRegex(ValueError,'镜长合计'):
            check_card_rhythm([card(1,90),card(2,90)],9)
        with self.assertRaisesRegex(ValueError,'说明切在什么动作'):
            check_shot_choices([card(1,6,cut='情绪到位后切。')],book,SCRIPT)
        with self.assertRaisesRegex(ValueError,'不可用作本场眼位'):
            check_shot_choices([card(1,6,view='眼睛所见',owner='阿九')],book,SCRIPT)
        # 允许有充分停顿理由的同景别，节奏并非按镜头类型计算。
        cards=[card(1,6),card(2,3)]
        check_card_rhythm(cards,9);check_shot_choices(cards,book,SCRIPT)

    def test_shared_beat_does_not_double_the_group_budget(self):
        self.assertEqual(group_budgets(outline(),[([1],8),([1,2],5)]),[3,6])

    def test_review_checks_all_groups_and_peaks_on_the_correct_shot(self):
        book=outline();book['cards']=[card(1,6),card(2,3)]
        review=dict(peakShots=['D001'],dramaticArc='确认灯亮',rhythm='等待后发令',transitions='承接灯光',findings=[])
        def ask(prompt,schema,validate,images):
            self.assertIn('D001',prompt)
            self.assertIn('D002',prompt)
            self.assertIn('留白',prompt)
            self.assertEqual(schema['properties']['peakShots']['items']['enum'],['D002'])
            self.assertEqual(schema['properties']['findings']['items']['properties']['shot']['enum'],['D001','D002'])
            with self.assertRaisesRegex(ValueError,'真正覆盖'):
                validate(review)
            return validate({**review,'peakShots':['D002']})
        result=review_episode(book,SCRIPT,'',ask,EPISODE_REVIEW_SCHEMA)
        self.assertEqual(result['plannedSeconds'],9)
        self.assertEqual(result['peakShots'],['D002'])
