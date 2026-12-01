// 真实工作台 + 本机 eSpeak。关闭提交窗口后，模拟第二个编辑器保存修改，再由新窗口领取结果。
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {spawn}=require('node:child_process'),{once}=require('node:events'),{createInterface}=require('node:readline');
const {chromium}=require('../desktop/node_modules/playwright');
(async()=>{
 const home=await fs.mkdtemp(path.join(os.tmpdir(),'stagecut-voice-batch-'));
 const service=spawn(process.env.PYTHON_BIN||'python3',['-u','-c',[
  'from server import ThreadingHTTPServer,Handler',
  "s=ThreadingHTTPServer(('127.0.0.1',0),Handler);print(s.server_port,flush=True);s.serve_forever()"
 ].join('\n')],{cwd:path.join(__dirname,'../程序'),env:{...process.env,STAGECUT_DATA_DIR:home,STAGECUT_SETTINGS_DIR:path.join(home,'settings')},stdio:['ignore','pipe','inherit']});
 const exited=once(service,'exit');let browser;
 try{
  const io=createInterface({input:service.stdout}),port=(await once(io,'line'))[0],base='http://127.0.0.1:'+port;io.close();
  const {token}=await (await fetch(base+'/api/info')).json();
  async function api(name,data){
   const res=await fetch(base+'/api/'+name,{method:'POST',headers:{'Content-Type':'application/json','X-Studio-Token':token},body:JSON.stringify(data)});
   const v=await res.json();if(!res.ok)throw Error(v.error);return v;
  }
  const meta=await api('library',{op:'create',name:'配音测试'}),p=structuredClone(require('../程序/sample.json')),role=p.roles[0];
  role.referenceVoice='espeak';p.shots=p.shots.slice(0,2);
  // 用有效 WAV 当作旧音频。待替换的音频由本机语音引擎真实生成。
  const wav=Buffer.alloc(44+9600);wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(48000,24);wav.writeUInt32LE(96000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(9600,40);
  const old=wav.toString('base64'),line=text=>({speaker:role.name,text,clip:old,samples:4800,voiceProvider:'macos',voice:'婷婷',frame:0});
  p.shots[0].dialogue=['起风了。','我在。','请等等。'].map(line);p.shots[1].dialogue=[line('我们走。')];
  const m=await api('library',{op:'episode',project:meta.id,version:meta.version,name:'一集',data:p});
  const scope={project:meta.id,episode:m.episodes[0].id},url=base+'/?'+new URLSearchParams({...scope,page:'stage'});
  browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});let page=await browser.newPage();
  await page.goto(url);await page.waitForSelector('body[data-ready="true"]');
  await page.locator('[data-tab=roles]').click();await page.locator('summary').filter({hasText:'角色参考音'}).click();
  await page.locator('#replaceRoleReference').click();await page.route('**/api/task/**',r=>r.abort());
  const queued=page.waitForResponse(r=>r.url().endsWith('/api/voice-batch'));await page.locator('#confirmLocalRevoice').click();
  const {job}=await (await queued).json();assert.ok(job);await page.close();
  const draft=await api('library',{...scope,op:'read'});const s=draft.data.shots[0],[a,b,c]=s.dialogue;
  assert.ok(a.voiceLineId);s.dialogue=[c,b,a];draft.data.shots.pop();c.text='我改了台词。';b.voiceProvider='imported';b.voice='cmn+自己录.wav';
  Object.assign(a,{frame:7,track:'现场',gainDb:-9,muted:true});
  await api('library',{...scope,op:'save',revision:draft.revision,data:draft.data});
  for(let i=0;i<120;i++){
   const result=await (await fetch(base+'/api/task/'+job)).json();
   if(result.state==='error')throw Error(result.message);if(result.state==='done')break;
   await new Promise(r=>setTimeout(r,500));
  }
  page=await browser.newPage();await page.goto(url);await page.waitForSelector('body[data-ready="true"]');
  await page.locator('#workTasks').click();await page.getByRole('button',{name:'打开结果'}).click();
  await page.waitForFunction(()=>document.querySelector('#status').innerText.includes('已替换 1 句，跳过 3 句'));
  const saved=(await api('library',{...scope,op:'read'})).data.shots[0].dialogue;
  assert.equal(saved[0].clip,old);assert.equal(saved[0].text,c.text);assert.equal(saved[1].voiceProvider,'imported');assert.equal(saved[1].clip,old);
  assert.equal(saved[2].voiceProvider,'espeak');assert.notEqual(saved[2].clip,old);assert.deepEqual([saved[2].frame,saved[2].track,saved[2].gainDb,saved[2].muted],[7,'现场',-9,true]);
  console.log('通过：真实离线配音、关窗、后台删镜与改轨改词、重新打开任务；实际写入 1 句、跳过 3 句。');
 }finally{await browser?.close();service.kill();await exited;await fs.rm(home,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
