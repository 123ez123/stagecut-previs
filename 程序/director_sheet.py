"""可编辑的逐镜导演单。原文、导演选择和真实排演参数分别保存。"""
from itertools import groupby
from math import isfinite
from directing import resolve_source,evidence_text

FRAMES=['ECU','CU','MCU','MS','WS','EWS','OTS','POV','AERIAL','TWO_SHOT']
SCALES={'ECU':'特写','CU':'近景','MCU':'近景','MS':'中景','WS':'全景','EWS':'远景','TWO_SHOT':'中景'}
LENSES={'ECU':'细节','CU':'近景','MCU':'近景','MS':'近景','WS':'全景','EWS':'全景','OTS':'过肩','AERIAL':'俯拍','TWO_SHOT':'双人'}
NOTES=('source','purpose','knowledge','blocking','entry','cut','carry','alternative')
METHOD='''按人物目的、阻力与关系改变划节拍。区分角色已知、观众已知、待揭示事实；禁止借角色视点泄露其不可能看到或听到的事。以谁看谁、哪个前景挡住哪件事、谁从哪移到哪写走位。复杂转折比较同框观察与拆出细节/反应，给出选择的代价。动作时间取决于距离与速度，反应起点以可见刺激为准。选择拍法前对照前镜出口和下镜入口；运镜明确跟谁、何时停、揭露什么。'''

def sheet_schema(obj,seq,enum,S,N):
    return obj(dict(cards=seq(obj(dict(beat=N,alsoCovers=seq(N),framing=enum(FRAMES),
        view=enum(['眼睛所见','依附人物','客观交代']),owner=S,seconds=N,**{k:S for k in NOTES})))))

def check_cards(cards,beats,script,cast,ids,quota=None):
    if not cards or quota and len(cards)!=quota:raise ValueError(f'导演单镜数不符，目标 {quota or "至少一镜"}')
    covered=set();previous=0
    for c in cards:
        indices=[c['beat'],*c['alsoCovers']]
        if any(type(i) not in (float,int) or int(i)!=i or i not in ids for i in indices):raise ValueError('镜头使用了范围外的节拍')
        if c['beat']<previous:raise ValueError('导演单节拍次序倒置')
        previous=c['beat'];covered.update(indices)
        if len({beats[int(i)-1]['scene'] for i in indices})!=1:raise ValueError('一个镜头不能跨实际场地')
        if any(not isinstance(c.get(k),str) or not c[k].strip() for k in NOTES+('owner',)):raise ValueError('导演镜头卡缺少观看目的、信息差、站位、接点或方案取舍')
        c['source']=resolve_source(c['source'],script,f'导演卡 {c.get("id",len(covered))}')
        if not isfinite(c['seconds']) or not .25<=c['seconds']<=120:raise ValueError('镜长超出范围')
        if c['framing'] not in FRAMES or c['view'] not in ['眼睛所见','依附人物','客观交代']:raise ValueError('无效构图或观察视角')
        if (c['view']=='眼睛所见')!=(c['framing']=='POV'):raise ValueError('角色眼位和 POV 构图须一致')
        if c['view']=='眼睛所见' and c['owner'] not in cast:raise ValueError('眼位须属于已定义的角色')
    if covered!=set(ids):raise ValueError('导演单存在未覆盖的节拍')
    return cards

def build_cards(outline,script,settings,groups,ask,schema,progress=None):
    cards=[];ids=set(range(1,len(outline['beats'])+1));cast=[r['name'] for r in outline['cast']]
    for i,(subset,count) in enumerate(groups,1):
        if progress:progress(f'编制导演单 · 第 {i}/{len(groups)} 组 · 节拍 {subset[0]}–{subset[-1]}')
        brief=dict(beats={n:outline['beats'][n-1] for n in subset},cast=cast,previous=cards[-2:],settings=settings)
        prompt=METHOD+'\n现在只做第一阶段导演拆镜。给以下节拍逐镜写导演卡。每张只用一条连续原文 source；purpose 写此镜观看目的，knowledge 写角色和观众的信息差，blocking 写站位与视线，entry 写入镜动作，cut 写看得见的切点，carry 写接往下一镜的状态，alternative 写备选及放弃原因（普通镜可写沿用的理由）。framing 是构图类型；只有实际从人物眼睛看才选 POV。秒数参考台词或动作。每镜一个主 beat，alsoCovers 填其余覆盖序号。'
        if count:prompt+=f'本组共 {count} 镜。'
        data=ask(prompt+'\n剧本：'+evidence_text(script)+'\n节拍：'+str(brief),schema,lambda data:{'cards':check_cards(data['cards'],outline['beats'],script,cast,subset,count)},[])
        cards.extend(data['cards'])
    for i,c in enumerate(cards,1):c['id']=f'D{i:03d}'
    check_cards(cards,outline['beats'],script,cast,ids)
    return cards

