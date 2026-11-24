// 设置在项目库和排镜页使用同一份服务端配置。密钥仅在本次填表时留在密码框里。
export function createConnectionSettings(api, openVoice) {
 const dialog=document.createElement('dialog');
 dialog.id='aiSettingsDialog';dialog.setAttribute('aria-labelledby','aiSettingsHeading');
 dialog.innerHTML=`<form id="aiSettingsForm">
  <div class="connectionHeading"><h2 id="aiSettingsHeading">工作台设置</h2><button type="button" id="aiClose" aria-label="关闭设置" title="关闭设置">×</button></div>
  <fieldset id="aiFields"><legend>导演 AI</legend>
   <label for="aiProvider">连接方式</label><select id="aiProvider" name="provider"><option value="codex">本机 Codex</option><option value="compatible">兼容 OpenAI 的 API</option></select>
   <p class="connectionHint" id="aiMethodHint"></p>
   <div id="aiApiFields" hidden>
    <label for="aiBaseUrl">接口地址</label><input id="aiBaseUrl" name="baseUrl" type="url" inputmode="url" aria-describedby="aiMethodHint" placeholder="https://服务商域名/v1" spellcheck="false" autocomplete="off">
    <label for="aiModel">模型名称</label><input id="aiModel" name="model" placeholder="服务商提供的模型 ID…" spellcheck="false" autocomplete="off">
    <label for="aiApiKey">API 密钥</label><div class="connectionKey"><input id="aiApiKey" name="providerKey" aria-describedby="aiKeyHint" type="password" autocomplete="new-password" spellcheck="false"><button id="aiClearKey" type="button" hidden>移除密钥</button></div>
    <p class="connectionHint" id="aiKeyHint"></p>
   </div>
   <button type="button" id="aiTest">测试连接</button>
  </fieldset>
  <div class="connectionVoice"><div><h3>对白配音</h3><p>默认优先使用已安装的本地千问</p></div><button id="aiVoiceSettings" type="button" title="在新窗口配置 MiniMax 密钥并试音">MiniMax 设置与试音 ↗</button></div>
  <p class="connectionHint" id="aiScopeNote">连接设置用于本机全部项目。测试会发起模型请求，可能产生少量费用。</p>
  <div class="connectionFooter"><div class="connectionFeedback"><p id="aiSettingsStatus" role="status" aria-live="polite"></p><progress id="aiSettingsProgress" aria-labelledby="aiSettingsStatus" hidden></progress></div><button type="button" id="aiRetry" hidden>重新读取</button><button type="submit" id="aiSave" class="lime">保存设置</button></div>
  <div id="aiLeave" class="connectionLeave" hidden><span>有尚未保存的设置</span><button type="button" id="aiKeep">继续编辑</button><button type="button" id="aiDiscard">放弃修改</button></div>
 </form>`;
 document.body.append(dialog);
 const $=id=>dialog.querySelector('#'+id);
 const provider=$('aiProvider'),url=$('aiBaseUrl'),model=$('aiModel'),key=$('aiApiKey'),fields=$('aiFields');
 const status=$('aiSettingsStatus'),save=$('aiSave'),test=$('aiTest'),clear=$('aiClearKey');
 let initial=null,waiting=false,saving=false,removeKey=false,version=0;
 function message(text='',error=false){status.textContent=text;status.classList.toggle('bad',error);}
 function connectionError(error){
  if(error.name==='TimeoutError')return '等待工作台回复超时，可以重新读取设置或重试连接。';
  if(error instanceof TypeError)return '连接工作台失败，请检查本机服务后再试。';
  return error.message;
 }
 function lock(value){waiting=value;$('aiSettingsProgress').hidden=!value;fields.disabled=value||!initial;save.disabled=fields.disabled;test.disabled=fields.disabled;}
 function payload(){
  if(provider.value==='codex')return {provider:'codex'};
  const data={provider:provider.value,baseUrl:url.value.trim(),model:model.value.trim()};
  if(key.value.trim())data.apiKey=key.value.trim();
  else if(removeKey)data.clearKey=true;
  return data;
 }
 const cleanUrl=v=>(v||'').trim().replace(/\/+$/,'');
 function changed(){
  return !!initial&&(initial.provider!==provider.value||cleanUrl(url.value)!==cleanUrl(initial.baseUrl)||
   model.value.trim()!==(initial.model||'')||!!key.value||removeKey);
 }
 function sync(){
  const external=provider.value==='compatible';
  $('aiApiFields').hidden=!external;url.required=external;model.required=external;url.disabled=!external;model.disabled=!external;key.disabled=!external;
  $('aiMethodHint').textContent=external?'拆镜会发送剧本和项目设定，审片还会发送分镜图。请选择支持图片的模型。':
   initial?.codexAvailable?'沿用本机 Codex 的登录，通过其模型服务处理剧本、设定和审片取样图。':
   '本机服务尚未检测到 Codex。请安装并登录，或选择 API。';
  const reusable=!!initial?.hasKey&&cleanUrl(url.value)===cleanUrl(initial.baseUrl);
  key.placeholder=removeKey?'保存后移除':reusable?'留空沿用已保存的密钥':'输入服务商密钥';
  clear.hidden=!external||!reusable||!!key.value;
  clear.textContent=removeKey?'撤回移除':'移除密钥';
  $('aiKeyHint').textContent=removeKey?'保存后将从本机移除此密钥。':!reusable&&initial?.hasKey?
   '更换接口地址需重新填入密钥。本机免鉴权服务可留空。':'密钥仅保存在本机。本机免鉴权服务可留空。';
 }
 function populate(data){
  initial=data;removeKey=false;provider.value=data.provider;url.value=data.baseUrl||'';model.value=data.model||'';key.value='';
  $('aiLeave').hidden=true;sync();
 }
 async function read(){
  const current=++version;initial=null;lock(true);$('aiRetry').hidden=true;message('读取设置…');
  try{const data=await api('ai-settings',undefined,AbortSignal.timeout(10000));if(current!==version)return;populate(data);message();}
  catch(e){if(current!==version)return;message(connectionError(e),true);$('aiRetry').hidden=false;}
  finally{if(current===version)lock(false);}
 }
 async function submit(isTest){
  if(waiting||!initial||!$('aiSettingsForm').reportValidity())return;
  const data=payload(),current=version;saving=!isTest;$('aiClose').disabled=saving;lock(true);$('aiLeave').hidden=true;
  message(isTest?(provider.value==='codex'?'测试连接 · 等待本机 Codex 回复':'测试连接 · 等待模型接口回复'):'正在将连接设置保存到本机…');
  try{
   const answer=await api(isTest?'ai-test':'ai-settings',data,AbortSignal.timeout(isTest?195000:10000));
   if(current!==version)return;
   if(isTest)message(answer.message||'连接测试成功。');
   else{populate(answer);message('已保存，下次 AI 任务将使用此连接。');}
  }catch(e){if(current===version)message(connectionError(e),true);}
  finally{if(current===version){saving=false;$('aiClose').disabled=false;lock(false);}}
 }
 dialog.addEventListener('input',()=>{if(key.value)removeKey=false;sync();message();$('aiLeave').hidden=true;});
 provider.addEventListener('change',()=>{sync();message();});
 clear.onclick=()=>{removeKey=!removeKey;sync();message();};
 $('aiSettingsForm').onsubmit=e=>{e.preventDefault();void submit(false);};
 $('aiRetry').onclick=()=>void read();test.onclick=()=>void submit(true);
 $('aiVoiceSettings').onclick=()=>openVoice();
 function warnOnLeave(e){if(dialog.open&&(saving||changed())){e.preventDefault();e.returnValue='';}}
 function close(){
  if(saving)return;
  if(changed()){$('aiLeave').hidden=false;$('aiKeep').focus();return;}
  dialog.close();
 }
 $('aiClose').onclick=close;$('aiKeep').onclick=()=>{$('aiLeave').hidden=true;provider.focus();};
 $('aiDiscard').onclick=()=>dialog.close();
 dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
 dialog.addEventListener('close',()=>{if(dialog.open)return;window.removeEventListener('beforeunload',warnOnLeave);version++;key.value='';initial=null;removeKey=false;
  const link=new URL(location.href);
  if(link.searchParams.get('settings')==='1'){link.searchParams.delete('settings');history.replaceState(history.state,'',link);}
 });
 // 模态设置里的编辑、空格和撤销只影响表单，避免修改后面的镜头。
 dialog.addEventListener('keydown',e=>e.stopPropagation());
 return ()=>{if(dialog.open)return;dialog.showModal();window.addEventListener('beforeunload',warnOnLeave);void read();};
}

export function settingsButton(open){
 const button=document.createElement('button');button.type='button';button.className='connectionLauncher';button.dataset.openSettings='';
 button.setAttribute('aria-haspopup','dialog');button.setAttribute('aria-controls','aiSettingsDialog');
 button.title='工作台设置：AI 连接和对白配音';button.setAttribute('aria-label','工作台设置');
 button.innerHTML='<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M4 6h4m4 0h8M4 12h10m4 0h2M4 18h2m4 0h10"/><circle cx="10" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="8" cy="18" r="2"/></svg><span>设置</span>';
 button.onclick=open;return button;
}
