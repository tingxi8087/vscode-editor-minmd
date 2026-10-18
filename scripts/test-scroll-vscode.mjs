// Run against an isolated VS Code with the installed VSIX and scroll-fixture.md open.
import { writeFile } from 'node:fs/promises';
const endpoint = process.env.SCROLL_CDP ?? 'http://127.0.0.1:9335';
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
  for(const candidate of view.contexts.filter(candidate=>!candidate.name))if(await evaluate(view,'!!document.querySelector(".tiptap[contenteditable=true]")',candidate.id)){context=candidate.id;break;}
  if(!context)throw new Error('Open scroll-fixture.md in MinMD document mode first');
  const run=expression=>evaluate(view,expression,context);
  const offset=await evaluate(main,'document.querySelector("iframe.webview").getBoundingClientRect().toJSON()');
  const results=[];
  async function check(name,selector,horizontal=false) {
    await run(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'nearest',inline:'nearest'})`);await pause(400);
    const state=await run(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});const rect=el.getBoundingClientRect();const doc=document.querySelector('.document-scroll');const box=doc.getBoundingClientRect();return {x:Math.max(box.x+10,Math.min(rect.x+Math.min(100,rect.width/2),box.right-10)),y:Math.max(box.y+10,Math.min(rect.y+rect.height/2,box.bottom-10)),left:el.scrollLeft,top:doc.scrollTop};})()`);
    const x=offset.x+state.x,y=offset.y+state.y;
    await main.call('Input.dispatchMouseEvent',{type:'mouseMoved',x,y});
    await main.call('Input.dispatchMouseEvent',{type:'mouseWheel',x,y,deltaX:horizontal?240:0,deltaY:horizontal?0:240});await pause(400);
    const after=await run(`({left:document.querySelector(${JSON.stringify(selector)}).scrollLeft,top:document.querySelector('.document-scroll').scrollTop})`);
    results.push({name,before:horizontal?state.left:state.top,after:horizontal?after.left:after.top,passed:horizontal?after.left>state.left+20&&after.top===state.top:after.top>state.top+20});
  }
  await check('文档代码块上纵向滚轮','.tiptap pre');
  await check('文档表格上纵向滚轮','.tiptap td');
  await check('长代码保留横向滚动','.tiptap pre',true);
  await check('宽表格保留横向滚动','.tableWrapper',true);
  await run("Array.from(document.querySelectorAll('.mode-buttons button')).find(button=>button.textContent==='阅读').click()");await pause(200);
  await check('阅读代码块上纵向滚轮','.markdown-reading pre');
  await check('阅读表格上纵向滚轮','.markdown-reading td');
  await check('阅读长代码保留横向滚动','.markdown-reading pre',true);
  console.log(JSON.stringify(results,null,2));await writeFile('artifacts/scroll-vscode-results.json',JSON.stringify(results,null,2));
  const shot=await main.call('Page.captureScreenshot',{format:'png'});await writeFile('artifacts/scroll-vscode.png',Buffer.from(shot.data,'base64'));
  if(results.some(result=>!result.passed))process.exitCode=1;
} finally {main.socket.close();view.socket.close();}
