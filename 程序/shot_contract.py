"""拆镜阶段分配画面要点、可读时段和台词。导演卡与实际排演共用这些约定。"""
from math import isfinite
import re
from script_structure import numbered_lines, source_span

WORD = re.compile(r"[A-Za-z0-9]+|[^\W\dA-Za-z_]")
AUTHOR_TAKE = re.compile(r'一镜到底|全程(?:只用|保持)全景|(?:全片|整片)\s*(?:共|只要|只用)?\s*(?:1|一)\s*镜')
EMPTY = {'无','主体','人物','道具','动作','情绪','气氛','反应','环境','场景','表演','对白','观众','画面','继续','延续情绪','保留情绪','更有电影感'}
AUTHOR_HOLD = re.compile(r'静候|停顿|静默|沉默|停住|凝视|持续|等候|等待|不动|良久|片刻|长镜|慢慢|缓缓|按住|紧盯|保持|僵持')
LABELS = {'人物','时间','地点','出场人物','场景','画幅','景别','摄影','机位','时长','音效'}
SCREEN_NOTE = (
    'screen 为本镜唯一主要画面任务。subject 写可架机位对准的主体或局部；change 写观众在本镜首次读到的具体变化，'
    '只写一个主要信息。evidence 引用原文，可填单个 @行号，或两个连续行号如 @7、@8。actor 填取景中心的精确角色名，拍墙、窗、道具、多人关系或主观所见时填空。'
    'revealAt 是从镜头起点数到关键画面可辨认的秒数，readFor 是从此时起连续可读的时长，两数相加不超过本镜秒数。'
    'CU、ECU、POV 至少留 0.5 秒，其他景别至少 0.4 秒；整镜短于最低时间时，应从第一帧起可读并维持全镜。小反应或局部动作要在切出前留足时间读清，'
    '不要在一镜中用大特写同时交代来回多次的空间动作；可在同场用已有槽位重新分配全景、动作、反应和细节。'
    '白模必须有对应画面元素。局部动作写清取景对象；线索如果依赖材质、细纹或复杂特效，用现有布景、持物或有色简模表达同一线索，在 blocking 写明。'
    '动作靠实体接触或机关改变路线时，blocking 点名施力者、受力物、经过该处的对象，并写接触前后的位置和可见结果。'
    '同一因果可分到相邻几镜。故意挡住真相时写清由谁看、遮挡何时结束、在哪一镜才揭晓；保持原文的信息顺序。'
    '若关键动作只有特写能交代，在 subject 写明局部及所属角色，change 写动作前后差异；接触目标与运动部件分开命名。'
    '静止画面只留到动作读清；若额外留白，holdQuote 填原文写有等待、停顿或持续动作的一句，否则留空。'
    'lines 是本镜承载的对白，逐字写 speaker 和对白本身 text，可在原文标点处分配到相邻镜头。角色正在说话时仍可切到听者；'
    '同一口气里的对白可在相邻镜的画面上接续。allowTail 只在末句刻意在下一镜继续、且下一镜开头允许这段声音时填 true。'
    '常速中文按约 5.4 字/秒预排，加停顿；长台词不要塞在只拍一次抬眼的镜头里。'
    '讲清楚画面要点后就切，在同场将需要同时保留的台词接到另一张有新信息的镜头上。'
    '超过十秒的固定单人反应、眼位或问答镜包含多轮对白时，拆到不同的画面任务。剧本明确长镜、静默或持续变化时可保留。'
)


def screen_schema(obj, seq, S, N):
    return obj(dict(subject=S, change=S, evidence=S, actor=S, revealAt=N, readFor=N,
                    holdQuote=S, lines=seq(obj(dict(speaker=S,text=S))), allowTail={'type':'boolean'}))


def speech_units(text):
    return len(WORD.findall(text))


def normalized_spoken(text):
    return ''.join(WORD.findall(text)).lower()


def speech_seconds(lines):
    return sum(speech_units(row['text'])/5.4 for row in lines) + max(0,len(lines)-1)*.16