def shoot_groups(cards,beats):
    groups=[]
    for _,rows in groupby(cards,key=lambda c:beats[int(c['beat'])-1]['scene']):
        rows=list(rows)
        groups.extend(rows[i:i+8] for i in range(0,len(rows),8))
    return groups

def apply_cards(shots,cards):
    if [s.get('directorId') for s in shots]!=[c['id'] for c in cards]:raise ValueError('拍摄镜号与导演单错位，请按给定 id 原序逐镜实现')
    for s,c in zip(shots,cards):
        # 摄影、走位继续用第二阶段的米制参数，叙事选择来自已审核的导演单。
        s.update(beat=c['beat'],alsoCovers=c['alsoCovers'],source=c['source'],intent=c['purpose'],entry=c['entry'],exit=c['carry'],cut=c['cut'],seconds=c['seconds'],viewChoice=c['view'])
        s['perspective'].update(owner=c['owner'],view=c['view'])
        if c['framing'] in LENSES:s['lens']=LENSES[c['framing']]
        if c['framing'] in SCALES:s['scale']=SCALES[c['framing']]
        s['directorCard']=dict(c)

def review_cards(outline,script,ask,schema,read,progress=None):
    """逐镜稿写出后再查接缝。返修限于当前组，可同时看到组外前后镜。"""
    cards=outline['cards'];beats=outline['beats'];cast=[r['name'] for r in outline['cast']]
    notes=[];start=0
    groups=shoot_groups(cards,beats)
    for i,block in enumerate(groups,1):
        if progress:progress(f"开拍前复核 · 第 {i}/{len(groups)} 组 · {block[0]['id']}–{block[-1]['id']}")
        end=start+len(block);ids={c['id'] for c in block}
        context=dict(before=cards[start-1] if start else None,cards=cards[start:end],
                     after=cards[end] if end<len(cards) else None)
        def verify(result):
            edits=result['edits']
            if not set(e['id'] for e in edits)<=ids or len(set(e['id'] for e in edits))!=len(edits):
                raise ValueError('返修必须使用本组现有导演镜号，每镜最多一次')
            if not all(str(result[k]).strip() for k in ('knowledge','space','cut')):raise ValueError('三项复核均需写出依据')
            replacements={e['id']:e for e in edits}
            revised=[replacements.get(c['id'],c) for c in block]
            covered={n for c in block for n in [c['beat'],*c['alsoCovers']]}
            check_cards(revised,beats,script,cast,covered,len(block))
            return dict(cards=revised,checks={k:result[k] for k in ('knowledge','space','cut')},changed=list(replacements))
        result=ask('审查实际逐镜导演单。knowledge 写角色何时得知事实、观众何时看见。space 核对站位、朝向、遮挡及运动方向。cut 核对每个切点是否有可见或可听的依据。引用镜号和可观察证据。若信息提前泄漏或接点不成立，在 edits 只返回需要更改的完整卡，可填空数组。保持镜数、原文和整体顺序，组外镜头仅供参照。\n'+evidence_text(script)+'\n'+read(context),schema,verify,[])
        cards[start:end]=result['cards'];notes.append(dict(first=block[0]['id'],last=block[-1]['id'],**result['checks'],changed=result['changed']))
        start=end
    check_cards(cards,beats,script,cast,range(1,len(beats)+1))
    return notes
