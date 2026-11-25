"""使用本地模拟模型验证真实阶段、重试和进程等待，不占用用户正在运行的拆镜。"""
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import planner


class OutlineProgressTests(unittest.TestCase):
    def test_progress_for_retries_groups_and_validated_results(self):
        script='灯灭了。'*30
        beat=dict(scene='室内',source=script,change='暗下',tempo='舒缓',reason='仅用于模型的细节',targetSeconds=3,
                  emotion=dict(owner='观众',before='平静',after='警觉',trigger='灯灭',view='客观交代',why='停顿',release='黑场'),
                  timeReason='静置收尾',evidence='灯灭',decision='停下',handoff='黑场')
        outline=dict(beats=[beat,dict(beat,scene='屋外')],fixtures=[],cast=[])
        card=dict(beat=1,alsoCovers=[],framing='WS',view='客观交代',owner='观众',seconds=.5,
                  previs=dict(checks={k:'画面保持' for k in planner.DIMENSIONS},motions=[]),
                  **{k:script for k in planner.NOTES})
        card_groups=[dict(cards=[card]*7),dict(cards=[dict(card,beat=2)]*6)]
        review=dict(edits=[],knowledge='可见',space='可见',cut='落在黑场')
        changed_review=dict(review,edits=[dict(card,id='D001',framing='CU',purpose='看清停顿')])
        direction=dict(throughline='从明到暗',peakBeat=2,peakReason='屋外灯灭时确认断电',ending='黑场',
                       perspectiveBeats=[],
                       scenes=[dict(startBeat=n,endBeat=n,goal='找灯',entryEmotion='等待',exitEmotion='警觉',carry='灯变暗') for n in (1,2)],
                       paceBeats=[dict(beat=n,pace='留白',intensity=n,reason='等灯变化',information='只看光源',performance='光灭后保持') for n in (1,2)])
        episode=dict(peakShots=['D008'],dramaticArc='灯灭成为峰值',rhythm='停在黑场',transitions='光线跨场衔接',findings=[])
        replies=[{},outline,direction,*card_groups,changed_review,review,episode]
        events=[];legacy=[]
        with tempfile.TemporaryDirectory() as checkpoint, \
             patch.object(planner.ai,'active',return_value=dict(provider='compatible',baseUrl='http://local.invalid',model='test')), \
             patch.object(planner.ai,'chat',side_effect=[json.dumps(r) for r in replies]) as chat:
            result=planner.split_ai(script,'全片13镜',progress=legacy.append,checkpoint=checkpoint,
                                    outline_only=True,progress_event=events.append)
            self.assertEqual(chat.call_count,8)
            # 输入完全相同，已通过校验的节拍初稿可复用真实断点。
            cached=[]
            # 第二组连接失败；重新进入时取回已验的第一组，继续第二组和两组剪点复核。
            chat.side_effect=[json.dumps(direction),json.dumps(card_groups[0]),RuntimeError('连接中断')]
            with self.assertRaisesRegex(RuntimeError,'连接中断'):
                planner.split_ai(script,'全片13镜',checkpoint=checkpoint,outline_only=True,progress_event=cached.append)
            cached.clear()
            chat.side_effect=[json.dumps(r) for r in [card_groups[1],review,review,episode]]
            planner.split_ai(script,'全片13镜',checkpoint=checkpoint,outline_only=True,progress_event=cached.append)
            self.assertEqual(len([e for e in cached if e['state']=='cached']),3)
        self.assertEqual(result['episodeReview']['peakShots'],['D008'])
        self.assertEqual(result['cards'][0]['id'],'D001')
        self.assertEqual(result['cards'][-1]['id'],'D013')
        self.assertTrue(any(e['state']=='retrying' and e['attempt']==1 for e in events))
        self.assertTrue(any(e['state']=='waiting' and e['attempt']==2 for e in events))
        self.assertEqual(list(dict.fromkeys(e['phase'] for e in events)),['beats','cards','review'])
        self.assertIn('全片导演判断 · 快慢、情绪峰值与收尾',legacy)
        self.assertIn('全片节奏总审 · 情绪峰值、快慢与跨场衔接',legacy)
        self.assertTrue(any(e['phase']=='cards' and e.get('group')==2 and e['groups']==2
                            and e['completedCards']==7 and e['beats']==2 for e in events))
        self.assertTrue(any(e['phase']=='review' and e.get('group')==2 and e['reviewedCards']==7 for e in events))
        self.assertEqual((events[-1]['state'],events[-1]['reviewedCards']),('ready',13))
        beat_previews=[e['previewBeats'] for e in events if 'previewBeats' in e]
        self.assertEqual([rows[0]['change'] for rows in beat_previews],['暗下'])
        self.assertEqual(set(beat_previews[0][0]),{'scene','change','source'})
        self.assertEqual(beat_previews[0][0]['source'],script[:63]+'…')
        card_previews=[e['previewCards'] for e in events if 'previewCards' in e]
        self.assertEqual([len(rows) for rows in card_previews],[7,13,13])
        self.assertEqual(card_previews[0][-1]['id'],'D007')
        self.assertEqual(card_previews[-1][-1]['id'],'D013')
        self.assertEqual(card_previews[-1][0],dict(id='D001',framing='CU',purpose='看清停顿'))
        self.assertFalse(any('previewBeats' in e or 'previewCards' in e for e in events
                             if e['state'] in ('waiting','retrying','validating')))
        self.assertNotIn('仅用于模型的细节',str(events))

    def test_cli_status_only_emits_allowlisted_activity(self):
        with tempfile.TemporaryDirectory() as tmp:
            cli=Path(tmp)/'fake-codex'
            cli.write_text('#!'+sys.executable+'\n'+
                'import json,sys\nfrom pathlib import Path\n'
                'assert "--json" in sys.argv and sys.argv[-1]=="-"\n'
                'assert "私密原文" in sys.stdin.read()\n'
                'print(json.dumps({"type":"thread.started","thread_id":"sensitive-id"}),flush=True)\n'
                'print(json.dumps({"type":"turn.started"}),flush=True)\n'
                'print(json.dumps({"type":"error","message":"Reconnecting... 1/5 private"}),flush=True)\n'
                'print(json.dumps({"type":"item.completed","item":{"type":"reasoning","text":"sensitive-thought"}}),flush=True)\n'
                'Path(sys.argv[sys.argv.index("-o")+1]).write_text(\'{"status":"ok"}\')\n')
            cli.chmod(0o700)
            events=[]
            with patch.object(planner.ai,'cli_path',return_value=str(cli)):
                result=planner.ask_codex('私密原文',planner.obj(dict(status=planner.S)),lambda x:x,
                    connection={'provider':'codex'},timeout=4,progress_event=events.append)
            self.assertEqual(result,{'status':'ok'})
            details=[e['detail'] for e in events]
            self.assertIn('本机 Codex 已建立会话',details)
            self.assertIn('本机 Codex 正在重新连接（1/5）',details)
            self.assertEqual(events[-1]['state'],'validating')
            for secret in ['私密原文','sensitive-id','sensitive-thought','private']:
                self.assertNotIn(secret,str(details))

    def test_silent_cli_timeout(self):
        with self.assertRaises(subprocess.TimeoutExpired):
            planner.run_codex_progress([sys.executable,'-c','import time; time.sleep(5)','-'],
                                       '测试',.2,lambda d:self.fail(d))
