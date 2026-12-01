"""把导演确认的受压、通行、事后揭示编译成可排演的实体关系。"""
import math
import re


PRESS = re.compile(r'压低|压下|压住|压着|压在|压定|受压|下压|踩下|踩低')
CROSS = re.compile(r'换.{0,2}道|改道|通行|通过|穿过|跨过|越过|经过|滚过|滑过|驶过|过桥|过板|过坡|顺着.{0,10}板')
SURFACE = re.compile(r'木板|踏板|斜板|跳板|跷跷板|桥板|吊桥|活动桥|活动平台|翻板|斜坡|坡板|舷梯')
CARRIER = re.compile(r'(?:推车|花车|板车|货车|卡车|小车|箱车|矿车|马车|餐车|压路机|叉车|推土机|滚筒)')


def support_schema(obj, seq, enum, string, number):
    return seq(obj(dict(support=string, load=string, traveller=string,
                        phase=enum(['受压通行','揭示落点']), at=number)))


def _named(name, text):
    return name and name in text


def _board_match(block, text):
    # 支撑物的全名常是“可被货车压低的卸货木板”，动作表通常只写“卸货木板”。
    return bool(text and (block['name']==text or SURFACE.search(text) and (text in block['name'] or block['name'] in text)))


def _choices(project,scene,shot):
    actions={a['actor'] for a in shot['actions']}
    cast=[r for r in project['roles'] if r['id'] in actions]
    return cast,scene.get('blocks',[])


def bind_support_contacts(project, specs):
    """显式协议优先；旧任务只在同一场有唯一且有文字证据的三方关系时回填。"""
    scenes={s['id']:s for s in project['sets']}
    for sh,spec in zip(project['shots'],specs):
        scene=scenes[sh['scene']];cast,blocks=_choices(project,scene,sh)
        nodes=cast+blocks
        card=sh.get('directorCard') or {}
        replay=bool(re.search(r'(?:回到|切回|退回)(?:先前|此前|刚才|稍早|被遮住的那一刻)|(?:重现|复现)(?:遮挡期间|先前|刚才)',card.get('entry','')))
        for row in spec.get('supportContacts',[]):
            def unique(items,name):
                exact=[item for item in items if item['name']==name]
                short=re.split(r'[（(]',name)[0]
                found=exact or [item for item in items if len(short)>=2 and short in item['name']]
                return found[0] if len(found)==1 else None
            board=unique(blocks,row['support']);runner=unique(cast,row['traveller'])
            load=unique(cast,row['load']) or unique([b for b in blocks if b is not board],row['load'])
            if board and load:
                # “花商推车，花车压板”的施力点是车轮，不能借花商脚底替代。只用原文中明确命名且唯一的机械载荷。
                evidence=PRESS.split(board.get('source',''),maxsplit=1)[0].split('。')[-1]
                carriers=[n for n in nodes if n is not board and any(alias in evidence for alias in CARRIER.findall(n['name']))]
                if len(carriers)==1 and not CARRIER.search(load['name']):load=carriers[0]
            if not (board and load and runner) or len({board['id'],load['id'],runner['id']})<3:
                continue
            if row['phase'] not in ('受压通行','揭示落点') or not math.isfinite(row['at']):continue
            # 写明重现物理过程的回看镜不能当成“已经压好”的结果镜。按独立物体的动作窗口读时刻。
            board_motion=next((m for m in card.get('previs',{}).get('motions',[]) if _board_match(board,m['object']) and m.get('distanceM',0)>0),None)
            phase='受压通行' if replay and board_motion else row['phase']
            at=board_motion.get('startSeconds',0)/max(.1,card.get('seconds') or sh['frames']/project['fps']) if phase=='受压通行' and board_motion else row['at']
            row=dict(support=board['id'],load=load['id'],traveller=runner['id'],phase=phase,at=min(1,max(0,at)))
            if row not in sh.setdefault('supportContacts',[]):sh['supportContacts'].append(row)
        if sh.get('supportContacts'):continue
        for board in blocks:
            story=board.get('source','');name=board['name']
            if not SURFACE.search(name) or not PRESS.search(story+' '+name) or not CROSS.search(story):continue
            before=PRESS.split(story,maxsplit=1)[0].split('。')[-1]
            loads=[item for item in nodes if item is not board and (_named(item['name'],before) or any(m in before for m in CARRIER.findall(item['name'])))]
            # 由过板子句绑定运动者，不能因为同一段稍后还出现另一位追赶者就改绑目标。
            clauses=re.split(r'[。！？；\n]',story)
            runners=[r for r in cast if any(re.search(re.escape(r['name'])+r'[^，。；]{0,16}(?:顺着|沿着|通过|经过|驶过|滑过|跨过|滚过|越过|换道)',clause) for clause in clauses)]
            if len(loads)!=1 or len(runners)!=1 or loads[0]['id']==runners[0]['id']:continue
            card=sh.get('directorCard') or {};screen=card.get('screen') or {};motion=card.get('previs',{}).get('motions',[])
            moving=next((m for m in motion if _board_match(board,m['object']) and m.get('distanceM',0)>0),None)
            visible=' '.join([screen.get('subject',''),screen.get('change','')])
            local=card.get('blocking','')+' '+visible
            performed=PRESS.search(local) and CROSS.search(local) and not re.search(r'已经|已在|已从|揭示|已滚|已压|压定|事后|看清.{0,8}压低',local)
            if moving:
                phase='受压通行';seconds=card.get('seconds') or sh['frames']/project['fps']
                at=moving.get('startSeconds',0)/max(.1,seconds)
            elif performed:
                phase='受压通行';at=screen.get('revealAt',0)/max(.1,card.get('seconds') or sh['frames']/project['fps'])
            elif PRESS.search(local) and CROSS.search(local):
                phase='揭示落点';at=screen.get('revealAt',0)/max(.1,card.get('seconds') or sh['frames']/project['fps'])
            else:continue
            row=dict(support=board['id'],load=loads[0]['id'],traveller=runners[0]['id'],phase=phase,at=min(1,max(0,at)))
            sh.setdefault('supportContacts',[]).append(row)

    # 有时导演单只写出事后揭示，把实际换道放在前面的遮挡镜。向前找有明确通行文字、
    # 两条实体轨迹、同一场连续时间的最近一镜。找不到就保留未解决状态，不在揭示镜重演。
    for i,sh in enumerate(project['shots']):
        for row in list(sh.get('supportContacts',[])):
            if row['phase']!='揭示落点':continue
            candidates=[]
            for earlier in reversed(project['shots'][:i]):
                if earlier['scene']!=sh['scene'] or earlier.get('continuityBreak') or earlier.get('jumpCut'):break
                items=earlier.get('supportContacts',[])
                if any(item['support']==row['support'] and item['load']==row['load'] and item['traveller']==row['traveller'] and item['phase']=='受压通行' for item in items):
                    candidates=[];break
                c=earlier.get('directorCard') or {}
                text=' '.join([c.get('blocking',''),c.get('previs',{}).get('checks',{}).get('blocking','')])
                actor=next((a for a in earlier['actions'] if a['actor']==row['traveller']),None)
                load=any(a['actor']==row['load'] for a in earlier['actions']) or any(b['id']==row['load'] for b in scenes[sh['scene']].get('blocks',[]))
                if actor and load and CROSS.search(text) and SURFACE.search(text) and math.dist(actor['start'][:2],actor['end'][:2])>.15:
                    candidates.append(earlier)
            if candidates:candidates[0].setdefault('supportContacts',[]).append({**row,'phase':'受压通行','at':0})
