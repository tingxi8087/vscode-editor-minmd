// Run against an isolated VS Code with the installed VSIX and search-fixture.md open.
import { writeFile } from 'node:fs/promises';
const endpoint = process.env.SEARCH_CDP ?? 'http://127.0.0.1:9338';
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
 for(let i=0;i<100&&!context;i++){
  for(const candidate of view.contexts.filter(candidate=>!candidate.name))if(await evaluate(view,'!!document.querySelector(".tiptap[contenteditable=true]")',candidate.id)){context=candidate.id;break;}
  if(!context)await pause(100);
 }
 if(!context)throw new Error('Open search-fixture.md in MinMD document mode first');
 const run=expression=>evaluate(view,expression,context);
 const offset=await evaluate(main,'document.querySelector("iframe.webview").getBoundingClientRect().toJSON()');
 async function click(selector,index=0){
  const box=await run(`document.querySelectorAll(${JSON.stringify(selector)})[${index}].getBoundingClientRect().toJSON()`);
  const x=offset.x+box.x+box.width/2,y=offset.y+box.y+box.height/2;
  await main.call('Input.dispatchMouseEvent',{type:'mouseMoved',x,y});
  await main.call('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1});
  await main.call('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',clickCount:1});await pause(100);
 }
 async function enter(shift=false){
  await main.call('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,modifiers:shift?8:0});
  await main.call('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,modifiers:shift?8:0});
 }
 const results=[];
 async function verify(name,reader,index,focus){
  let state;
  for(let i=0;i<50;i++){
   state=await run(`(()=>{const root=document.querySelector('.document-scroll');const box=root.getBoundingClientRect();const range=${reader}?Array.from(CSS.highlights.get('reader-current')??[])[0]:null;const mark=document.querySelector('.document-search-current');const rect=${reader}?range?.getBoundingClientRect():mark?.getBoundingClientRect();return {top:root.scrollTop,visible:!!rect&&rect.top>=box.top-2&&rect.bottom<=box.bottom+2&&rect.left>=box.left-2&&rect.right<=box.right+2,count:document.querySelector('[aria-label="文档查找"] [role="status"]').textContent,focus:document.activeElement===document.querySelector('input[aria-label="查找内容"]')};})()`);
   if(state.visible&&state.count===`${index+1} / 2`&&(!focus||state.focus))break;
   await pause(100);
  }
  const passed=state.visible&&state.count===`${index+1} / 2`&&(!focus||state.focus);
  results.push({name,...state,passed});
 }
 for(const reader of [false,true]){
  const label=reader?'阅读':'文档';
  if(reader){await click('button[aria-label="关闭查找"]');await click('.mode-buttons button',1);}
  await run("document.querySelector('.document-scroll').scrollTo({top:0,behavior:'instant'})");
  await click('button[aria-label="查找"]');await click('input[aria-label="查找内容"]');
  await main.call('Input.insertText',{text:'跳转目标'});
  await verify(label+'搜索自动跳到第一处并保留输入焦点',reader,0,true);
  await enter();await verify(label+'Enter 自动跳下一处',reader,1,true);
  await enter(true);await verify(label+'Shift+Enter 自动跳上一处',reader,0,true);
  await click('button[aria-label="下一处"]');await verify(label+'下一处按钮滚动定位',reader,1,false);
 }
 const clean=await run("!document.querySelector('.document-name').textContent.includes('未保存')");
 results.push({name:'搜索不产生文档修改',passed:clean});
 console.log(JSON.stringify(results,null,2));await writeFile('artifacts/search-vscode-results.json',JSON.stringify(results,null,2));
 const shot=await main.call('Page.captureScreenshot',{format:'png'});await writeFile('artifacts/search-vscode.png',Buffer.from(shot.data,'base64'));
 if(results.some(result=>!result.passed))process.exitCode=1;
}finally{main.socket.close();view.socket.close();}
