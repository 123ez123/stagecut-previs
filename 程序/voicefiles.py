"""输出可移动的逐句对白。每句保留完整录音，XML 的 in/out 负责首尾裁剪。"""
import math,re,wave
from pathlib import Path
from array import array
from xml.etree import ElementTree as ET

SPF=2000  # 48 kHz / 24 帧。时间线位置用帧，处理声音时才换算到采样点。

def timings(line,shot):
    full=math.ceil(line['samples']/SPF)
    start=int(line.get('frame',0))
    head=int(line.get('trimHead',0));tail=int(line.get('trimTail',0))
    if start<0 or min(head,tail)<0 or head+tail>=full or not -48<=float(line.get('gainDb',0))<=12:
        raise ValueError('对白的入点、裁剪或音量无效：'+line['text'][:28])
    length=full-head-tail
    if start+length>shot['frames']:raise ValueError('对白超出 '+shot['id']+'，请在对白音轨修剪台词或延长镜头。')
    return start,head,length,full

def writewav(path,data):
    with wave.open(str(path),'wb') as part:
        part.setparams((1,2,48000,0,'NONE',''));part.writeframes(data.tobytes())

def filename(i,j,line):
    # Resolve 的 XML 导入会显示磁盘文件名，所以将角色和台词放进文件名，序号保证唯一。
    def label(value,limit):return re.sub(r'[^\w\u3400-\u9fff-]+','',value)[:limit]
    return f"{i+1:03d}-{j+1:03d}_{label(line['speaker'],14)}_{label(line['text'],20)}.wav" 

def prepare_line(folder,i,j,line,shot,voice):
    start,head,length,full=timings(line,shot);gain=10**(float(line.get('gainDb',0))/20)
    # 逐句 WAV 烘入本次增益；工程保留原始音频。补齐末帧可使达芬奇按整帧自由延展剪点。
    pcm=array('h',(max(-32768,min(32767,round(v*gain))) for v in voice[:line['samples']])) if gain!=1 else voice[:line['samples']]
    pcm.extend(array('h',[0])*(full*SPF-len(pcm)))
    writewav(folder/filename(i,j,line),pcm)
    return start*SPF,pcm[head*SPF:(head+length)*SPF]

def append_tracks(media,project,final,names,child,rate):
    audio=child(media,'audio');child(audio,'numOutputChannels',1)
    lanes={};cursor=0
    def add(track,path,title,uid,source,at,offset,length,enabled=True):
        clip=ET.SubElement(track,'clipitem',id='aud-'+uid);child(clip,'name',title);child(clip,'enabled','TRUE' if enabled else 'FALSE');child(clip,'duration',source);rate(clip)
        for k,v in [('start',at),('end',at+length),('in',offset),('out',offset+length)]:child(clip,k,v)
        f=ET.SubElement(clip,'file',id='snd-'+uid);child(f,'name',path.name);child(f,'pathurl',path.as_uri());rate(f);child(f,'duration',source)
        a=child(child(f,'media'),'audio');ch=child(a,'samplecharacteristics');child(ch,'depth',16);child(ch,'samplerate',48000);child(a,'channelcount',1)
        st=child(clip,'sourcetrack');child(st,'mediatype','audio');child(st,'trackindex',1)
    for i,s in enumerate(project['shots']):
        for j,line in sorted(enumerate(s.get('dialogue',[])),key=lambda pair:pair[1]['frame']):
            start,head,length,full=timings(line,s);at=cursor+start
            group=lanes.setdefault(line['speaker'],[]);lane=next((v for v in group if v[1]<=at),None)
            if lane is None:
                t=child(audio,'track');child(t,'name',line['speaker']);lane=[t,0];group.append(lane)
            lane[1]=at+length
            add(lane[0],final/'逐句对白'/filename(i,j,line),line['speaker']+' · '+line['text'],f'{i}-{j}',full,at,head,length,not line.get('muted'))
        cursor+=s['frames']
    if project.get('audioMode')!='dialogue-only':
        t=child(audio,'track');child(t,'name','环境与音效');cursor=0
        for i,(s,n) in enumerate(zip(project['shots'],names)):
            add(t,final/'音效'/(Path(n).stem+'.wav'),'环境与音效 · '+s['id'],'bed-'+str(i),s['frames'],cursor,0,s['frames']);cursor+=s['frames']
