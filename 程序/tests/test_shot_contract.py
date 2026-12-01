import unittest
from copy import deepcopy
from shot_contract import check_screen,check_screen_scene,confirm_recorded_lines,place_recorded_dialogue
from voicefiles import dialogue_events

SCRIPT='''第1场：研究室｜白天
人物：泰伦、卡博士
泰伦：这里有什么？
卡博士：看那边的灯。
泰伦抬眼，伸手去按亮着的按钮。
第2场：室外｜白天
人物：泰伦
泰伦站在地面上。'''
CAST=['泰伦','卡博士']


def card(seconds=3, **screen):
    coverage=dict(actor='泰伦', subject='泰伦的目光', change='泰伦抬眼看按钮', evidence='@5',
                  revealAt=.5, readFor=1, holdQuote='', lines=[], allowTail=False)
    coverage.update(screen)
    return dict(id='D001',beat=1,seconds=seconds,framing='CU',screen=coverage,previs={'motions':[]})


class ShotContractTest(unittest.TestCase):
    def test_long_flat_shot_is_rejected_and_deliberate_long_take_remains_available(self):
        with self.assertRaisesRegex(ValueError,'静止画面'):
            check_screen(card(20),SCRIPT,'',CAST)
        check_screen(card(20),SCRIPT,'全片一镜到底',CAST)

    def test_twenty_second_reaction_does_not_hide_three_speaker_turns(self):
        lines=[{'speaker':'泰伦','text':'这里有什么？'}, {'speaker':'卡博士','text':'看那边的灯。'}]
        with self.assertRaisesRegex(ValueError,'多人轮流说话'):
            check_screen(card(20,readFor=18,lines=lines),SCRIPT,'',CAST)
        check_screen(card(20,readFor=18,lines=lines),SCRIPT,'一镜到底',CAST)

    def test_detail_at_last_tenth_of_second_is_rejected(self):
        with self.assertRaisesRegex(ValueError,'至少留 0.5 秒'):
            check_screen(card(3.2,revealAt=3.1,readFor=.1),SCRIPT,'',CAST)
        good=card(2.5,revealAt=1.5,readFor=.75)
        check_screen(good,SCRIPT,'',CAST,scene_line=1)
        self.assertEqual(good['screen']['evidence'],'泰伦抬眼，伸手去按亮着的按钮。')

    def test_adjacent_lines_are_valid_picture_evidence_in_one_scene(self):
        current=card(evidence='@4、@5')
        check_screen(current,SCRIPT,'',CAST,scene_line=1)
        self.assertIn('看那边的灯。',current['screen']['evidence'])
        with self.assertRaisesRegex(ValueError,'本场原文或连续两行'):
            check_screen(card(evidence='@5、@6'),SCRIPT,'',CAST,scene_line=1)

    def test_pre_shoot_review_cannot_adopt_evidence_from_next_scene(self):
        from director_sheet import review_cards
        from previs_rules import DIMENSIONS
        shot=card();shot.update(owner='泰伦',view='依附人物',alsoCovers=[],source='泰伦抬眼，伸手去按亮着的按钮。',
            purpose='读手的停顿',knowledge='知道灯已亮',blocking='手在灯旁',entry='向灯伸手',cut='按下时切',carry='接余光',alternative='侧面可见',
            previs={'checks':{k:'灯光和手' for k in DIMENSIONS},'motions':[]})
        book={'cards':[shot],'beats':[{'scene':'研究室'}],'cast':[{'name':'泰伦'}],'beatSources':[{'beat':1,'sceneLine':1}]}
        wrong={**shot,'screen':{**shot['screen'],'evidence':'@8'}}
        def ask(prompt,schema,check,images):
            return check(dict(edits=[wrong],knowledge='灯亮',space='手与灯',cut='触到灯'))
        with self.assertRaisesRegex(ValueError,'来自另一场'):
            review_cards(book,SCRIPT,ask,{},str)

    def test_an_ordinary_dialogue_quote_does_not_justify_a_hold(self):
        normal=card(3,holdQuote='@3')
        check_screen(normal,SCRIPT,'',CAST)
        self.assertEqual(normal['screen']['holdQuote'],'')
        with self.assertRaisesRegex(ValueError,'静止画面'):
            check_screen(card(18,holdQuote='@3'),SCRIPT,'',CAST)

    def test_screen_proof_and_actor_must_be_available_in_actual_shot(self):
        with self.assertRaisesRegex(ValueError,'来自另一场'):
            check_screen(card(evidence='@8'),SCRIPT,'',CAST,scene_line=1)
        good=card(lines=[{'speaker':'卡博士','text':'看那边的灯。'}])
        raw=dict(actions=[{'actor':'泰伦'}],dialogue=[{'speaker':'卡博士','text':'看那边的灯。'}])
        confirm_recorded_lines(raw,good)
        with self.assertRaisesRegex(ValueError,'分配不一致'):
            confirm_recorded_lines({**raw,'dialogue':[]},good)
        with self.assertRaisesRegex(ValueError,'布置站位'):
            confirm_recorded_lines({**raw,'actions':[]},good)

    def test_quoted_dialogue_has_a_budget_and_needs_complete_source_coverage(self):
        with self.assertRaisesRegex(ValueError,'分到'):
            check_screen(card(.55,revealAt=0,readFor=.5,lines=[{'speaker':'泰伦','text':'这里有什么？'}]),SCRIPT,'',CAST)
        first=card(lines=[{'speaker':'泰伦','text':'这里有什么？'}])
        with self.assertRaisesRegex(ValueError,'第 4 行对白'):
            check_screen_scene([first],SCRIPT,CAST,whole=True)
        check_screen_scene([first,card(lines=[{'speaker':'卡博士','text':'看那边的灯。'}])],SCRIPT,CAST,whole=True)

    def test_scene_allocation_can_trade_a_picture_for_denser_dialogue(self):
        from planner import scene_shot_budgets
        script='第1场：室内\n泰伦：'+'这件事我必须现在问清楚'*15+'。\n第2场：室外\n泰伦停步。'
        outline=dict(cast=[{'name':'泰伦'}],
                     beats=[{'scene':'室内'}]*5+[{'scene':'室外'}]*9,
                     beatSources=[{'beat':i,'sceneLine':1 if i<6 else 3} for i in range(1,15)])
        groups=scene_shot_budgets(outline,script,14)
        self.assertEqual([ids for ids,_ in groups],[list(range(1,6)),list(range(6,15))])
        self.assertGreater(groups[0][1],5)
        self.assertEqual(sum(n for _,n in groups),14)

    def test_real_speech_is_never_trimmed_for_the_visual_cut(self):
        first=card(2,allowTail=True,lines=[{'speaker':'泰伦','text':'这里有什么？'}])
        clip=dict(speaker='泰伦',text='这里有什么？',frame=8,clip='fixture',samples=48*2000,trimHead=0,trimTail=0)
        shots=[dict(id='S001',scene='same',frames=60,dialogue=[clip],directorCard=first),
               dict(id='S002',scene='same',frames=48,dialogue=[])]
        rows=place_recorded_dialogue(shots,[48,48])
        self.assertTrue(clip['throughCut'])
        self.assertEqual(rows[0]['tailFrames'],8)
        self.assertEqual(shots[0]['frames'],48)
        self.assertEqual(dialogue_events(dict(shots=shots))[0]['end'],56)
        variant=deepcopy(shots)
        variant[0]['frames']=60;variant[1]['scene']='another'
        variant[0]['dialogue'][0].pop('throughCut')
        result=place_recorded_dialogue(variant,[48,48])
        self.assertEqual(result[0]['kind'],'对白超出剪点')
        self.assertEqual(variant[0]['frames'],60)


