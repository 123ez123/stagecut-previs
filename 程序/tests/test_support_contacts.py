import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from support_contacts import bind_support_contacts


class ContactTest(unittest.TestCase):
    def example(self):
        board=dict(id='lift',kind='平台',name='可受矿车施力的活动桥板',source='矿车压下活动桥板。小鹿顺着桥板通过。')
        scene=dict(id='quarry',blocks=[board])
        actions=[dict(actor='deer',start=[0,0,0],end=[1,4,0]),dict(actor='car',start=[0,1,0],end=[1,1,90])]
        s=dict(id='G',scene='quarry',frames=72,actions=actions,directorCard=dict(seconds=3,previs=dict(motions=[
            dict(object='矿车',distanceM=2,startSeconds=0),dict(object='活动桥板',distanceM=.12,startSeconds=.5)])))
        reveal={**s,'id':'R','directorCard':dict(blocking='揭示已经压低的活动桥板，小鹿从出口越过',screen=dict(subject='矿车和桥板',change='小鹿通过'),previs=dict(motions=[]))}
        return dict(sets=[scene],shots=[s,reveal],roles=[dict(id='deer',name='小鹿'),dict(id='car',name='矿车（含随车货物）')],fps=24)
    def test_hidden_action_and_later_reveal(self):
        p=self.example()
        bind_support_contacts(p,[{},{}])
        self.assertEqual([s['supportContacts'][0]['phase'] for s in p['shots']],['受压通行','揭示落点'])
        self.assertAlmostEqual(p['shots'][0]['supportContacts'][0]['at'],1/6)
        # 移动主体的名字也会出现在支撑物名称中，但不能将车运行 2 米当作板移动 2 米。
        p['shots'][0]['directorCard']['previs']['motions'].pop()
        p['shots'][0].pop('supportContacts');p['shots'][1].pop('supportContacts')
        bind_support_contacts(p,[{},{}]);self.assertNotIn('supportContacts',p['shots'][0])
    def test_explicit_alias_and_no_unrelated_interactions(self):
        p=self.example();b=p['sets'][0]['blocks'][0];b['source']='一块桥板停放在仓库里。'
        row=dict(support='活动桥板',load='矿车',traveller='小鹿',phase='受压通行',at=.25)
        bind_support_contacts(p,[dict(supportContacts=[row]),{}]);x=p['shots'][0]['supportContacts'][0]
        self.assertEqual([x['load'],x['support'],x['traveller']],['car','lift','deer'])
        self.assertNotIn('supportContacts',p['shots'][1])

    def test_reenacted_pressure_uses_cart_instead_of_pusher(self):
        p=self.example();p['roles'].append(dict(id='porter',name='矿工'))
        shot=p['shots'][0];shot['actions'].append(dict(actor='porter',start=[0,1,0],end=[1,1,0]))
        shot['directorCard']['entry']='首帧回到先前被矿车遮住的一刻。'
        row=dict(support='活动桥板',load='矿工',traveller='小鹿',phase='揭示落点',at=.9)
        bind_support_contacts(p,[dict(supportContacts=[row]),{}])
        self.assertEqual(shot['supportContacts'][0],dict(support='lift',load='car',traveller='deer',phase='受压通行',at=1/6))
