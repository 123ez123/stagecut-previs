import copy
import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from portable_support import bind_portable_supports, resting_offset


def scene():
    box=dict(id='c',name='收纳盒',x=8.5,y=0,z=0,w=.5,h=.38,d=.4)
    table=dict(id='t',name='工作台',x=0,y=0,z=0,w=2.4,h=.6,d=1.5)
    shots=[dict(scene='房间',frames=96,actions=[],directorCard=dict(id=f'D{i:03}')) for i in (1,2,3)]
    shots[0]['prop']=dict(name='收纳盒',toActor='甲')
    shots[1].update(prop=dict(name='检测仪',fromActor='甲',at=.7),actions=[dict(actor='甲',start=[-.35,.25,90],end=[-.35,.25,120])],
                    events=[dict(kind='放下',target='工作台',at=.3),dict(kind='取物',target='挂钩',at=.7)])
    shots[1]['directorCard']['previs']=dict(motions=[dict(object='收纳盒',distanceM=.65)])
    shots[2]['events']=[dict(kind='取物',target='收纳盒',at=.2)]
    return dict(sets=[dict(id='房间',blocks=[box,table])],shots=shots)


class PortableSupportTests(unittest.TestCase):
    def test_distinct_events_carry_container_and_leave_library_position(self):
        p=scene();bind_portable_supports(p);s=p['shots'][1]
        self.assertEqual(s['fixtureCarry'],['c'])
        self.assertEqual(s['events'][1]['forProp'],True)
        self.assertNotIn('forProp',s['events'][0])
        self.assertEqual(s['fixtureKeys']['c'][0],[0,-8.6,.6,.25,0,0,0])
        self.assertEqual(p['sets'][0]['blocks'][0]['x'],8.5)
        done=copy.deepcopy(p);bind_portable_supports(p);self.assertEqual(p,done)

    def test_no_inference_if_missing_shot_ambiguous_release_or_manual_layout(self):
        cases=[lambda a:a[2]['directorCard'].update(id='D005'),lambda a:a[2].update(scene='次日'),
               lambda a:a[1]['directorCard'].update(previs={}),lambda a:a[1]['events'].append(dict(kind='放下',target='桌',at=.4)),
               lambda a:a[1].update(fixtureKeys={'c':[[0,1,2,3,0,0,0]]}),lambda a:a[1]['actions'][0].update(end=[3,1,0]),
               lambda a:a[1].update(repairLocks=dict(acting=True))]
        for change in cases:
            p=scene();change(p['shots']);before=copy.deepcopy(p);bind_portable_supports(p);self.assertEqual(p,before)

    def test_rotated_support_and_unreachable_or_undersized_surface(self):
        box,table=scene()['sets'][0]['blocks'];table.update(yaw=90)
        offset=resting_offset(box,table,[.2,.3,0])
        self.assertIsNotNone(offset);self.assertAlmostEqual(offset[1],.6)
        self.assertIsNone(resting_offset(box,table,[9,2,0]))
        table['d']=.1;self.assertIsNone(resting_offset(box,table,[0,0,0]))

def transfer_scene():
    p = scene()
    p['fps'] = 24
    p['roles'] = [dict(id='甲', name='技师', height=1.66, profile='人')]
    p['sets'][0]['blocks'].append(dict(id='r', name='检测仪', x=0, y=2.2, z=0, w=.28, h=.2, d=.28))
    prev, release, receive = p['shots']
    release['prop']['toActor'] = '甲'
    receive.update(prop=dict(name='芯片', fromActor='甲', toActor='甲', at=.2),
                   actions=[dict(actor='甲', start=[-.35,.25,120], end=[-.35,.25,120], groundLevels=[.6,.6])],
                   exit='检测仪仍由技师继续托稳。',
                   events=[dict(kind='取物',target='收纳盒',at=.2),dict(kind='放下',target='检测仪',at=.6)])
    receive['directorCard'].update(screen=dict(actor='技师'),
                                   previs=dict(motions=[dict(object='芯片',mode='现实',distanceM=.28,
                                                            startSeconds=.8,durationSeconds=1.6)]))
    return p


class HeldContainerTests(unittest.TestCase):
    def test_director_distance_between_contacts_is_preserved_locally(self):
        import math
        p = transfer_scene()
        bind_portable_supports(p)
        shots = p['shots']
        source, table, receiver = p['sets'][0]['blocks']
        def contact(b, track):
            return (b['x']+track[1], b['y']+b['h']+track[2], b['z']+track[3])
        start = contact(source, shots[1]['fixtureKeys']['c'][0])
        end = contact(receiver, shots[2]['fixtureKeys']['r'][0])
        self.assertAlmostEqual(math.dist(start,end), .28)
        self.assertGreaterEqual(end[1]-receiver['h'], start[1])
        self.assertNotIn('fixtureCarry', shots[2])
        self.assertEqual(receiver['y'], 2.2)
        done = copy.deepcopy(p)
        bind_portable_supports(p)
        self.assertEqual(p, done)

    def test_unverified_transfer_or_native_or_manual_placement_is_preserved(self):
        cases = {
            '无承托证据': lambda r,n,m: n.update(exit='技师看向检测仪。'),
            '其他承托物': lambda r,n,m: n.update(exit='技师托稳收纳盒，看向检测仪。'),
            '容器已放回': lambda r,n,m: n.update(exit='技师托稳检测仪。技师将检测仪放回桌上。'),
            '换人': lambda r,n,m: n['prop'].update(toActor='乙'),
            '两条距离': lambda r,n,m: n['directorCard']['previs']['motions'].append(dict(m)),
            '缺少距离': lambda r,n,m: m.pop('distanceM'),
            '非现实': lambda r,n,m: m.update(mode='夸张'),
            '接触不同步': lambda r,n,m: m.update(startSeconds=1.8),
            '实拍分段': lambda r,n,m: n.update(takeWindows=[{}]),
            '手动身段': lambda r,n,m: n['actions'][0].update(takeKeys=[[0]]),
            '手动场面': lambda r,n,m: n.update(repairLocks={'acting':True}),
            '手动持物': lambda r,n,m: n['prop'].update(manualPlacement=True),
            '手动支承面': lambda r,n,m: n.update(fixtureKeys={'r':[[0,3,2,1,0,0,0]]}),
            '原有承托关系': lambda r,n,m: r.update(supportId='t'),
            '原生落位可达': lambda r,n,m: r.update(x=-.3,y=1,z=.4),
            '取物点不在演员身边': lambda r,n,m: n['actions'][0].update(start=[8,0,0], end=[8,0,0]),
            '手距不够': lambda r,n,m: m.update(distanceM=2.5),
            '歧义接触': lambda r,n,m: n['events'].append(dict(n['events'][0])),
        }
        for label, change in cases.items():
            with self.subTest(label=label):
                p = transfer_scene()
                receive = p['shots'][2]
                change(p['sets'][0]['blocks'][-1], receive, receive['directorCard']['previs']['motions'][0])
                before = copy.deepcopy(receive)
                bind_portable_supports(p)
                self.assertEqual(receive, before)

    def test_no_local_pose_inside_solid_block(self):
        p = transfer_scene()
        p['sets'][0]['blocks'].append(dict(id='wall',name='挡板',x=0,y=.6,z=0,h=3,w=3,d=3))
        bind_portable_supports(p)
        self.assertNotIn('fixtureKeys', p['shots'][2])
