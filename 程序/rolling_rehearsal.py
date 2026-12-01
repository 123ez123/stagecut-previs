"""只在新模型交回镜头时复核明确的单向滚动；旧工程和已接收的本地排演可照常打开。"""
import math
import re

# 曲线、折返、原地转或换时空时，端点之间的直线不能倒推出真实路程。
UNCERTAIN_PATH = re.compile(r'折返|往返|绕圈|绕行|绕柱|盘旋|弯道|转弯|弧线|曲线|蛇形|之字|原地.{0,5}(?:转|旋|滚)|回到(?:起点|原位)|冲回原处')
TIME_CUT = re.compile(r'跳时|跳切|闪回|插叙|时间跳|(?:切|回)到(?:此前|先前|片刻前)|切回(?:当下|现在|刚才)')
FORWARD = re.compile(r'沿.{0,10}(?:坡|街|路|槽|直线|轨道)|顺.{0,6}(?:坡|街|路|槽)|下坡|向前|前滚|下滚|同向|直滚|直道|并排|下游')
ROLL = r'(?:滚动|滚过|滚出|滚到|滚下|下滚|前滚|继续滚|滚向|滚入|滚约|每转一圈)'


def check_new_rolling_paths(raw, cards, script):
    by_id={card['id']:card for card in cards}
    misses=[]
    for shot in raw.get('shots',[]):
        card=by_id.get(shot.get('directorId'))
        if not card or TIME_CUT.search(str(card.get('entry',''))):continue
        screen=card.get('screen',{});previs=card.get('previs',{});checks=previs.get('checks',{})
        active='。'.join(str(v) for v in (
            card.get('blocking',''),checks.get('blocking',''),checks.get('physics',''),
            screen.get('change',''),card.get('source',''),card.get('entry','')))
        if UNCERTAIN_PATH.search(active) or not FORWARD.search(active):continue
        for action in shot.get('actions',[]):
            actor=action['actor']
            if action.get('action') not in ('走','跑') or action.get('jumpHeight') or action.get('teleport') or action.get('elastic'):continue
            rows=[m for m in previs.get('motions',[]) if m.get('object')==actor]
            if len(rows)!=1:continue
            m=rows[0];span=m.get('durationSeconds',0);meters=m.get('distanceM',0)
            if m.get('mode')!='现实' or meters<4 or span<=0 or abs(m.get('startSeconds',0))>1/24 or abs(span-card.get('seconds',0))>1/24:continue
            # 姓名必须连到本镜的滚动证据，防止把同行跑步者也判成滚动。球的自转只有在剧本已确认其滚动身份时才成立。
            name=re.escape(actor)
            clauses=[c for c in re.split(r'[。！？；，、\n]',active) if re.search(name+r'.{0,14}?'+ROLL,c)]
            if not any(not re.search(r'(?:没|未|不|假装|好像).{0,3}滚',c) and
                       ('每转一圈' not in c or re.search(name+r'[^。；！？\n]{0,14}(?:缩成|蜷成|团成|沿.{0,4}坡滚)',script)) for c in clauses):continue
            # 当前模型协议仅能提交本镜世界坐标两端。落差计入斜坡真实距离，不会把竖向滚落误报为水平短移。
            actual=math.dist((action['x0'],action.get('ground0',0),action['z0']),
                             (action['x1'],action.get('ground1',0),action['z1']))
            if actual<meters*.35 and meters-actual>2:
                misses.append(f"{card['id']} {actor} {meters:.2f}→{actual:.2f} 米")
    if misses:
        # 一次给齐本批差额，避免模型每重试一次只修一镜，白白用光有限重试。
        raise ValueError('滚动路程（导演→实际）：'+'；'.join(misses)+
                         '。按全场坐标调整 x0/z0、x1/z1 和跟拍机位，保持前后镜衔接。')
