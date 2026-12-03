// Run against an isolated VS Code with the installed VSIX and outline-fixture.md open.
import { writeFile } from 'node:fs/promises';
const endpoint = process.env.OUTLINE_CDP ?? 'http://127.0.0.1:9337';
const targets = await (await fetch(`${endpoint}/json/list`)).json();
async function connect(target) {
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve);socket.addEventListener('error',reject);});
  let seq=0; const requests=new Map(); const contexts=[];
  socket.addEventListener('message',event=>{
    const message=JSON.parse(event.data);
    if(message.method==='Runtime.executionContextCreated')contexts.push(message.params.context);
    if(message.id){const pending=requests.get(message.id);if(pending){clearTimeout(pending.timer);requests.delete(message.id);message.error?pending.reject(new Error(message.error.message)):pending.resolve(message.result);}}
  });
  const call=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;const timer=setTimeout(()=>{requests.delete(id);reject(new Error(`Timeout: ${method}`));},10000);requests.set(id,{resolve,reject,timer});socket.send(JSON.stringify({id,method,params}));});
  await call('Runtime.enable');
  return {socket,call,contexts};
}
const main=await connect(targets.find(target=>target.type==='page'));
const view=await connect(targets.find(target=>target.type==='iframe'));
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const evaluate=async(client,expression,contextId)=>{
  const value=await client.call('Runtime.evaluate',{expression,contextId,returnByValue:true,awaitPromise:true});
  if(value.exceptionDetails)throw new Error(value.exceptionDetails.text);return value.result.value;
};
try {
  let context;
  for (let i=0;i<100&&!context;i++) {
    for(const candidate of view.contexts.filter(candidate=>!candidate.name))if(await evaluate(view,'!!document.querySelector(".tiptap[contenteditable=true]")',candidate.id)){context=candidate.id;break;}
    if(!context)await pause(100);
  }
  if(!context)throw new Error('Open outline-fixture.md in MinMD document mode first');
  const run=expression=>evaluate(view,expression,context);
  const offset=await evaluate(main,'document.querySelector("iframe.webview").getBoundingClientRect().toJSON()');
  async function click(selector,index=0) {
    const box=await run(`document.querySelectorAll(${JSON.stringify(selector)})[${index}].getBoundingClientRect().toJSON()`);
    const x=offset.x+box.x+box.width/2,y=offset.y+box.y+box.height/2;
    await main.call('Input.dispatchMouseEvent',{type:'mouseMoved',x,y});
    await main.call('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1});
    await main.call('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',clickCount:1});await pause(400);
  }
  await run("document.querySelector('.document-scroll').scrollTo({top:0,behavior:'instant'})");
  const results=[];
  function assert(value,label){if(!value)throw new Error(label);results.push(label);}
  async function verify(expression,label){for(let i=0;i<50;i++){if(await run(expression)){results.push(label);return;}await pause(100);}throw new Error(label);}
  assert(await run(`document.querySelectorAll('.document-outline button').length===4`),'安装版默认显示四个标题，忽略代码中的标题示例');
  await click('.document-outline button',3);
  await verify(`(()=>{const target=document.querySelectorAll('.document-pane h2')[1].getBoundingClientRect();const doc=document.querySelector('.document-scroll');const box=doc.getBoundingClientRect();return doc.scrollTop>500&&target.y>=box.y-5&&target.y<box.bottom-20;})()`,'文档模式点击同名标题精确滚动到末节');
  await click('.mode-buttons button',1);
  assert(await run(`!!document.querySelector('.markdown-reading')&&document.querySelectorAll('.document-outline button').length===4`),'阅读模式保留完整大纲');
  await click('.document-outline button',3);
  await verify(`(()=>{const target=document.querySelectorAll('.markdown-reading h2')[1].getBoundingClientRect();const box=document.querySelector('.document-scroll').getBoundingClientRect();return target.y>=box.y-5&&target.y<box.bottom-20;})()`,'阅读模式点击同名标题精确定位');
  await click('.outline-toggle');assert(await run(`!document.querySelector('.document-outline')`),'顶部开关收起大纲');
  await click('.mode-buttons button',0);assert(await run(`!document.querySelector('.document-outline')`),'切换回文档后保持收起');
  await click('.outline-toggle');assert(await run(`document.querySelectorAll('.document-outline button').length===4`),'重新展开大纲');
  assert(await run(`!document.querySelector('.document-name').textContent.includes('未保存')`),'大纲导航和视图切换不产生未保存修改');
  const shot=await main.call('Page.captureScreenshot',{format:'png'});await writeFile('artifacts/outline-vscode.png',Buffer.from(shot.data,'base64'));
  await writeFile('artifacts/outline-vscode-results.json',JSON.stringify(results,null,2));console.log(results);
} finally {main.socket.close();view.socket.close();}
