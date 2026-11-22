import sys,tempfile
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'程序'))
from project_store import LocalProjectStore,Conflict
with tempfile.TemporaryDirectory() as path:
 st=LocalProjectStore(Path(path));call=lambda op,m=None,**kw: st.act(dict(op=op,project=m and m['id'],version=m and m['version'],**kw),lambda p:p)
 a=call('create',name='甲');b=call('create',name='乙')
 assert not a['episodes'] and not a['style']
 a=call('rules',a,style='克制',roles='六人',world='室内')
 a=call('episode',a,name='单片');ep=a['episodes'][0]['id']
 assert call('read',a,episode=ep)['data'] is None
 call('save',a,episode=ep,revision=0,data={'shots':[1]})
 try: call('save',a,episode=ep,revision=0,data={});raise AssertionError()
 except Conflict: pass
 a=st.meta(a['id']);c=call('duplicate',a,name='丙')
 assert call('read',c,episode=ep)['data']=={'shots':[1]}
 a=call('rename',a,name='甲新');a=call('color',a,color='#123456');a=call('trash',a,value=True);a=call('trash',a,value=False)
 assert st.director_settings(a['id'],2,'本场停一拍')=='世界观：室内\n人物设定：六人\n表演与摄影风格：克制\n本集及场次：本场停一拍'
 try:st.director_settings(a['id'],1,'');raise AssertionError()
 except Conflict:pass
 assert a['rulesVersion']==2 and not st.meta(b['id'])['episodes']
 print('项目隔离、空项目、设定、复制、冲突、回收、恢复通过')
