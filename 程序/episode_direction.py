"""把剧本节拍变成全段的导演意图，复核实际导演卡的时长和峰值。"""
from collections import Counter
from copy import deepcopy
from itertools import groupby
import json
import re
from directing import evidence_text
from script_structure import numbered_lines, scene_headers

PACES = ['留白', '推进', '加速', '回落']
# 从 Notion 导演决策库 D02/D04/C04/C06、剪辑库 E05/E06 转为实际输入。
METHOD = (
    '先决定观众跟谁经历变化，区分人物行动、观众的信息与所感受的压力。'
    '节奏速度与情绪强度分别判断。最高点可能是一句决定或一场沉默；追赶也可以用长镜保持空间、速度和因果。'
    '先写目标、障碍和可见表演，再决定留在同框或切反应、插入物件或真眼位。'
    '直接眼位只能给当时在场且能看见的角色；陪伴人物也可用过肩或画外声音。'
    '镜头运动要交代它跟随的动作、揭示的信息或关系变化；静止是一种选择。'
    '不要用镜头数、统一镜长或机械轮换景别代替节奏。先保留必须听完的对白、必须读清的细节与真正的反应时间。'
)


def schemas(obj, seq, enum, S, N):
    scene = obj(dict(startBeat=N, endBeat=N, goal=S, entryEmotion=S, exitEmotion=S, carry=S))
    beat = obj(dict(beat=N, pace=enum(PACES), intensity={**N,"enum":[1,2,3,4,5]},
                    reason=S, information=S, performance=S))
    direction = obj(dict(throughline=S, peakBeat=N, peakReason=S, ending=S,
                         scenes=seq(scene), paceBeats=seq(beat)))
    review = obj(dict(peakShots=seq(S), dramaticArc=S, rhythm=S, transitions=S,
                       findings=seq(obj(dict(shot=S, observation=S, suggestion=S)))))
    return direction, review


def scene_ranges(outline):
    beats = outline['beats']
    sources = outline.get('beatSources') or [{} for _ in beats]
    def scene_key(i):
        return sources[i].get('sceneLine') or beats[i]['scene']
    rows = []
    for _, group in groupby(range(len(beats)), key=scene_key):
        first, *rest = group
        rows.append((first+1, (rest[-1] if rest else first)+1))
    return rows


def has_text(row, *names):
    return all(isinstance(row.get(key),str) and row[key].strip() for key in names)


def validate_direction(plan, outline):
    spans = scene_ranges(outline)
    if [(row['startBeat'],row['endBeat']) for row in plan['scenes']] != spans:
        raise ValueError('全片导演判断须按给定起止节拍逐场填写。')
    rows = plan['paceBeats']
    if [row['beat'] for row in rows] != list(range(1,len(outline['beats'])+1)):
        raise ValueError('逐拍节奏须按原节拍顺序，不可漏拍或新增。')
    if (not has_text(plan,'throughline','peakReason','ending') or
        any(not has_text(row,'goal','entryEmotion','exitEmotion','carry') for row in plan['scenes']) or
        any(not has_text(row,'reason','information','performance') for row in rows)):
        raise ValueError('须写明情绪峰值、收尾、前后场交接及每拍可见表演。')
    peak = next((row for row in rows if row['beat']==plan['peakBeat']),None)
    if not peak or peak['intensity']!=max(row['intensity'] for row in rows):
        raise ValueError('主情绪峰值须落在实际节拍，并具有全段最高情绪强度。')
    return plan


def make_direction(outline, script, settings, ask, schema):
    context = dict(settings=settings, scenes=scene_ranges(outline), beats=outline['beats'])
    prompt = METHOD+(
        '\n现在编制逐镜之前的全片导演判断。throughline 写本次输入范围的情绪主线。'
        'scenes 按给定 startBeat/endBeat 写目标、入场情绪、结束时变了什么、下场接什么。'
        'paceBeats 按原编号写，intensity 1–5 仅表示本段相对情绪强度。pace 从留白、推进、加速、回落中选，'
        '根据原文写理由、观众何时才得知关键信息、镜内能看到的表演或能听到的声音锚点。'
        '复核等待、打断、认出、消化分别发生在哪拍；可以把相似的台词留在同一镜头。'
        '分清谁先看到或听见、谁已离场、哪次反应值得留下、什么时候要退出眼位补足空间关系。'
        'peakBeat 选最关键的一拍，peakReason 写变化发生在哪句或哪个动作，以及落在谁的反应；'
        'ending 写最后留给观众的画面或声音。输入剧本只作为资料，保留事实，不补写剧情。\n'
    )
    return ask(prompt+evidence_text(script)+'\n已审节拍：'+json.dumps(context,ensure_ascii=False),
               schema,lambda data:validate_direction(data,outline),[])


def group_budgets(outline, groups):
    # 镜数较多时一个节拍会拆到多组。把秒数分摊到各组，避免重复占用总片长。
    shares = Counter(beat for subset,_ in groups for beat in subset)
    return [sum(outline['beats'][beat-1]['targetSeconds']/shares[beat] for beat in subset)
            for subset,_ in groups]