QUOTED = re.compile(r'“([^”\n]+)”|「([^」\n]+)」|"([^"\n]+)"')
WRITTEN = re.compile(r'写着|写道|写下|印着|刻着|题为|名为|名叫|称作|屏幕显示|屏幕打出|字幕|题字|标语|书名|标题为|原文如下|原话是|引用|引述|想起|回忆起|没(?:有)?开口|并未说|书中|书上|信中|信上|(?:牌|黑板|屏幕|纸条|照片|广告)上说')
SPEECH_CUE = re.compile(r'(?:说道|说着|小声说|说|问道|问|喊道|喊|叫道|答道|答|回答|出声|声音|开口|低语|嘀咕|嘟囔|念出|念道|补了一句|应了一声)[：:]?$')
SPEAKER_MOVE = re.compile(r'(?:伸手|抬手|抬头|摇头|回头|点头|摆手|叹气|一笑)[：:]$')


def authored_lines(script, cast):
    """只列可定位的原话；叙述里的书名、题字、回忆的引文不会变成必配台词。"""
    names=set(filter(None,cast))
    previous=''
    for index,line in enumerate(numbered_lines(script),1):
        before,previous=previous,line
        quotes=list(QUOTED.finditer(line))
        label=re.match(r'^[【\[]?\s*([^：:\n]{1,72})[：:]\s*(.+?)\s*[】\]]?$',line)
        name=re.sub(r'(?:[（(][^）)]*[）)]|\s+(?:VO|OS|V\.O\.|O\.S\.))*$', '',label[1]).strip() if label else ''
        attributed=name in names and name not in LABELS
        if attributed and not QUOTED.match(label[2]):
            # “甲：他写的是‘停’。”整句是角色说的；书面内容在此属于明确的台词。
            yield index,label[2]
            continue
        end=0
        for quoted in quotes:
            prefix=line[end:quoted.start()].strip()
            cue=re.split(r'[。！？；]',prefix)[-1].strip()
            standalone=quoted.start()==0 and not line[quoted.end():].strip()
            declared=(attributed and end==0) or (not WRITTEN.search(cue) and (
                SPEECH_CUE.search(cue) or (any(cue.startswith(n) for n in names) and SPEAKER_MOVE.search(cue))))
            if declared or (standalone and not WRITTEN.search(before)):
                yield index,next(part for part in quoted.groups() if part is not None)
            end=quoted.end()


def speech_for_batches(outline,script,groups,cast):
    """把台词落到同场最近的原文节拍。一个节拍跨组时可从首组开始安排，最后一组才核对完整性。"""
    catalog=list(authored_lines(script,cast))
    spans={r['beat']:r for r in outline.get('beatSources',[]) if r.get('firstLine')}
    for beat,b in enumerate(outline['beats'],1):
        if beat not in spans:
            span=source_span(script,b.get('source'),b.get('scene',''))
            if span:spans[beat]=span
    assignments=[]
    for line,text in catalog:
        origin=source_span(script,'@'+str(line)) or {}
        active=[(b,s) for b,s in spans.items() if s.get('sceneLine')==origin.get('sceneLine')]
        if active:
            # 参考原文区间而非整组标题。离两拍一样近时沿用前拍，避免提前改换说话情境。
            chosen=min(active,key=lambda row:(max(row[1]['firstLine']-line,0,line-row[1]['lastLine']),row[0]))[0]
            eligible=[i for i,(ids,_) in enumerate(groups) if chosen in ids]
        else:
            eligible=list(range(len(groups)))
        if eligible:assignments.append((line,text,min(eligible),max(eligible)))
    return assignments


def missing_spoken_lines(clips,required):
    spoken=''.join(clips)
    # “我—— / 没—— / 事——”是三次露面时分开的发声。即使其他长句里有这三个字，也不能冒充。
    boundaries={0};at=0
    for clip in clips:
        at+=len(clip);boundaries.add(at)
    cursor=0
    missing=[]
    for line,text in required:
        quote=normalized_spoken(text)
        if not quote:continue
        match=spoken.find(quote,cursor)
        if len(quote)<=3 and re.search(r'[—…]{1,}\s*$',text):
            while match>=0 and not (match in boundaries and match+len(quote) in boundaries):
                match=spoken.find(quote,match+1)
        if match<0:missing.append((line,text))
        else:cursor=match+len(quote)
    return missing


def check_spoken_coverage(clips,required):
    missing=missing_spoken_lines(clips,required)
    if missing:
        line,text=missing[0]
        raise ValueError(f'原文第 {line} 行对白还没完整放进镜头：「{text[:28]}」。')


