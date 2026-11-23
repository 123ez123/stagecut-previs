"""每镜的画面缓存。台词与导演笔记可单独改动，影响画面的空间、速度和前场状态均参与签名。"""
from pathlib import Path
import hashlib,json,os,shutil,tempfile

ROOT=Path(__file__).parent
STYLE=hashlib.sha256(b'1280x720/24/mjpeg91/x264crf17'+b''.join((ROOT/n).read_bytes() for n in ('stage.js','reaction.js','camera-path.js','camera-kits.js','coast.js','keytrack.js','posebeats.js','motion.js','performance.js','catalog.json','package-lock.json'))).hexdigest()
def digest(data):
    return hashlib.sha256(json.dumps(data,sort_keys=True,separators=(',',':'),ensure_ascii=False).encode()).hexdigest()
def render_keys(p):
    scenes={v['id']:digest(v) for v in p['sets']};cast={r['id']:r for r in p['roles']};damaged={};signals={};out=[]
    # 数值运动会继承上下镜的剪点速度。相邻镜的机位或笔记编辑可以继续复用本镜。
    for i,s in enumerate(p['shots']):
        neighbors=[]
        for j in (i-1,i+1):
            other=p['shots'][j] if 0<=j<len(p['shots']) else {}
            neighbors.append([other.get('frames'),other.get('actions')] if other.get('scene')==s['scene'] else None)
        pending=damaged.setdefault(s['scene'],set())
        lights=signals.setdefault(s['scene'],{})
        lights.update(s.get('entrySignals',{}))
        paint={k:v for k,v in s.items() if k not in ('dialogue','name','source','entry','exit','intent','review','performance','cut','aiContext','repairNote','soundCues','tempo','beat','colorTag','directorCard','repairLocks')}
        prop=s.get('prop') or {};prop_id=prop.get('id') or prop.get('name') or '钥匙'
        size=next((v['scale'] for v in p.get('propSizes',[]) if v['id']==prop_id),1) if prop else None
        out.append(digest([STYLE,paint,scenes[s['scene']],[cast[a['actor']] for a in s['actions']],size,neighbors,sorted(pending),lights]))
        for e in sorted((e for e in s.get('events',[]) if e['kind'] in ('亮红灯','亮绿灯')),key=lambda e:e.get('at',0)):
            lights[e['target']]='green' if e['kind']=='亮绿灯' else 'red'
        pending.update(e['target'] for e in s.get('events',[]) if e['kind']=='损坏')
    return out
def remember(path,source):
    if path.exists():return
    path.parent.mkdir(exist_ok=True,parents=True)
    # 缓存使用独立副本；剪辑师替换交付目录里的片段不会改坏缓存。
    with tempfile.NamedTemporaryFile(dir=path.parent,delete=False) as handle:temp=Path(handle.name)
    try:shutil.copyfile(source,temp);os.replace(temp,path)
    finally:temp.unlink(missing_ok=True)