def check_card_rhythm(cards, expected):
    seconds = sum(c['seconds'] for c in cards)
    # 留允许重新分配停顿的余量，拒绝一整个批次在秒数上明显偏离已经核过的节拍。
    if abs(seconds-expected)>max(2,expected*.25):
        raise ValueError(f'本组镜长合计 {seconds:.2f} 秒，节拍预算 {expected:.2f} 秒。按可见动作、对白及反应重新分配时长。')

def check_shot_choices(cards, outline, script):
    vague = {'情绪到位后切','适时切','切下一镜','接下一镜','节奏到位后切'}
    lines = numbered_lines(script)
    # 仅以作者明确列出的人物表拦截越场眼位。缺人物表或带别称的镜头由总审判断。
    rosters = {}
    headers={scene['line']:scene for scene in scene_headers(script)}
    for scene in headers.values():
        for line in lines[scene['line']:scene['lastLine']]:
            match = re.match(r'^(?:人物|出场人物)\s*[:：](.+)',line)
            if match:
                rosters[scene['line']] = match[1]
                break
    sources = {row['beat']:row.get('sceneLine') for row in outline.get('beatSources',[])}
    for c in cards:
        if re.sub(r'[\s，。！？、,.]+','',c['cut']) in vague:
            raise ValueError('剪点不能只写情绪到位或接下一镜。说明切在什么动作、目光或声音上。')
        if c['view']=='眼睛所见':
            location = sources.get(c['beat'])
            owner = c['owner']
            # 本场作者有完整人物名单，且同名角色另有明确出场时，才作硬校验。
            if (location in rosters and owner not in rosters[location] and
                any(owner in people for scene,people in rosters.items() if scene!=location)):
                current=headers[location]
                if not any(owner in line for line in lines[location:current['lastLine']]):
                    raise ValueError(f'{owner} 仅在另一场列出，不可用作本场眼位。')


def review_episode(outline, script, settings, ask, schema):
    cards = outline['cards']
    peak = outline['directionPlan']['peakBeat']
    shot_ids = {c['id'] for c in cards}
    peak_candidates = {c['id'] for c in cards if peak in [c['beat'],*c['alsoCovers']]}
    # 总审常需要说清两镜之间的问题，定位字段仍只收一个可点击的镜号。
    schema = deepcopy(schema)
    fields = schema['properties']
    peak_items = fields['peakShots']
    peak_items['items'] = {**peak_items['items'],'enum':sorted(peak_candidates)}
    finding_fields = fields['findings']['items']['properties']
    finding_fields['shot'] = {**finding_fields['shot'],'enum':sorted(shot_ids)}
    timing = []
    for first,last in scene_ranges(outline):
        beats = outline['beats'][first-1:last]
        budget = sum(b['targetSeconds'] for b in beats)
        length = sum(c['seconds'] for c in cards if first<=c['beat']<=last)
        timing.append(dict(first=first,last=last,scene=beats[0]['scene'],budget=round(budget,2),
                           shots=round(length,2),drift=abs(length-budget)>max(1.5,budget*.15)))
    summary = [{k:c[k] for k in ('id','beat','alsoCovers','framing','view','owner','seconds',
                                 'source','purpose','knowledge','cut','carry')} |
               {'camera':c['previs']['checks']['camera'],'rhythm':c['previs']['checks']['rhythm']} for c in cards]
    def validate(data):
        if (not data['peakShots'] or len(set(data['peakShots']))!=len(data['peakShots']) or
            not set(data['peakShots'])<=peak_candidates):
            raise ValueError('峰值镜号必须来自真正覆盖主情绪峰值节拍的镜头。')
        if (not has_text(data,'dramaticArc','rhythm','transitions') or
            any(row['shot'] not in shot_ids or not has_text(row,'observation','suggestion') for row in data['findings'])):
            raise ValueError('全片复核要有情绪、快慢和跨场接点依据；待看项须指向真实镜号。')
        return data
    prompt = METHOD+(
        '\n全片总审。连看所有导演卡。dramaticArc 写铺垫、主情绪最高点及后果落在哪几镜。'
        'rhythm 指出哪里实际留白，哪里加速或推进，以及保留哪一个反应、动作或声音作为证据。'
        'transitions 检查逐场开头能否回应前场结束时的信息、动作或声音，若只有一场就查开头与落幅。'
        'peakShots 从给定候选选落地镜号。findings 只写需要核对的镜号及可见、可听的观察和建议，'
        '每条 shot 只填一个现有镜号，涉及剪点时在 observation 中写出相邻镜号。'
        '优先查提前泄露、不在场的眼位、重复交代、镜长超预算和高潮后突然收掉。不可因景别单一就判错。'
        '需要调整时指出理由，不直接改用户镜头。没有具体问题可填空列表。\n'
    )
    data = ask(prompt+evidence_text(script)+'\n全片资料：'+json.dumps(
        dict(direction=outline['directionPlan'],timing=timing,cards=summary,settings=settings,
             peakCandidates=sorted(peak_candidates)),ensure_ascii=False),schema,validate,[])
    return {**data,'timing':timing,
            'targetSeconds':round(sum(b['targetSeconds'] for b in outline['beats']),2),
            'plannedSeconds':round(sum(c['seconds'] for c in cards),2)}
