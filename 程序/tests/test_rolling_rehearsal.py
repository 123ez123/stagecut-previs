import unittest
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from copy import deepcopy
from rolling_rehearsal import check_new_rolling_paths

class NewRollingPathTest(unittest.TestCase):
    def setUp(self):
        self.card={'id':'来路','seconds':7,'source':'石球沿长街向前滚动。','entry':'石球进入直道。','previs':{'motions':[
            {'object':'石球','mode':'现实','startSeconds':0,'durationSeconds':7,'distanceM':31}]}}
        self.a={'actor':'石球','action':'走','x0':2,'z0':10,'ground0':.6,'x1':2,'z1':10.55,'ground1':.59}
        self.shot={'directorId':'来路','actions':[self.a]}
    def run_check(self):return check_new_rolling_paths({'shots':[self.shot]},[self.card],self.card['source'])
    def test_certain_and_corrected(self):
        with self.assertRaisesRegex(ValueError,'31.00→0.55 米'):self.run_check()
        self.a['z1']=41;self.run_check()
    def test_uncertain_or_different_actor(self):
        original=deepcopy(self.card)
        for source in ['石球沿街原地转圈。','石球沿街滚过柱子再折返。','石球沿弯道滚过两个弯。','石球沿街并未滚动。','小孩沿街向前滚动，石球在路旁等待。']:
            self.card=deepcopy(original);self.card['source']=source;self.run_check()
        self.card=deepcopy(original);self.card['entry']='闪回到先前被遮挡的时刻';self.run_check()
        self.card=deepcopy(original);self.card['previs']['motions'][0]['durationSeconds']=4;self.run_check()
        self.card=deepcopy(original);self.a['ground1']=28;self.run_check()
    def test_verified_raw_endpoints_of_parallel_dialogue(self):
        # 首版第八镜保留在后端的米制原值。改镜号仍应检出跟拍时把世界行程缩短的问题。
        self.card.update(source='隔着一排栅栏，两人一度并排。阿栗每转一圈，脸就朝她出现一次。',blocking='桃桃坐滑追齐，隔栅追视阿栗。')
        self.card['previs']['motions'][0]['object']='阿栗'
        self.a.update(actor='阿栗',x0=-2.2,z0=10.35,x1=-2.2,z1=10.9)
        with self.assertRaisesRegex(ValueError,'阿栗.*0.55 米'):
            check_new_rolling_paths({'shots':[self.shot]},[self.card],'阿栗缩成一颗球。')
    def test_all_incoming_shots_return_in_one_correction(self):
        cards=[self.card,{**self.card,'id':'第二段'}]
        shots=[self.shot,{**self.shot,'directorId':'第二段'}]
        with self.assertRaisesRegex(ValueError,'来路.*第二段'):
            check_new_rolling_paths({'shots':shots},cards,self.card['source'])