class NarrativeDialogueTest(unittest.TestCase):
    def test_only_spoken_quotes_are_required(self):
        from shot_contract import authored_lines
        script='''外景　车站　日
“站住！”
站牌上写着：“末班车”。甲抬头，小声说：“你看。”
乙伸手：“给我！”
远处传来一个声音：“再等一秒。”
甲：“好。”她关上门。
甲：我刚看过《月亮》。
街坊都称她为“月亮”。他想起老信中写道：“别走。”
屏幕显示以下字幕：
“多年以后”
他收起票。'''
        self.assertEqual(list(authored_lines(script,['甲','乙'])),[
            (2,'站住！'),(3,'你看。'),(4,'给我！'),(5,'再等一秒。'),(6,'好。'),(7,'我刚看过《月亮》。')])

    def test_short_interrupted_lines_need_separate_utterances(self):
        from shot_contract import missing_spoken_lines,normalized_spoken
        wanted=[(2,'我——'),(4,'没——'),(6,'事——')]
        self.assertEqual(missing_spoken_lines(['我没事'],wanted),wanted)
        self.assertEqual(missing_spoken_lines(list('我没事'),wanted),[])
        self.assertEqual(missing_spoken_lines(['我','没来','事'],wanted),[(4,'没——')])
        self.assertEqual(missing_spoken_lines([normalized_spoken('我会回来！')],[(1,'我会回来。'),(3,'我会回来。')]),[(3,'我会回来。')])

    def test_deadline_belongs_to_same_scene_and_last_group_covering_beat(self):
        from shot_contract import speech_for_batches
        script='''外景　门口　日
“出门。”
甲推门。
外景　河岸　连续
乙收绳。
“到了。”'''
        outline={'beats':[{'source':'@3','scene':'门口'},{'source':'@5','scene':'河岸'}]}
        groups=[([1],3),([1],2),([2],1)]
        self.assertEqual(speech_for_batches(outline,script,groups,[]),[(2,'出门。',0,1),(6,'到了。',2,2)])

    def test_review_localizes_missing_quote_without_failing_previous_scene(self):
        from director_sheet import review_cards
        from previs_rules import DIMENSIONS
        script='''外景　门口　日
甲推门。
“出门。”
外景　河岸　日
甲收绳。
“到了。”'''
        shots=[]
        for i,ln,line in [(1,2,'出门。'),(2,5,'到了。')]:
            sh=card(actor='甲',evidence='@'+str(ln),lines=[] if i==2 else [dict(speaker='甲',text=line)])
            sh.update(id=f'D00{i}',beat=i,owner='甲',view='依附人物',alsoCovers=[],source='@'+str(ln),
                      purpose='看清动作',knowledge='听到对方',blocking='在门边',entry='伸手',cut='回头',carry='手放下',alternative='两人同框',
                      previs=dict(checks={k:'手与门' for k in DIMENSIONS},motions=[]))
            shots.append(sh)
        outline=dict(cards=shots,beats=[dict(scene='门口',source='@2'),dict(scene='河岸',source='@5')],cast=[dict(name='甲')])
        called=[]
        def ask(prompt,schema,verify,images):
            has_missing='restoreSpeech' in prompt.split('。\\n')[-1] and "'restoreSpeech':" in prompt
            called.append(has_missing)
            edits=[]
            if has_missing:
                sh=deepcopy(shots[1]);sh['screen']['lines']=[dict(speaker='甲',text='到了。')];edits.append(sh)
            return verify(dict(knowledge='镜内',space='动作',cut='停顿',edits=edits))
        review_cards(outline,script,ask,{},str)
        self.assertEqual(called,[False,True])
        self.assertEqual(outline['cards'][1]['screen']['lines'],[dict(speaker='甲',text='到了。')])