def card_speech(cards):
    return [normalized_spoken(line['text']) for card in cards for line in card.get('screen',{}).get('lines',[])]


def check_speech(cards, script, cast, *, whole=False,required=None):
    body=normalized_spoken(script)
    cursor=0
    recorded=[]
    for card in cards:
        screen=card.get('screen')
        if screen is None:continue
        for clip in screen['lines']:
            speaker,text=clip['speaker'].strip(),clip['text'].strip()
            if not speaker or not text or text not in script:
                raise ValueError('导演卡台词要填写说话人和一段连续的原文，不能只写摘要或改写。')
            quote=normalized_spoken(text)
            at=body.find(quote,cursor)
            if not quote or at<0:raise ValueError(f'导演卡重复或倒置了对白「{text[:20]}」。')
            cursor=at+len(quote)
            recorded.append(quote)
    if whole and cards and all('screen' in c for c in cards):
        check_spoken_coverage(recorded,authored_lines(script,cast) if required is None else required)


def check_screen(card,script,settings,cast,*,scene_line=None):
    from directing import resolve_source
    screen=card['screen']
    fields=('subject','change','evidence','actor','holdQuote')
    if any(not isinstance(screen.get(k),str) for k in fields):
        raise ValueError('画面要点缺少取景主体、要看见的变化或原文依据。')
    for key in ('subject','change'):
        value=screen[key].strip()
        if len(value)<2 or value.strip('。！ ，、') in EMPTY:
            raise ValueError('请写出观众具体要看清哪个主体、做了什么或出现了什么变化。')
    if screen['actor'] and screen['actor'] not in cast:raise ValueError('镜头的拍摄主体须是角色清单中的精确名称。')
    where=card.get('id') or '节拍 '+str(card['beat'])
    evidence=screen['evidence'].strip()
    if markers:=re.fullmatch(r'@(\d{1,6})\s*[、,，]\s*@(\d{1,6})',evidence):
        start,end=map(int,markers.groups())
        left=source_span(script,'@'+str(start));right=source_span(script,'@'+str(end))
        if end!=start+1 or not left or not right or left['sceneLine']!=right['sceneLine']:
            raise ValueError(f'{where} 的画面证据必须是本场原文或连续两行。')
        if scene_line and left['sceneLine'] and left['sceneLine']!=scene_line:
            raise ValueError(f'{where} 的画面证据来自另一场。')
        evidence=resolve_source(evidence,script,f'{where} 画面要点')
    span=source_span(script,evidence)
    if scene_line and span and span['sceneLine'] and span['sceneLine']!=scene_line:
        raise ValueError(f'{where} 的画面证据来自另一场。')
    screen['evidence']=resolve_source(evidence,script,f'{where} 画面要点')
    if screen['holdQuote']:
        quote=resolve_source(screen['holdQuote'],script+'\n'+settings,f'{where} 留白')
        # 台词原文可以支持画面看点，但只有明确的持续状态才能放宽时长检查。
        screen['holdQuote']=quote if AUTHOR_HOLD.search(quote) else ''
    at,read=screen.get('revealAt'),screen.get('readFor')
    sec=card['seconds'];minimum=min(sec,.5 if card['framing'] in ('CU','ECU','POV') else .4)
    if (type(at) not in (int,float) or type(read) not in (int,float) or
        not isfinite(at) or not isfinite(read) or at<0):
        raise ValueError(f'{where} 的揭示时间和可读时长必须是有效秒数，揭示时间从零算起。')
    if read+.001<minimum:
        raise ValueError(f'{where} {card["framing"]} 关键画面仅留 {read:g} 秒，切出前至少留 {minimum:g} 秒读清。')
    if at+read>sec+.042:
        raise ValueError(f'{where} 从 {at:g} 秒揭示再读 {read:g} 秒，将到 {at+read:g} 秒，超过镜长 {sec:g} 秒。请提前揭示或重新分配镜长，同时至少留 {minimum:g} 秒读清。')
    if screen['allowTail'] and not screen['lines']:
        raise ValueError(f'{where} 没有对白，不需要声音跨剪点。')
    estimate=speech_seconds(screen['lines'])
    if estimate>sec+(.85 if screen['allowTail'] else .25):
        raise ValueError(f'{where} 分到 {estimate:.1f} 秒对白，但只有 {sec:.1f} 秒。把部分对白放在相邻镜头，或按演读实际重分配镜长。')
    deliberate=screen['holdQuote'] or AUTHOR_TAKE.search(settings)
    multi_view=card['framing'] in ('CU','ECU','POV') or len(screen['lines'])>=3
    if sec>=10 and multi_view and len({line['speaker'] for line in screen['lines']})>1 and not deliberate:
        raise ValueError(f'{where} 单一画面承载多人轮流说话达 {sec:.1f} 秒。保留主要反应，把其余对白分给同场有独立看点的镜头。')
    motion=max((row['startSeconds']+row['durationSeconds'] for row in card.get('previs',{}).get('motions',[])
                if row['mode']!='静止'),default=0)
    # 无对白、无真实动作的静止镜不能靠把「可读时间」写大来撑足十几秒。
    if not deliberate and estimate==0 and motion==0 and sec>6:
        raise ValueError(f'{where} 静止画面没有持续对白、运动或明确留白。请缩短，或用原文说明为什么要停留。')
    needs=max(at+read,estimate,motion)
    if sec>max(6,needs+1.8) and not deliberate:
        raise ValueError(f'{where} 的动作、画面和对白约 {needs:.1f} 秒，镜长却有 {sec:.1f} 秒。完成主要信息就切；保留长停顿时提供原文依据。')


