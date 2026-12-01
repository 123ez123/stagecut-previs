// 在隔离工作台用真实文件选择器导入录音，检查两种音轨、失败回退和保存重开。
const assert=require('node:assert/strict');
const {chromium}=require('../desktop/node_modules/playwright');
async function main(){
 const url=new URL(process.argv[2]);
 if(url.hostname!=='127.0.0.1')throw Error('请传入独立测试工作台的本机地址。');
 url.search='?editor=1&page=stage';
 const source=structuredClone(require('../程序/sample.json'));
 source.title='录音导入回归';source.shots[0].dialogue=[{speaker:source.roles[0].name,text:'到了。',frame:3,gainDb:-3}];
 const wav=Buffer.alloc(44+9600*2);wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);
 wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(48000,24);wav.writeUInt32LE(96000,28);
 wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(wav.length-44,40);
 for(let i=0;i<9600;i++)wav.writeInt16LE(Math.round(4000*Math.sin(i*.05)),44+i*2);
 const audio={name:'回归录音.wav',mimeType:'audio/wav',buffer:wav};
 const br=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
 try{
  const page=await br.newPage({viewport:{width:1440,height:900}}),errors=[];page.on('pageerror',e=>errors.push(String(e)));
  await page.goto(url.href);await page.waitForFunction(()=>window.stagecut?.project?.shots?.length);
  const open=async p=>{await page.locator('#file').setInputFiles({name:'工程.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(p))});await page.waitForFunction(t=>stagecut.project.title===t,p.title);};
  await open(source);await page.locator('[data-page="stage"]').first().click();
  const fold=page.locator('#foldVoices');if(await fold.getAttribute('aria-expanded')!=='true')await fold.click();
  const choose=async(button,file)=>{const selected=page.waitForEvent('filechooser');await button.click();await (await selected).setFiles(file);};
  await page.locator('#voiceTrack .mixClip').first().click();
  await choose(page.getByRole('button',{name:'为这句对白导入或替换录音'}),audio);
  await page.waitForFunction(()=>stagecut.project.shots[0].dialogue[0].samples===9600);
  const lines=()=>page.evaluate(()=>stagecut.project.shots[0].dialogue);
  let [r]=await lines();assert.equal(r.clip,wav.toString('base64'));assert.equal(r.frame,3);assert.equal(r.gainDb,-3);assert.equal(r.text,'到了。');
  await choose(page.locator('#importNarration'),audio);await page.waitForFunction(()=>stagecut.project.shots[0].dialogue.length===2);
  assert.equal((await lines())[1].track,'讲解');
  await choose(page.locator('#importNarration'),{...audio,buffer:Buffer.from('bad')});await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('无法读取'));
  assert.equal((await lines()).length,2);
  const before=await page.evaluate(()=>JSON.parse(JSON.stringify(stagecut.project)));before.title='重开录音工程';
  await open(before);assert.equal((await lines())[1].clip,wav.toString('base64'));assert.deepEqual(errors,[]);
  console.log('录音替换、独立讲解轨、错误文件保护和工程重开通过。');
 }finally{await br.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
