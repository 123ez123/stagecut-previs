import {Stage} from './stage.js';
// 云端适配器可以复用这些请求和版本号。前端不读取用户磁盘路径。
export const params = new URLSearchParams(location.search);
export const episodeId = params.get('episode');
export const projectId = params.get('project');
export const inEpisode = Boolean(projectId && episodeId);
export const libraryHome = !inEpisode && !['demo','shot','editor'].some(k=>params.has(k));
export const styles = ['炭黑','云白','深海'];
export function changeTheme(name){
 document.documentElement.dataset.theme=styles.includes(name)?name:styles[0];
 localStorage.setItem('stagecut-theme',document.documentElement.dataset.theme);
}
const colors=['','#eb9e91','#e5bc77','#94c5a6','#86b5dc','#b397d6'];
const colorNames=['清除颜色','珊瑚','琥珀','青绿','海蓝','淡紫'];
const safe=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function element(tag,text,cls){
 const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;
}
function action(text,fn,title=text){
 const b=element('button',text);b.title=title;b.setAttribute('aria-label',title);b.onclick=fn;return b;
}
// 项目库与拆镜页共用同一份表单，避免把整部作品的规则混进本集补充设定。
export function projectRulesForm(box,meta,save,close){
 const fields={};
 for(const [key,title] of [['world','世界观'],['roles','人物设定'],['style','表演与摄影风格']]){
  const label=element('label',title),input=element('textarea');
  input.rows=3;input.value=meta[key]||'';fields[key]=input;label.append(input);box.append(label);
 }
 const error=element('p');error.setAttribute('role','alert');
 const submit=action('保存',async()=>{
  const values=Object.fromEntries(Object.entries(fields).map(([key,input])=>[key,input.value.trim()]));
  if(Object.keys(values).every(key=>values[key]===(meta[key]||''))){close();return;}
  submit.disabled=true;
  try{await save(values);close();}catch(e){error.textContent=e.message;}finally{submit.disabled=false;}
 });
 box.append(error,submit);
}
export async function openLibrary(api){
 document.body.classList.add('inLibrary');
 document.querySelector('body>header').hidden=true;document.querySelector('body>main').hidden=true;document.getElementById('stagePage').hidden=true;
 const home=element('main',undefined,'library');document.body.prepend(home);
 const dlg=document.getElementById('dialog'),body=document.getElementById('dlgBody');
 document.getElementById('dismiss').onclick=()=>dlg.close();
 let selected=projectId,trash=false,query='',filter='',list=localStorage.getItem('stagecut-library-view')==='list',items=[],legacy=[];
 const notice=element('p','','libNotice');notice.setAttribute('role','status');
 const report=e=>{notice.textContent=e.message||String(e);};
 function modal(title,build){
  document.getElementById('dlgTitle').textContent=title;body.replaceChildren();build(body);if(!dlg.open)dlg.showModal();
 }
 async function refresh(){const data=await api('library');items=data.projects;legacy=data.legacy;render();}
 async function mutate(op,m,extra={}){
  const result=await api('library',{op,project:m?.id,version:m?.version,...extra});await refresh();return result;
 }
 function inputName(title,initial,commit){
  modal(title,box=>{const form=element('form'),input=element('input'),error=element('p');
   input.value=initial;input.required=true;input.maxLength=160;input.setAttribute('aria-label',title);
   const submit=element('button','保存','lime');form.append(input,error,submit);box.append(form);
   form.onsubmit=async e=>{e.preventDefault();submit.disabled=true;try{await commit(input.value.trim());dlg.close();}catch(ex){error.textContent=ex.message;}finally{submit.disabled=false;}};
   requestAnimationFrame(()=>{input.focus();input.select();});});
 }
 function enter(id){
  if(selected!==id)history.pushState(null,'',id?'/?project='+id:'/');
  selected=id;notice.textContent='';render();
 }
 window.addEventListener('popstate',()=>{selected=new URLSearchParams(location.search).get('project');render();});
 function rules(m){
  modal('项目设定',box=>projectRulesForm(box,m,async values=>{await mutate('rules',m,values);},()=>dlg.close()));
 }
 function palette(current,fn){const row=element('div',undefined,'libPalette');for(const c of colors){
  const b=action(c?'●':'×',()=>fn(c),colorNames[colors.indexOf(c)]);b.style.color=c||'inherit';b.setAttribute('aria-pressed',String(c===current));row.append(b);
 }return row;}
 function tile(m){
  const card=element('article',undefined,'projectTile');
  const open=action('',()=>enter(m.id),m.name);open.className='tileOpen';open.disabled=trash;
  const art=element('div',undefined,'tileArt');if(m.color)art.style.color=m.color;if(m.cover){const img=element('img');img.src=m.cover;img.alt='';art.append(img);}else art.innerHTML='<svg viewBox="0 0 100 64" aria-hidden="true"><path d="M10 47V17a4 4 0 014-4h23l8 8h40a4 4 0 014 4v22a4 4 0 01-4 4H14a4 4 0 01-4-4Z" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
  const title=element('b',m.name);if(m.color){const dot=element('i');dot.style.background=m.color;title.prepend(dot);}
  open.append(art,title,element('small',m.episodes.filter(e=>!e.trash).length+' 部作品'));card.append(open);
  const menu=element('details'),sum=element('summary','•••');sum.setAttribute('aria-label',m.name+'的操作');menu.append(sum);
  const actions=element('div',undefined,'tileMenu');menu.append(actions);card.append(menu);
  if(trash){actions.append(action('恢复',()=>mutate('trash',m,{value:false}).catch(report)));}
  else{actions.append(action('重命名',()=>inputName('项目名称',m.name,name=>mutate('rename',m,{name}))),action('复制',()=>inputName('副本名称',m.name+' 副本',name=>mutate('duplicate',m,{name}))),palette(m.color,c=>mutate('color',m,{color:c}).catch(report)),action('移入回收站',()=>mutate('trash',m,{value:true}).catch(report)));}
  return card;
 }
 async function importData(m,data){
  if(data?.format!=='stagecut/1')throw Error('请选择工作台导出的工程 JSON');
  let cover='';
  if(!m.cover && data.shots?.length){
   let preview;
   try{
    preview=new Stage(document.createElement('div'),{offscreen:true});preview.resize(320,180);
    preview.prepare(data,data.shots[0]);await preview.ready;preview.at(data,data.shots[0],.35);
    cover=preview.r.domElement.toDataURL('image/jpeg',.78);
   }catch{ /* 个别资产缺失时仍保留工程，并允许稍后手选封面。 */ }finally{preview?.dispose();}
  }
  const updated=await mutate('episode',m,{name:data.title||'导入作品',data,cover});enter(updated.id);
 }
 function render(){
  home.replaceChildren();const top=element('div',undefined,'libTop'),m=items.find(item=>item.id===selected&&!item.trash);
  top.append(element('strong','分镜工作台'));const themes=element('select');themes.setAttribute('aria-label','界面主题');
  for(const t of styles)themes.add(new Option(t,t));themes.value=document.documentElement.dataset.theme;themes.onchange=()=>changeTheme(themes.value);
  top.append(themes);home.append(top,notice);
  const bar=element('div',undefined,'libBar');home.append(bar);
  if(m){bar.append(action('‹',()=>enter(null),'返回项目库'),element('h1',m.name),action('＋ 新建作品',()=>inputName('作品名称','',name=>mutate('episode',m,{name}))));
   const file=element('input');file.type='file';file.accept='.json';file.hidden=true;file.onchange=async()=>{try{await importData(m,JSON.parse(await file.files[0].text()));}catch(e){report(e);}};
   bar.append(action('导入工程',()=>file.click()),file);
   if(legacy.length)bar.append(action('旧版存档',()=>modal('导入旧版存档',box=>legacy.forEach(name=>box.append(action(name,async()=>{try{await importData(m,await api('library',{op:'legacy',name}));dlg.close();}catch(e){report(e);}}))))));
   const doc=action('项目设定',()=>rules(m));doc.className='projectBible';doc.innerHTML='<span aria-hidden="true">▤</span><b>项目设定</b><small>世界观 · 人物 · 表演与摄影</small>';
   const grid=element('div',undefined,'episodeList');home.append(doc,grid);
   for(const [i,ep] of m.episodes.filter(e=>!e.trash).entries()){
    const row=element('div',undefined,'episodeRow'),a=element('a');a.href='/?project='+m.id+'&episode='+ep.id;
    a.innerHTML='<small>'+String(i+1).padStart(2,'0')+'</small><b>'+safe(ep.name)+'</b><span>打开 ›</span>';
    const menu=element('details'),summary=element('summary','•••'),options=element('div',undefined,'tileMenu');summary.setAttribute('aria-label',ep.name+'的操作');
    const editEpisode=(op,extra)=>mutate(op,m,{episode:ep.id,...extra});
    options.append(action('重命名',()=>inputName('作品名称',ep.name,name=>editEpisode('renameEpisode',{name}))),action('复制',()=>inputName('副本名称',ep.name+' 副本',name=>editEpisode('copyEpisode',{name}))),action('移入回收站',()=>editEpisode('trashEpisode',{value:true}).catch(report)));
    menu.append(summary,options);row.append(a,menu);grid.append(row);
   }
   if(m.episodes.some(e=>e.trash)){
    const bin=element('details'),summary=element('summary','已移除作品');bin.append(summary);
    for(const ep of m.episodes.filter(e=>e.trash))bin.append(action('恢复 · '+ep.name,()=>mutate('trashEpisode',m,{episode:ep.id,value:false}).catch(report)));
    home.append(bin);
   }
   return;
  }
  const title=element('h1',trash?'回收站':'项目库');bar.append(title);
  const input=element('input');input.type='search';input.placeholder='搜索项目';input.value=query;input.setAttribute('aria-label','搜索项目');
  const grid=element('div');function draw(){grid.className='projectGrid'+(list?' listView':'');grid.replaceChildren(...items.filter(m=>m.trash===trash&&m.name.toLowerCase().includes(query.toLowerCase())&&(!filter||m.color===filter)).map(tile));}
  input.oninput=()=>{query=input.value;draw();};
  if(!items.length){
   const create=action('＋ 新建项目',()=>inputName('新建项目','',async name=>{const created=await mutate('create',null,{name});enter(created.id);}));create.className='createTile';
   home.append(create);
   if(!legacy.length)return;
   // 有旧版自动存档时仍保留导入入口，避免首次升级后误以为原稿丢失。
  }
  if(items.length)bar.append(input,action(list?'▦':'☰',()=>{list=!list;localStorage.setItem('stagecut-library-view',list?'list':'grid');render();},'切换项目视图'),action(trash?'项目库':'回收站',()=>{trash=!trash;render();}));
  if(!trash&&items.length)bar.append(action('＋ 新建项目',()=>inputName('新建项目','',async name=>{const created=await mutate('create',null,{name});enter(created.id);})));
  if(!trash&&legacy.length)bar.append(action('导入旧版存档',()=>modal('导入旧版存档',box=>{
   for(const name of legacy)box.append(action(name.replace(/\.json$/,''),async()=>{
    try{const data=await api('library',{op:'legacy',name});const project=await mutate('create',null,{name:data.title.split(' · ')[0]||data.title});await importData(project,data);dlg.close();}catch(e){report(e);}
   }));
  })));
  home.append(grid);if(items.some(m=>m.color))bar.append(palette(filter,c=>{filter=c;draw();}));draw();
 }
 await refresh();document.body.dataset.ready='true';
}