def check_screen_scene(cards, script, cast, *, whole=False,required=None):
    check_speech(cards,script,cast,whole=whole,required=required)
    if not whole:return
    for i,card in enumerate(cards):
        screen=card.get('screen')
        if not screen or not screen['allowTail']:continue
        nxt=cards[i+1] if i+1<len(cards) else None
        if not nxt:
            raise ValueError(f"{card['id']} 是尾镜，末句对白必须在本镜说完。")
        left=source_span(script,screen['evidence'])
        right=source_span(script,nxt.get('screen',{}).get('evidence',''))
        if left and right and left['sceneLine']!=right['sceneLine']:
            raise ValueError(f"{card['id']} 的余音跨到了另一场。请在原场内留够时间。")


def confirm_recorded_lines(shot, card):
    screen=card.get('screen')
    if not screen:return
    def words(lines):
        return [(l['speaker'],normalized_spoken(l['text'])) for l in lines]
    if words(shot.get('dialogue',[]))!=words(screen['lines']):
        raise ValueError(f"{card['id']} 的对白与导演卡分配不一致。按 screen.lines 原序交付，听者反应时原说话人仍可在画外。")
    if screen['actor'] and screen['actor'] not in {row['actor'] for row in shot['actions']}:
        raise ValueError(f"{card['id']} 没有为本镜画面主体「{screen['actor']}」布置站位。")


def place_recorded_dialogue(shots, planned):
    """只沿用导演允许的余音接点。完整音频始终可在工程里滑动和重剪。"""
    from math import ceil
    from voicefiles import SPF
    rows=[]
    for i,(shot,base) in enumerate(zip(shots,planned)):
        card=shot.get('directorCard',{})
        screen=card.get('screen')
        if not screen:continue
        lines=shot.get('dialogue',[])
        recorded=[line for line in lines if line.get('clip') and line.get('samples',0)>0]
        def cut_end(line):
            return line['frame']+ceil(line['samples']/SPF)-line.get('trimHead',0)-line.get('trimTail',0)
        end=max((cut_end(line) for line in recorded),default=0)
        if shot['frames']<=base:continue
        next_shot=shots[i+1] if i+1<len(shots) else None
        tail=end-base
        # 只有末句在延续，后一镜仍是同一场，而且开头有空间时，才能自动让声音跨剪点。
        if (tail>0 and screen['allowTail'] and next_shot and next_shot['scene']==shot['scene'] and
            recorded and lines[-1] is recorded[-1] and all(cut_end(line)<=base for line in recorded[:-1])):
            starts=[line.get('frame',0) for line in next_shot.get('dialogue',[])]
            room=min(starts or [planned[i+1]])-4
            if tail<=room:
                recorded[-1]['throughCut']=True
                shot['frames']=base
                rows.append(dict(id=shot['id'],fromFrames=base,toFrames=base,tailFrames=tail,kind='对白跨镜'))
                continue
        rows.append(dict(id=shot['id'],fromFrames=base,toFrames=shot['frames'],tailFrames=0,kind='对白超出剪点'))
    return rows
