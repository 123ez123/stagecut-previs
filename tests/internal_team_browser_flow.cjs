const assert=require('node:assert/strict');
// 真实工作台入口，走点击创建和实际存储；不发模型或付费配音请求。
module.exports=async function internalTeamBrowserFlow({origin,browser,errors}){
  const {send,evaluate,until,click}=browser;
  const value=async (selector,text)=>{
    await evaluate(`(()=>{const f=document.querySelector(${JSON.stringify(selector)});f.value=${JSON.stringify(text)};f.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  };
  await send('Page.navigate',{url:origin});
  await click('button[aria-label="＋ 新建项目"]');
  await value('#dialog[open] input[name=name]','内部团队浏览器测试');
  await click('#dialog[open] button.lime');
  await click('button[aria-label="＋ 新建作品"]');
  await value('#dialog[open] input[name=name]','空白作品');
  await click('#dialog[open] button.lime');
  await until("document.body.dataset.ready==='true' && document.activeElement.id==='scriptInput' && !document.querySelector('#scriptPage').hidden");
  assert.equal(await evaluate("new URL(location.href).searchParams.get('fresh')"),null,'一次性初始焦点不污染后续链接');
  assert.match(await evaluate("document.querySelector('#saved').textContent"),/新作品/);
  await until("document.querySelector('#readinessRows').textContent.includes('尚未验证') || document.querySelector('#readinessRows').textContent.includes('连接配置')");
  await click('button[data-page=stage]');
  assert.equal(await evaluate("!document.querySelector('#emptyStage').hidden && document.querySelector('#stagePage .timeline').hidden && document.querySelector('#export').disabled"),true,'占位不进入时间线或可导出');
  await click('#emptyGoScript');
  assert.equal(await evaluate("document.activeElement.id"),'scriptInput');
  await value('#scriptInput','场1：门口\n蓝青站在门边。\n蓝青：先别走。');
  await click('.scriptAdvanced summary');
  await click('#manual');
  await until("window.stagecut.project.shots.length===3 && document.querySelector('#emptyStage').hidden && !document.querySelector('#stagePage .timeline').hidden");
  assert.deepEqual(errors,[]);
  console.log('通过：真实 Chrome 从新建作品直达剧本、能力提示、无镜头态与占位建镜完成后的工作区。');
};
